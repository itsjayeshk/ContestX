// Run from the repo root with SOURCE_DATABASE_URL and TARGET_DATABASE_URL.
// A rehearsal rolls back everything. --commit requires a quiescent source.
import pg from "pg";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const tables = ["_prisma_migrations","User","Session","Contest","ContestBookmark",
  "ReminderPreference","UserContestPreference","ScheduledReminder",
  "NotificationDelivery","ProviderSyncLog","PushSubscription","WorkerHeartbeat"];
const client = value => {
  const url = new URL(value);
  const local = ["localhost","127.0.0.1"].includes(url.hostname);
  if (!local && url.port === "6543") throw Error("Use a session pooler or direct connection");
  url.search = "";
  return new pg.Client({connectionString:url.href,ssl:local?false:{rejectUnauthorized:true},
    connectionTimeoutMillis:20000,application_name:"contestx-transfer"});
};
const from = client(process.env.SOURCE_DATABASE_URL);
const to = client(process.env.TARGET_DATABASE_URL);
const commit = process.argv.includes("--commit");
const check = (ok,message) => {if(!ok) throw Object.assign(Error(message),{safe:true})};
const list = async db => (await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows.map(x=>x.tablename).sort();
const sum = text => createHash("sha256").update(text).digest("hex");
const fingerprint = async (db,name) => {
  const hash = createHash("sha256");
  let count=0;
  await db.query('DECLARE batch NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM public."'+name+'" t ORDER BY (row_to_json(t)::text) COLLATE "C"');
  for (;;) {
    const {rows} = await db.query("FETCH 250 FROM batch");
    if (!rows.length) break;
    const payload = rows.map(x=>x.row).join("\n")+"\n";
    hash.update(payload);
    count+=rows.length;
    if(db===from) await to.query('INSERT INTO public."'+name+'" SELECT * FROM json_populate_recordset(NULL::public."'+name+'",$1::json)',["["+rows.map(x=>x.row).join(",")+"]"]);
  }
  await db.query("CLOSE batch");
  return {count,digest:hash.digest("hex")};
};

let phase="source connection";
try {
  await from.connect();
  phase="target connection";
  await to.connect();
  phase="preflight";
  await from.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await to.query("BEGIN");
  for (const db of [from,to]) await db.query("SET LOCAL TIME ZONE 'UTC'; SET LOCAL search_path=public,pg_catalog; SET LOCAL lock_timeout='5s'");
  check(JSON.stringify(await list(from))===JSON.stringify([...tables].sort()),"Source is not the expected ContestX schema");
  check((await list(to)).length===0,"Target must have an empty public schema");
  const migrations=await from.query("SELECT migration_name,checksum,finished_at FROM _prisma_migrations WHERE rolled_back_at IS NULL ORDER BY migration_name");
  check(migrations.rows.length>0&&migrations.rows[0].migration_name==="0001_init","Unexpected source migration history");
  if(process.env.EXPECT_CONTEST_ID){
    check((await from.query('SELECT 1 FROM "Contest" WHERE id=$1',[process.env.EXPECT_CONTEST_ID])).rowCount===1,"Live contest ID not present in source");
  }
  const sizes=await from.query("SELECT sum(pg_total_relation_size(c.oid))::bigint AS bytes FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'");
  check(Number(sizes.rows[0].bytes)<425000000,"Insufficient free-plan headroom");
  const targetRoles=(await to.query("SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')")).rows;
  for(const role of targetRoles){
    await to.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM '+role.rolname);
  }
  phase="schema";
  await to.query(`CREATE TABLE "_prisma_migrations" (
    id varchar(36) PRIMARY KEY, checksum varchar(64) NOT NULL, finished_at timestamptz,
    migration_name varchar(255) NOT NULL, logs text, rolled_back_at timestamptz,
    started_at timestamptz NOT NULL DEFAULT now(), applied_steps_count integer NOT NULL DEFAULT 0)`);
  for(const m of migrations.rows){
    check(["0001_init","0002_contest_sources"].includes(m.migration_name)&&m.finished_at,"Unexpected or unfinished migration");
    const sql=await readFile("prisma/migrations/"+m.migration_name+"/migration.sql","utf8");
    const lf=sql.replaceAll("\r\n","\n");
    check([sum(sql),sum(lf),sum(lf.replaceAll("\n","\r\n"))].includes(m.checksum),"Migration checksum mismatch");
    await to.query(sql);
  }
  for(const name of tables){
    phase="copy "+name;
    const src=await fingerprint(from,name);
    const dest=await fingerprint(to,name);
    check(src.count===dest.count && src.digest===dest.digest,"Row comparison failed for "+name);
    await to.query('ALTER TABLE public."'+name+'" ENABLE ROW LEVEL SECURITY');
    await to.query('REVOKE ALL ON public."'+name+'" FROM PUBLIC');
    for(const role of targetRoles)await to.query('REVOKE ALL ON public."'+name+'" FROM '+role.rolname);
    console.log(name,src.count,"verified");
  }
  phase="finalize";
  await from.query("ROLLBACK");
  await to.query(commit?"COMMIT":"ROLLBACK");
  console.log(commit?"Verified copy committed":"Rehearsal passed. Target rolled back.");
} catch(e) {
  console.error("Stopped during",phase,e.safe?e.message:e.code||e.name);
  process.exitCode=1;
} finally {
  await Promise.allSettled([from.end(),to.end()]);
}

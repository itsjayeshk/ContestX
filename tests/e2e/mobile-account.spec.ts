import { expect, test } from "@playwright/test";
import path from "node:path";

test("mobile session, shared bookmarks, logout, login and verified deletion", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const api = page.request;
  const email = `android-${Date.now()}@example.test`;
  const password = "only-for-local-testing";
  const feed = async () => (await api.get("/api/contests", {maxRetries: 2})).json();
  expect((await api.get("/api/contests")).status()).toBe(401);
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button",{name:"Create account"}).click();
  await expect(page).toHaveURL(/settings/);
  expect((await feed()).viewer).toBeTruthy();
  const result = await api.post("/api/bookmarks",{data:{contestId:"e2e-sample",bookmarked:true}});
  expect(result.ok()).toBeTruthy();
  await api.post("/api/auth/logout");
  expect((await api.get("/api/contests")).status()).toBe(401);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button",{name:"Sign in"}).click();
  await expect(page).toHaveURL(/dashboard/);
  expect((await feed()).contests.find((c:{id:string})=>c.id==="e2e-sample").bookmarked).toBe(true);
  await page.goto("/delete-account");
  await page.getByLabel(/Current password/).fill("incorrect");
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:/Permanently/}).click();
  await expect(page.getByText("Incorrect password")).toBeVisible();
  await page.getByLabel(/Current password/).fill(password);
  await page.getByRole("button",{name:/Permanently/}).click();
  await expect(page).toHaveURL(/login/);
  expect((await api.get("/api/contests")).status()).toBe(401);
  expect((await api.post("/api/auth/login",{data:{email,password}})).status()).toBe(401);
});

test("bundled Android UI isolates guest saves and routes account and phone actions", async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  const contest = {id:"test", platform:"CODEFORCES", name:"Demo round",url:"https://codeforces.com/contest/1",
    startTime:new Date(Date.now()+3600000).toISOString(),endTime:new Date(Date.now()+7200000).toISOString()};
  const secondName='Clashing "round" & finals';
  const feed={contests:[contest,{...contest,id:"second",name:secondName,url:"https://codeforces.com/contest/2"}],freshness:["CODEFORCES","LEETCODE","CODECHEF","ATCODER","DMOJ","HACKERRANK","KATTIS"].map(platform=>({platform,stale:false}))};
  await page.route("https://contestx.invalid/**",route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if(file==="feed0")return route.fulfill({json:feed});
    if(!/^(index.html|style.css|app.js|schedule.js|extra.js|bookmark-sync\.js)$/.test(file))return route.abort();
    return route.fulfill({path:path.resolve("android/app/src/main/assets",file)});
  });
  await page.addInitScript((feed)=>{
    let signed=false, saved=false, state="{}";
    const reply=(n:number,response:unknown)=>setTimeout(()=>Reflect.get(window,"bookmarkResult")(n,response),1);
    Object.assign(window,{Device:{
      allowed:()=>true, plan:()=>true,
      account:(page:string)=>{if(page==="login")signed=true;document.title=page},
      hasSession:()=>signed,
      bookmarkState:()=>state,
      saveBookmarkState:(account:string,json:string)=>{
        if(!signed||account!=="test-member")return false;
        state=json;
        return true;
      },
      bookmarkFetch:(n:number)=>reply(n,signed?{status:200,data:{
        accountId:"test-member",bookmarks:[{...feed.contests[0],bookmarked:saved,version:0}]
      }}:{status:401}),
      bookmarkApply:(n:number,id:string,on:boolean,account:string,version:number)=>{
        if(!signed||account!=="test-member"||id!==feed.contests[0].id)return reply(n,{status:403});
        saved=on;
        reply(n,{status:200,data:{bookmarked:saved,version:version+1}});
      },
      send:(_:string,calendar:boolean)=>{document.title=calendar?"event":"share"}
    }});
  },feed);
  await page.goto("https://contestx.invalid/index.html");
  const bookmark=page.getByRole("button",{name:"Bookmark "+contest.name,exact:true});
  const secondBookmark=page.getByRole("button",{name:"Bookmark "+secondName,exact:true});
  await expect(page.locator("#status")).toContainText("Updated");
  const reminder=page.getByRole("button",{name:"Reminder "+contest.name,exact:true});
  const secondReminder=page.getByRole("button",{name:"Reminder "+secondName,exact:true});
  for (const button of [bookmark,secondBookmark,reminder,secondReminder]) {
    await expect(button).toHaveAttribute("aria-pressed","false");
    await expect(button.locator("svg")).toHaveCount(1);
  }
  await reminder.click();
  await expect(reminder).toHaveAttribute("aria-pressed","true");
  await expect(secondReminder).toHaveAttribute("aria-pressed","false");
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed","true");
  await secondBookmark.click();
  await expect(page.getByText("Overlaps with "+secondName)).toBeVisible();
  await page.getByText("Share",{exact:true}).first().click();
  await expect(page).toHaveTitle("share");
  await page.getByText("Add to calendar").first().click();
  await expect(page).toHaveTitle("event");
  await page.locator('[data-tab="Account"]').click();
  await expect(page.getByText("Create account")).toBeVisible();
  await page.getByText("Sign in",{exact:true}).click();
  await expect(page).toHaveTitle("login");
  await page.evaluate(()=>Reflect.get(window,"resumeApp")());
  await expect(page.getByText("Member",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(360);
  await page.locator('[data-tab="Schedule"]').click();
  await expect(bookmark).toHaveAttribute("aria-pressed","false");
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed","true");
  await page.locator('[data-tab="Account"]').click();
  await expect(page.getByText(/Signed in · 1 saved · 0 pending/)).toBeVisible();
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("test-member");
});

test("bundled Android UI clears a query without losing its platform filter or focus", async ({page}) => {
  await page.setViewportSize({width:320,height:800});
  const startTime=new Date(Date.now()+3600000).toISOString();
  const endTime=new Date(Date.now()+7200000).toISOString();
  const feed={
    contests:[
      {id:"alpha",platform:"CODEFORCES",name:"Alpha round",url:"https://codeforces.com/contest/1",startTime,endTime},
      {id:"beta",platform:"CODEFORCES",name:"Beta round",url:"https://codeforces.com/contest/2",startTime,endTime},
      {id:"other",platform:"LEETCODE",name:"Alpha other",url:"https://leetcode.com/contest/1",startTime,endTime}
    ],
    freshness:["CODEFORCES","LEETCODE","CODECHEF","ATCODER","DMOJ","HACKERRANK","KATTIS"].map(platform=>({platform,stale:false}))
  };
  await page.route("https://contestx.invalid/**",route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if(file==="feed0")return route.fulfill({json:feed});
    if(!/^(index.html|style.css|app.js|schedule.js|extra.js|bookmark-sync\.js)$/.test(file))return route.abort();
    return route.fulfill({path:path.resolve("android/app/src/main/assets",file)});
  });
  await page.addInitScript(()=>Object.assign(window,{Device:{allowed:()=>true,plan:()=>true,hasSession:()=>false,bookmarkFetch:(n:number)=>setTimeout(()=>Reflect.get(window,"bookmarkResult")(n,{status:401}),1)}}));
  await page.goto("https://contestx.invalid/index.html");
  await expect(page.locator("#status")).toContainText("Updated");
  const search=page.getByRole("searchbox",{name:"Search contests"});
  const clear=page.getByRole("button",{name:"Clear search",exact:true});
  const platform=page.locator('[data-filter="CODEFORCES"]');
  await expect(clear).toBeHidden();
  await page.getByRole("button",{name:"Search contests",exact:true}).click();
  await expect(search).toBeFocused();
  await expect(clear).toBeHidden();
  await platform.click();
  await expect(page.getByRole("heading",{name:"Alpha round",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Beta round",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Alpha other",exact:true})).toBeHidden();
  await search.fill("Alpha");
  await expect(clear).toBeVisible();
  await expect(page.getByRole("heading",{name:"Alpha round",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Beta round",exact:true})).toBeHidden();
  for(const width of [320,360]){
    await page.setViewportSize({width,height:800});
    expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(width);
    const inputBounds=(await search.boundingBox())!;
    const clearBounds=(await clear.boundingBox())!;
    expect(inputBounds.x+inputBounds.width).toBeLessThanOrEqual(clearBounds.x);
    expect(clearBounds.x+clearBounds.width).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({width:320,height:800});
  await page.screenshot({path:test.info().outputPath("clear-search-320px.png")});
  await clear.click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(clear).toBeHidden();
  await expect(platform).toHaveClass("active");
  await expect(page.getByRole("heading",{name:"Alpha round",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Beta round",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Alpha other",exact:true})).toBeHidden();
  await search.fill("Beta");
  await clear.focus();
  await clear.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(clear).toBeHidden();
  await search.fill("Alpha");
  await search.fill("");
  await expect(clear).toBeHidden();
  await search.fill("Alpha");
  await page.getByRole("button",{name:"Search contests",exact:true}).click();
  await expect(search).toBeHidden();
  await expect(clear).toBeHidden();
  await page.getByRole("button",{name:"Search contests",exact:true}).click();
  await expect(search).toHaveValue("");
  await expect(clear).toBeHidden();
});

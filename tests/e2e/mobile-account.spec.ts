import { expect, test } from "@playwright/test";
import path from "node:path";

test("mobile session, shared bookmarks, logout, login and verified deletion", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const api = page.request;
  const email = `android-${Date.now()}@example.test`;
  const password = "only-for-local-testing";
  const feed = async () => (await api.get("/api/contests", {maxRetries: 2})).json();
  expect((await feed()).viewer).toBeNull();
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button",{name:"Create account"}).click();
  await expect(page).toHaveURL(/settings/);
  expect((await feed()).viewer).toBeTruthy();
  const result = await api.post("/api/bookmarks",{data:{contestId:"e2e-sample",bookmarked:true}});
  expect(result.ok()).toBeTruthy();
  await api.post("/api/auth/logout");
  expect((await feed()).viewer).toBeNull();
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
  expect((await feed()).viewer).toBeNull();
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
    if(!/^(index.html|style.css|app.js|schedule.js|extra.js)$/.test(file))return route.abort();
    return route.fulfill({path:path.resolve("android/app/src/main/assets",file)});
  });
  await page.addInitScript((feed)=>{
    let signed=false, saved=false;
    Object.assign(window,{Device:{
      allowed:()=>true, plan:()=>true,
      account:(page:string)=>{if(page==="login")signed=true;document.title=page},
      member:(n:number,id:string,on:boolean)=>{
        if(id)saved=on;
        const data=id?{ok:true,bookmarked:saved}:signed?{viewer:"Jay",contests:[{...feed.contests[0],bookmarked:saved}]}:{};
        setTimeout(()=>Reflect.get(window,"memberResult")(n,data),1);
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
  await expect(page.getByText("Jay",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(360);
  await page.locator('[data-tab="Schedule"]').click();
  await expect(bookmark).toHaveAttribute("aria-pressed","false");
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("Jay");
});

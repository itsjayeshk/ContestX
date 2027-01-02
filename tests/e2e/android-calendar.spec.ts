import { expect, test } from "@playwright/test";
import path from "node:path";

// It is already January in UTC, but still December 31 on this device.
test.use({timezoneId:"America/Los_Angeles"});

test("bundled Android calendar jumps to the local today and restores its contests", async ({page}) => {
  await page.setViewportSize({width:320,height:800});
  await page.clock.setFixedTime(new Date("2027-01-01T02:30:00Z"));
  const feed={
    contests:[
      {id:"today",platform:"CODEFORCES",name:"Local New Year's Eve contest",
        url:"https://codeforces.com/contest/1",startTime:"2027-01-01T03:00:00Z",endTime:"2027-01-01T04:00:00Z"},
      {id:"tomorrow",platform:"CODEFORCES",name:"New Year's Day contest",
        url:"https://codeforces.com/contest/2",startTime:"2027-01-01T10:00:00Z",endTime:"2027-01-01T11:00:00Z"}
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

  const today=page.getByRole("button",{name:"Today",exact:true});
  await expect(today).toBeHidden();
  await page.getByRole("button",{name:"Calendar",exact:true}).click();
  await expect(today).toBeVisible();
  const previous=page.getByRole("button",{name:"Previous month"});
  const next=page.getByRole("button",{name:"Next month"});
  const selected=page.locator(".grid .selected");
  const todaysContest=page.getByRole("heading",{name:"Local New Year's Eve contest"});
  const tomorrowsContest=page.getByRole("heading",{name:"New Year's Day contest"});
  const empty=page.getByText("No contests start on this date.",{exact:true});

  await expect(page.getByText("December 2026",{exact:true})).toBeVisible();
  await expect(selected).toHaveAttribute("data-date","31");
  await expect(todaysContest).toBeVisible();
  await expect(tomorrowsContest).toBeHidden();

  await next.click();
  await expect(page.getByText("January 2027",{exact:true})).toBeVisible();
  await expect(selected).toHaveAttribute("data-date","1");
  await expect(tomorrowsContest).toBeVisible();
  await expect(todaysContest).toBeHidden();
  await next.click();
  await expect(page.getByText("February 2027",{exact:true})).toBeVisible();
  await expect(empty).toBeVisible();
  await previous.click();
  await expect(page.getByText("January 2027",{exact:true})).toBeVisible();
  await expect(tomorrowsContest).toBeVisible();
  await previous.click();
  await expect(page.getByText("December 2026",{exact:true})).toBeVisible();
  await expect(selected).toHaveAttribute("data-date","1");
  await expect(empty).toBeVisible();

  // Browse away again; Today must restore the actual local date, not day one.
  await next.click();
  for(const width of [320,360]){
    await page.setViewportSize({width,height:800});
    expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(width);
    for(const control of [today,previous,next]){
      const bounds=(await control.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x+bounds.width).toBeLessThanOrEqual(width);
    }
  }
  await page.setViewportSize({width:320,height:800});
  await today.click();
  await expect(today).toBeFocused();
  await expect(page.getByText("December 2026",{exact:true})).toBeVisible();
  await expect(selected).toHaveAttribute("data-date","31");
  await expect(selected).toHaveClass(/today/);
  await expect(todaysContest).toBeVisible();
  await expect(tomorrowsContest).toBeHidden();
  await expect(empty).toBeHidden();
  await page.screenshot({path:test.info().outputPath("calendar-today-320px.png")});

  // The keyboard action must also work when changing the day within this month.
  await page.locator('[data-date="30"]').click();
  await expect(empty).toBeVisible();
  await today.focus();
  await today.press("Enter");
  await expect(today).toBeFocused();
  await expect(selected).toHaveAttribute("data-date","31");
  await expect(todaysContest).toBeVisible();
});

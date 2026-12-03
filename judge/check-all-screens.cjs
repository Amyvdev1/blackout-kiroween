const { chromium, devices } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = "http://127.0.0.1:8792/";
const pages = {
  home: "index.html", predict: "index.html#predict", compare: "index.html#compare",
  live: "index.html#live", helene: "verify.html", answers: "answers.html",
  cases: "cases.html", server: "server.html", incident: "incident.html"
};

async function review(browser, profile, settings) {
  const context = await browser.newContext({ ...settings, reducedMotion: "reduce" });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", e => problems.push(e.message));
  page.on("response", r => { if (r.url().startsWith(root) && r.status() >= 400) problems.push(r.url()); });
  const press = selector => settings.hasTouch ? page.locator(selector).first().tap() : page.locator(selector).first().click();
  async function fits(label) {
    const geometry = await page.evaluate(async () => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const doc = document.documentElement;
      return {
        width: doc.clientWidth, content: doc.scrollWidth, viewport: innerWidth,
        outside: [...document.querySelectorAll("body *")].filter(el => el.getBoundingClientRect().right > doc.clientWidth + 1).slice(0,8).map(el => el.tagName + "." + el.className)
      };
    });
    assert.ok(geometry.content <= geometry.width + 1, profile + " overflow on " + label + " " + JSON.stringify(geometry));
  }
  async function capture(label) {
    await fits(label);
    if (["iphone","desktop"].includes(profile)) {
      await page.screenshot({path:path.join(__dirname, "results", "screen-" + profile + "-" + label + ".jpg"), scale:"css"});
    }
  }
  try {
    await page.goto(root);
    await page.locator("#judge-start").waitFor();
    assert.equal(page.url(), root);
    for (const suffix of ["#live", "#predict", "#compare", "?case=retry", "?case=retry#live"]) {
      await page.goto("about:blank");
      await page.goto(root + suffix);
      await page.waitForURL(url => url.href === root + "exhibit/index.html" + suffix);
    }
    for (const [name, route] of Object.entries(pages)) {
      await page.goto(root + "exhibit/" + route);
      await page.evaluate(() => document.fonts.ready);
      if (["predict","compare","live"].includes(name)) {
        await page.locator(".green-console[data-active-mode=" + name + "]").waitFor();
        assert.equal(await page.locator(".green-console").getAttribute("data-active-mode"),name);
        await page.locator(name === "live" ? "#live" : name === "compare" ? "#compare" : ".workspace-heading").scrollIntoViewIfNeeded();
      } else {
        await page.evaluate(() => scrollTo(0,0));
      }
      await capture(name);
      if (name === "helene") {
        await press("#watch");
        await page.waitForFunction(() => {const v=document.querySelector("dialog video");return v && v.readyState>=2;});
        await capture("film");
        await press("#close-film");
        await press("#check");
        await press("#answer-skip");
        await page.locator("#findings").waitFor();
        await capture("findings");
      }
      if (name === "server") {
        await page.locator("#server-backup").selectOption("current");
        await press("#server-check");
        await page.locator("#server-evidence").waitFor();
        await capture("server-trace");
      }
      if (name === "incident") {
        await press("#incident-start");
        await page.locator("#incident-work").waitFor();
        await capture("incident-case");
      }
      if (name === "live") {
        await press("#guided-run");
        await page.locator('#plan-decision input[value="later"]').check();
        await press("#reveal-outcomes");
        await page.locator("#live-all-result").waitFor();
        await fits("live results");
        await press("#review-recovery");
        await page.locator("#report").waitFor();
        await capture("receipt-review");
      }
    }
    assert.deepEqual(problems,[]);
    console.log(profile + ": six pages, four recovery modes, film, findings, server trace, incident case and SQLite review passed");
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME});
  try {
    await review(browser, "iphone", devices["iPhone 13"]);
    await review(browser, "pixel", devices["Pixel 7"]);
    await review(browser, "landscape", devices["iPhone 13 landscape"]);
    await review(browser, "desktop", {viewport: {width:1440,height:900}});

  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });

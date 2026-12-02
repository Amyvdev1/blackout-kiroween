const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const path = require("node:path");
const root = "http://127.0.0.1:8792/exhibit/";

(async () => {
  const browser = await chromium.launch({executablePath: process.env.BLACKOUT_TEST_CHROME});
  try {
    const page = await browser.newPage({viewport:{width:1280, height:840}, reducedMotion:"no-preference"});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      addEventListener("pagereveal", event => { document.documentElement.dataset.pageTransition = String(Boolean(event.viewTransition)); });
    });
    await page.goto(root + "answers.html");
    await page.getByRole("link", {name:"Explore all tools"}).click();
    await page.locator(".tools-grid img").last().evaluate(async img => { img.loading="eager"; await img.decode(); });
    assert.equal(await page.locator(".tools-grid article").count(),6);
    const links = await page.locator("#tools a:visible").evaluateAll(nodes=>nodes.map(a=>a.href));
    for (const link of links) {
      const url = new URL(link);
      if (url.origin !== new URL(root).origin) continue;
      assert.ok((await page.request.get(link)).ok(),link);
    }
    await page.locator("#tools").getByRole("link",{name:"Make a prediction"}).click();
    await page.waitForFunction(()=>document.querySelector(".green-console")?.dataset.activeMode === "predict");
    await page.waitForFunction(() => document.documentElement.dataset.pageTransition !== undefined);
    assert.equal(await page.locator("html").getAttribute("data-page-transition"),"true","expected native navigation transition");
    await page.locator(".studio-nav").getByText("All tools").click();
    await page.locator("#tools").getByText("Compare receipts").click();
    await page.waitForFunction(()=>document.querySelector(".green-console").dataset.activeMode === "compare");
    await page.goto(root+"answers.html");
    await page.locator("[data-example=postage]").click();
    assert.match(await page.locator("#case-question").textContent(),/20 standard domestic/);
    assert.equal(await page.locator(".claim").first().evaluate(el=>getComputedStyle(el).animationName),"blackout-arrive");
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await page.locator(".claim").first().evaluate(el=>getComputedStyle(el).animationName),"none");
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:width < 700 ? 844:900});
      for(const file of ["answers.html","index.html"]) {
        await page.goto(root+file+"#tools");
        await page.locator(".tools-grid").waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file+" at "+width);
        assert.equal(await page.locator(".tools-grid article").count(),6);
      }
    }
    for(const [label,width] of [["phone",390],["desktop",1440]]) {
      await page.setViewportSize({width,height:label==="phone"?844:900});
      await page.goto(root+"answers.html");
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:path.join(__dirname,"results","case-menu-"+label+".jpg")});
      await page.locator(".case-routes").getByText("Explore all tools").click();
      await page.waitForFunction(()=>Math.abs(document.getElementById("tools").getBoundingClientRect().top)<180);
      await page.screenshot({path:path.join(__dirname,"results","tools-"+label+".jpg")});
    }
    assert.deepEqual(errors,[]);
    console.log("Both directories, local targets, date and calculation example, mode deep links, native navigation transition, reduced-motion result and four widths passed.");
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});

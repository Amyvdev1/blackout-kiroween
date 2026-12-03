"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

async function check(browser, width) {
  const context = await browser.newContext({viewport: {width, height: 850}, offline: true});
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (!request.url().startsWith("file:")) errors.push(request.url()); });
  try {
    await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    const output = page.locator("#output");
    await page.locator("summary").click();
    assert.match(await output.innerText(), /Individual Assistance deadline is not established/);
    await page.locator("header a").first().focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      if (await page.locator(":focus").getAttribute("id") === "source") break;
    }
    assert.equal(await page.locator(":focus").getAttribute("id"), "source");
    await page.keyboard.press("Enter");
    await page.locator("#trace").focus();
    await page.keyboard.press("Enter");
    assert.match(await output.innerText(), /all 30 requirement IDs in 3 spec/);
    await page.locator("#remove").focus();
    await page.keyboard.press("Space");
    assert.match(await output.innerText(), /assert.equal.*\[R-program\]/);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.match(await output.innerText(), /R-program has no tagged assertion/);
    assert.match(await page.locator("#title").innerText(), /exit 1/);
    assert.match(await page.locator("#full-output").innerText(), /SPEC TRACE FAIL \(1 problem\(s\)\)/);
    await page.locator("#restore").press("Enter");
    assert.match(await output.innerText(), /all 30 requirement IDs in 3 spec/);
    await page.locator("#current").press("Enter");
    assert.match(await output.innerText(), /all 34 requirement IDs in 4 spec/);
    assert.match(await page.locator("#where").innerText(), /609633f.*34c4336/);
    await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href + "?scene=restored");
    assert.ok(await page.locator("dialog[open] #pane").isVisible());
    assert.equal(await page.locator(".trace-title").innerText(), "The link holds.");
    assert.match(await page.locator(".trace-explain").innerText(), /30 requirement IDs.*3 specs/);
    await page.keyboard.press("Escape");
    await page.locator("main #pane").waitFor({state:"visible"});
    assert.ok(await page.locator("#pane").isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    console.log("PASS · offline file · keyboard · original / removed / restored / release · " + width + "px");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    for (const width of [390, 1280]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

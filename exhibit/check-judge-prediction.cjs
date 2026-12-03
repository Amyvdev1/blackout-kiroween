"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

async function check(page, address) {
  await page.goto(address, {waitUntil:"domcontentloaded"});
  const form = page.locator("#prediction");
  await form.waitFor({state:"visible"});
  const observed = page.locator("#observed");
  const result = page.locator("#prediction-result");
  assert.ok(await observed.isHidden(), "Receipt table revealed before prediction");
  assert.ok(await result.isHidden(), "Prediction result revealed before prediction");
  assert.equal(await page.locator("#verification-state").getAttribute("data-verdict"), "unverified");
  await form.locator('input[type="checkbox"]').first().check();
  await form.getByRole("button", {name:"Reveal receipts"}).click();
  await observed.waitFor({state:"visible"});
  assert.match(await result.innerText(), /You predicted:.*Observed:/s);
  assert.equal(await observed.locator('button[data-action="reopen"]').count(), 1);
}

(async () => {
  const address = process.argv[2] || pathToFileURL(path.resolve(__dirname, "index.html")).href + "#predict";
  const browser = await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({viewport:{width,height:844}, reducedMotion:"reduce"});
      try {
        await check(page, address);
        console.log("PASS recorded payment prediction at " + width + "px: decision first, receipt reveal second");
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});

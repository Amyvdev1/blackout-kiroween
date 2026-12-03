"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

const exhibit = path.resolve(__dirname, "../exhibit");
const address = pathToFileURL(path.join(exhibit, "verify.html")).href;
const settled = page => page.locator('#findings[data-state="fresh"][aria-busy="false"]').waitFor({state:"visible"});

async function run(browser, name, options) {
  const context = await browser.newContext({...options, acceptDownloads:true});
  try {
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(address);
    await page.locator("#answer summary").click();
    const label = () => page.locator(".case-line span").first().textContent();
    const text = id => page.locator("#" + id).innerText();
    const select = (id, value) => page.locator("#" + id).selectOption(value);
    const change = async (id, value) => { await select(id, value); await settled(page); };
    assert.match(await label(), /^Buncombe County/);
    await page.locator("#county").focus();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#county").inputValue(), "Wake");
    assert.match(await label(), /^Wake County/);
    assert.equal(await page.locator("#findings").isHidden(), true);
    await select("day", "2025-03-06");
    await select("receipt", "match");
    await page.locator("#check").click();
    await page.locator("#answer-skip").click();
    await settled(page);
    const wakeMarch6 = await text("deadline-title");
    assert.match(wakeMarch6, /unverified|unconfirmed/i);
    assert.match(await text("notices"), /March 8/);
    assert.doesNotMatch(await text("notices"), /March 7 extension/);
    const correction = await text("correction");
    assert.match(correction, /Wake/);
    assert.doesNotMatch(correction, /deadline for this case was March 8/);
    assert.match(await text("intake-title"), /Received in this simulation/);
    const records = await text("records");
    const pending = page.waitForEvent("download");
    await page.locator("#download").click();
    const recordFile = await (await pending).path();
    const record = JSON.parse(await fs.readFile(recordFile, "utf8"));
    assert.equal(record.inputs.county, "Wake");
    assert.equal(record.verdicts.deadline.title, wakeMarch6);
    assert.ok(correction.includes(record.correction[0].text));
    await page.locator("#replay-file").setInputFiles({name:"wake.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(record))});
    await page.waitForFunction(() => document.getElementById("replay-result").textContent.startsWith("Replay matches."));
    await change("day", "2025-03-10");
    await change("claim", "2025-04-07");
    assert.match(await text("deadline-title"), /unverified|unconfirmed/i);
    assert.match(await text("notices"), /April 7/);
    await change("county", "Buncombe");
    assert.match(await label(), /^Buncombe County/);
    assert.match(await text("deadline-title"), /Supported as of March 10/);
    assert.equal(await text("records"), records);
    await change("day", "2025-03-12");
    await change("packet", "other");
    assert.equal(await text("deadline-title"), "No applicable notice");
    await change("county", "Wake");
    await page.locator("#reset").focus();
    await page.keyboard.press("Enter");
    assert.match(await label(), /^Buncombe County/);
    assert.equal(await page.locator("#county").inputValue(), "Buncombe");
    assert.equal(await page.locator("#findings").isHidden(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    assert.deepEqual(pageErrors, []);
    console.log(name, "PASS", JSON.stringify({wakeMarch6, receipt:record.receipt.receipt_ref, correction:record.correction[0].text}));
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    await run(browser, "desktop 1280", {viewport:{width:1280,height:840}});
    await run(browser, "phone 390", {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

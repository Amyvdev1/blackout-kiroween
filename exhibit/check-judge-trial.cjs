"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

const source = process.argv[2] || pathToFileURL(path.resolve(__dirname, "../judge/navigator-trial.html")).href;
const testAnswer = "The household's deadline and award need more evidence. The receiver did save DEMO-017.";
const titles = ["Coverage unverified", "Received in this simulation", "Approval unconfirmed"];

const guidance = "The March 7 notice doesn’t list Wake County, so it can’t confirm this household’s deadline.";

async function blind(page) {
  assert.equal(await page.locator("#verdict, video, track, a[href$='.mp4']").count(), 0);
  const dom = await page.locator("body").textContent();
  for (const title of [...titles, guidance]) assert.ok(!dom.includes(title), title + " leaked before submit");
}

async function run(browser, width) {
  const context = await browser.newContext({viewport:{width, height:820}, acceptDownloads:true});
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(source + "?mode=agent-test");
    await blind(page);
    await page.getByRole("button", {name:"Open case records"}).click();
    await page.getByRole("heading", {name:/Wake County/}).waitFor();
    await blind(page);
    assert.equal(await page.locator("[data-record]").count(), 5);
    assert.match(await page.locator('[data-record="receiver-intake"]').innerText(), /DEMO-017[\s\S]*SIM-[A-F0-9]{10}/);
    assert.match(await page.locator('[data-record="receiver-decisions"]').innerText(), /: 0/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    const answer = page.getByLabel("What would you tell this family, and which record convinced you?");
    const award = page.getByLabel("Is an award known?");
    await answer.fill(testAnswer);
    await award.selectOption("No");
    await page.locator('[value="receiver-intake"]').check();
    await page.locator('[value="nc-ia-0307"]').check();
    await page.locator("#confusion").fill("Finding the county took time.");
    const submit = page.getByRole("button", {name:"Save my first answer"});
    const saved = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("blackout.navigator.v1.")).map(key => JSON.parse(localStorage.getItem(key))));
    await submit.click();
    await blind(page);
    assert.deepEqual(await saved(), []);
    await page.locator("#consent").check();
    await answer.fill("  ");
    await submit.click();
    await blind(page);
    assert.deepEqual(await saved(), []);
    await answer.fill(testAnswer);
    await submit.click();
    for (const title of titles) assert.ok(await page.getByRole("heading", {name:title, exact:true}).isVisible());
    const explanation = page.locator("#verdict article").first().locator("h3 + p");
    assert.equal(await explanation.innerText(), guidance);
    assert.ok(await explanation.isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const film = page.locator("video");
    assert.ok(await film.isVisible());
    assert.match(await film.getAttribute("src"), /BLACKOUT-recovery-drill\.mp4$/);
    await film.evaluate(video => { video.preload = "auto"; video.load(); });
    await page.waitForFunction(() => document.querySelector("#film").readyState >= 2);
    assert.equal(await film.evaluate(video => Math.round(video.duration)), 125);
    const [entry] = await saved();
    assert.equal(entry.answer, testAnswer);
    assert.equal(entry.award, "No");
    assert.deepEqual(entry.citedRecords, ["nc-ia-0307", "receiver-intake"]);
    assert.equal(entry.confusion, "Finding the county took time.");
    assert.equal(entry.sessionType, "agent test");
    assert.equal(entry.consent, true);
    assert.ok(entry.elapsedMs > 0);
    assert.equal(entry.caseInputs.county, "Wake");
    assert.equal(entry.caseInputs.wording, "approved");
    assert.match(entry.evidenceChecksum, /^[0-9a-f]{64}$/);
    assert.ok(await submit.isDisabled());
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", {name:"Export my response as JSON"}).click();
    const download = await downloadEvent;
    assert.deepEqual(JSON.parse(await fs.readFile(await download.path(), "utf8")), entry);
    await page.reload();
    await blind(page);
    assert.deepEqual(await saved(), [entry]);
    assert.deepEqual(errors, []);
    console.log("PASS agent test " + width + "px: blind DOM, raw records, consent, verdicts, elapsed time, local persistence and JSON export");
  } finally {
    await context.close();
  }
}

(async () => {
  for (const suffix of ["mp4", "vtt"]) {
    const name = "BLACKOUT-recovery-drill." + suffix;
    const approved = await fs.readFile(path.resolve(__dirname, "../review", name));
    const published = await fs.readFile(path.resolve(__dirname, "../presentation", name));
    assert.ok(approved.equals(published), name + " must match the approved review copy");
  }
  const browser = await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    await run(browser, 1280);
    await run(browser, 390);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

"use strict";
/*
 * Browser regression for exhibit/verify.html. Needs Node and Playwright (a development-only dependency,
 * like the other check-*.cjs files). Set BLACKOUT_TEST_CHROME to use an installed Chrome or Edge.
 * The page is served over a local loopback server so the SQLite request can be blocked in one test.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {chromium} = require("playwright");
const Hash = require("./verify-hash.js");

const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css",
  ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml"};
function serve(root) {
  const server = http.createServer((request, response) => {
    const file = path.join(root, decodeURIComponent(new URL(request.url, "http://local").pathname));
    if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, {"content-type": types[path.extname(file)] || "application/octet-stream"}).end(data);
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
let browser, server, base;
const text = async (page, selector) => (await page.locator(selector).textContent()).trim();
const settled = page => page.waitForFunction(() => {
  const findings = document.getElementById("findings");
  return !findings.hidden && findings.dataset.state === "fresh" && findings.getAttribute("aria-busy") === "false";
});
async function open(options = {}) {
  const context = await browser.newContext({acceptDownloads: true});
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", error => page.errors.push(error.message));
  if (options.blockSql) await page.route("**/vendor/sql-asm.js", route => route.abort());
  // Every page script is `defer`, so it has run by DOMContentLoaded. Waiting for "load" also waited for the
  // large hero images and timed out once on a busy machine (1 run in 4, before any assertion).
  await page.goto(base + "/verify.html", {waitUntil: "domcontentloaded"});
  await page.locator("summary").click();      // "Challenge the checker" holds the claim, packet and county controls
  return page;
}
// FV-5: the verifier asks its question before showing verdicts. These tests take the explicit skip.
async function check(page) { await page.click("#check"); await page.click("#answer-skip"); await settled(page); }
async function set(page, id, value) { await page.selectOption("#" + id, value); await settled(page); }
const recordValue = (page, label) => page.evaluate(label => {
  const term = [...document.querySelectorAll("#records dt")].find(node => node.textContent === label);
  return term ? term.nextElementSibling.textContent : null;
}, label);
async function downloaded(page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
  return JSON.parse(fs.readFileSync(await download.path(), "utf8"));
}
const refit = saved => { const {checksum, engine, ...rest} = saved; return {...rest, engine, checksum: Hash.sha256(Hash.canonical(rest))}; };
async function loadFile(page, object) {
  await page.setInputFiles("#replay-file", {name: "evidence.json", mimeType: "application/json", buffer: Buffer.from(typeof object === "string" ? object : JSON.stringify(object))});
  await page.waitForFunction(() => document.getElementById("replay-result").textContent.length > 0);
  return text(page, "#replay-result");
}

test("R-commit the persisted row, not a dropdown, drives intake; the applicant sees the same timeout", async () => {
  const page = await open();
  await check(page);
  assert.equal(await text(page, "#intake-title"), "Submission unconfirmed");
  const sees = await recordValue(page, "Applicant sees");
  assert.equal(await recordValue(page, "Rows read"), "0 intake row(s) in total, 0 for DEMO-017");
  assert.match(await recordValue(page, "Receiver read"), /Reopened SQLite file · \d+ bytes · sha256 [0-9a-f]{12}…/);
  const deadline = await text(page, "#deadline-title");
  await set(page, "receipt", "match");
  assert.equal(await text(page, "#intake-title"), "Received in this simulation");
  assert.equal(await recordValue(page, "Applicant sees"), sees);
  assert.equal(await recordValue(page, "Rows read"), "1 intake row(s) in total, 1 for DEMO-017");
  assert.match(await recordValue(page, "Receiver receipt"), /^SIM-[0-9A-F]{10} \/ DEMO-017$/);
  assert.match(await recordValue(page, "Retry check"), /created no second row \(1 row before, 1 after\)/);
  assert.equal(await text(page, "#deadline-title"), deadline);
  assert.match(await text(page, "#change"), /The intake verdict changed\. The deadline finding stayed the same\./);
  assert.deepEqual(page.errors, []);
});

test("R-match a receipt for another applicant, or an unreachable receiver, leaves intake unconfirmed", async () => {
  const page = await open();
  await check(page);
  await set(page, "receipt", "other");
  assert.equal(await text(page, "#intake-title"), "Submission unconfirmed");
  assert.match(await text(page, "#intake-why"), /different application \(DEMO-018\)/);
  assert.match(await recordValue(page, "Receiver receipt"), /None found for DEMO-017 · receipt on file for DEMO-018/);
  await set(page, "receipt", "unavailable");
  assert.equal(await text(page, "#intake-title"), "Submission unconfirmed");
  assert.match(await recordValue(page, "Receiver"), /Unavailable \(no-database\)/);
  assert.doesNotMatch(await text(page, "#intake-why"), /denied|rejected/i);
});

test("R-approval changing only received to approved leaves the deadline and the receipt alone", async () => {
  const page = await open();
  await check(page);
  await set(page, "claim", "2025-04-07");
  await set(page, "receipt", "match");
  const before = {deadline: await text(page, "#deadline-title"), intake: await text(page, "#intake-title"), receipt: await recordValue(page, "Receiver receipt")};
  assert.equal(await page.locator("#decision").isHidden(), true);
  await set(page, "wording", "approved");
  assert.equal(await text(page, "#wording-text"), "approved");
  assert.equal(await text(page, "#deadline-title"), before.deadline);
  assert.equal(await text(page, "#intake-title"), before.intake);
  assert.equal(await recordValue(page, "Receiver receipt"), before.receipt);
  assert.equal(await page.locator("#decision").isVisible(), true);
  assert.equal(await text(page, "#decision-title"), "Approval unconfirmed");
  assert.match(await text(page, "#decision-why"), /Missing evidence: a decision on application DEMO-017/);
  assert.match(await text(page, "#change"), /^The approval finding changed\. The deadline finding and the intake verdict stayed the same\./);
  assert.match(await text(page, "#correction"), /does not establish approval/);
});

test("R-program March 12: the Public Assistance notice cannot establish the household deadline; restoring the household notice does", async () => {
  const page = await open();
  await check(page);
  await set(page, "day", "2025-03-12");
  await set(page, "claim", "2025-04-07");
  await set(page, "packet", "other");
  assert.equal(await text(page, "#deadline-title"), "No applicable notice");
  assert.match(await text(page, "#deadline-why"), /Public Assistance[\s\S]*cannot establish a household’s Individual Assistance deadline/);
  assert.match(await text(page, "#deadline-why"), /Missing evidence: an Individual Assistance notice/);
  assert.match(await text(page, "#notices"), /Different program · cannot establish this deadline/);
  assert.match(await text(page, "#notices"), /Public Assistance program\./);
  assert.match(await text(page, "#notices"), /North Carolina Department of Public Safety, March 11, 2025/);
  const intake = await text(page, "#intake-title");
  await set(page, "packet", "full");
  assert.equal(await text(page, "#deadline-title"), "Supported as of March 12");
  assert.match(await text(page, "#notices"), /Governing notice/);
  assert.equal(await text(page, "#intake-title"), intake);
});

test("R-county a county absent from the governing notice makes coverage unverified without touching intake", async () => {
  const page = await open();
  await check(page);
  await set(page, "claim", "2025-04-07");
  await set(page, "receipt", "match");
  await set(page, "county", "Wake");
  assert.equal(await text(page, "#deadline-title"), "Coverage unverified");
  assert.match(await text(page, "#deadline-why"), /Wake County is not among them/);
  assert.equal(await page.locator("#program-date").isVisible(), true);
  assert.match(await text(page, "#program-date"), /Published program date: April 7, 2025 · NC Department of Public Safety · March 7 extension/);
  assert.match(await text(page, "#coverage-line"), /Coverage for Wake County: not listed in the governing notice/);
  assert.equal(await text(page, "#intake-title"), "Received in this simulation");
  await set(page, "county", "Buncombe");                          // the listed county is untouched by the rule
  assert.equal(await text(page, "#deadline-title"), "Supported as of March 10");
  assert.match(await text(page, "#coverage-line"), /Coverage for Buncombe County: listed in the governing notice/);
  assert.match(await text(page, "#program-date"), /Published program date: April 7, 2025/);
});

test("R-nocounties March 6: the notice names no counties, so the household deadline is unconfirmed for every county and the program date stays separate", async () => {
  const page = await open();
  await check(page);
  await set(page, "day", "2025-03-06");
  for (const county of ["Buncombe", "Wake"]) {
    await set(page, "county", county);
    assert.equal(await text(page, "#deadline-title"), "Coverage unverified");
    assert.equal(await page.locator("#program-date").isVisible(), true);                      // shown, not merely present in the DOM
    assert.equal(await page.locator("#coverage-line").isVisible(), true);
    assert.match(await text(page, "#program-date"), /Published program date: March 8, 2025 · Governor’s Office · March 6 reminder/);
    assert.match(await text(page, "#coverage-line"), new RegExp("Coverage for " + county + " County: not established"));
    assert.match(await text(page, "#deadline-why"), /does not list counties[\s\S]*unconfirmed/);
    assert.match(await text(page, "#deadline-why"), /Missing evidence: a notice available on or before March 6, 2025/);
    assert.match(await text(page, "#correction"), /published Individual Assistance program deadline was March 8, 2025[\s\S]*unconfirmed/);
    assert.doesNotMatch(await text(page, "#findings"), /March 7|April 7|March 11/);          // nothing from after that day
    assert.doesNotMatch((await text(page, "#deadline-title")) + (await text(page, "#correction")), /Supported as of/);
    assert.equal(await text(page, "#case-county"), county + " County, NC");
  }
  for (const claim of ["2025-03-08", "2025-04-07"]) {
    await set(page, "claim", claim);
    assert.equal(await text(page, "#deadline-title"), "Coverage unverified");                // the claimed date does not matter
  }
  await set(page, "receipt", "match");
  assert.equal(await text(page, "#intake-title"), "Received in this simulation");             // intake is independent of coverage
  const saved = await downloaded(page);
  assert.equal(saved.verdicts.deadline.status, "coverage-unverified");
  assert.equal(saved.verdicts.deadline.coverage, "not-itemized");
  assert.equal(saved.verdicts.deadline.program_date.date, "2025-03-08");
  assert.match(saved.correction[0].text, /unconfirmed/);
  assert.equal(saved.verdicts.intake.title, "Received in this simulation");
  assert.match(await loadFile(page, saved), /^Replay matches\./);
  const forged = JSON.parse(JSON.stringify(saved));
  forged.verdicts.deadline.title = "Supported as of March 6";
  const forgedResult = await loadFile(page, refit(forged));
  assert.match(forgedResult, /Replay mismatch\. The saved file and a fresh run disagree on: verdicts\./);
  assert.deepEqual(page.errors, []);
});

test("R-header the case header follows the selected county immediately, switches back, and resets", async () => {
  const page = await open();
  assert.equal(await text(page, "#case-county"), "Buncombe County, NC");                     // before any check
  const change = value => page.evaluate(value => {                                           // one task: change event, then read
    const select = document.getElementById("county");
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    return document.getElementById("case-county").textContent;
  }, value);
  assert.equal(await change("Wake"), "Wake County, NC", "[R-header] the header follows the county in the same task");
  assert.equal(await change("Buncombe"), "Buncombe County, NC", "[R-header] switching back updates the header");
  assert.equal(await change("Wake"), "Wake County, NC");
  await check(page);
  assert.equal(await text(page, "#case-county"), "Wake County, NC");
  assert.match(await text(page, "#deadline-why"), /Wake County/);
  assert.equal(await change("Buncombe"), "Buncombe County, NC");                           // switching back, with results showing
  await settled(page);
  assert.equal(await text(page, "#case-county"), "Buncombe County, NC");
  assert.match(await text(page, "#deadline-why"), /Buncombe County/);
  // The header does not wait for a run: hold the next run and change the county.
  await page.evaluate(() => {
    const original = BlackoutVerify.assess.bind(BlackoutVerify);
    window.__hold = true;
    BlackoutVerify.assess = (inputs, options) => window.__hold
      ? new Promise(resolve => { window.__release = () => resolve(original(inputs, options)); })
      : original(inputs, options);
  });
  await page.selectOption("#county", "Wake");
  await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
  assert.equal(await text(page, "#case-county"), "Wake County, NC");
  await page.evaluate(async () => { window.__hold = false; window.__release(); await new Promise(r => setTimeout(r, 0)); });
  await settled(page);
  assert.equal(await text(page, "#case-county"), "Wake County, NC");
  // Reset returns the header and the control to Buncombe.
  await page.focus("#reset");
  await page.keyboard.press("Enter");
  assert.equal(await text(page, "#case-county"), "Buncombe County, NC", "[R-header] reset returns the header to Buncombe");
  assert.equal(await page.locator("#county").inputValue(), "Buncombe");
  assert.deepEqual(page.errors, []);
});

test("R-replay download carries a checksum, and replay from a saved file matches or exposes each tampered field", async () => {
  const page = await open();
  await check(page);
  await set(page, "claim", "2025-04-07");
  await set(page, "receipt", "match");
  const saved = await downloaded(page);
  assert.equal(saved.format, "blackout-verify-replay-1");
  assert.equal(saved.verdicts.intake.title, "Received in this simulation");
  const {checksum, engine, ...body} = saved;
  assert.equal(checksum, Hash.sha256(Hash.canonical(body)));
  assert.match(saved.receipt.receipt_ref, /^SIM-[0-9A-F]{10}$/);
  assert.match(await loadFile(page, saved), /^Replay matches\./);
  const badRef = JSON.parse(JSON.stringify(saved)); badRef.receipt.receipt_ref = "SIM-0000000000";
  const refResult = await loadFile(page, badRef);
  assert.match(refResult, /Replay mismatch[\s\S]*receipt[\s\S]*checksum/);
  const badPacket = JSON.parse(JSON.stringify(saved)); badPacket.packet_sha256 = "f".repeat(64);
  const packetResult = await loadFile(page, refit(badPacket));
  assert.match(packetResult, /Replay mismatch\. The saved file and a fresh run disagree on: packet_sha256\./, "[R-replay] a changed packet fingerprint is a visible mismatch");
  assert.match(await loadFile(page, "{not json"), /not valid JSON/);
  assert.deepEqual(page.errors, []);
});

test("R-stale a superseded run that finishes late cannot render or re-enable the download", async () => {
  const page = await open();
  await check(page);
  await page.evaluate(() => {
    const original = BlackoutVerify.assess.bind(BlackoutVerify);
    window.__hold = true;
    BlackoutVerify.assess = (inputs, options) => inputs.wording === "approved" && window.__hold
      ? new Promise(resolve => { window.__release = () => resolve(original(inputs, options)); })
      : original(inputs, options);
  });
  await page.selectOption("#wording", "approved");                    // run A: held
  await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
  assert.equal(await page.locator("#download").isDisabled(), true);
  assert.equal(await page.locator("#findings").getAttribute("aria-busy"), "true");
  await page.selectOption("#wording", "received");                    // run B: completes first
  await settled(page);
  assert.equal(await page.locator("#download").isEnabled(), true);
  await page.evaluate(async () => { window.__hold = false; window.__release(); await new Promise(r => setTimeout(r, 0)); });
  assert.equal(await page.locator("#decision").isHidden(), true, "[R-stale] the superseded run did not render");
  assert.equal(await text(page, "#wording-text"), "received");
  assert.equal(await page.locator("#findings").getAttribute("data-state"), "fresh");
  assert.equal((await downloaded(page)).inputs.wording, "received");
});

test("R-stale reset works from the keyboard and discards a run still in flight", async () => {
  const page = await open();
  await check(page);
  await page.evaluate(() => {
    const original = BlackoutVerify.assess.bind(BlackoutVerify);
    window.__hold = true;
    BlackoutVerify.assess = (inputs, options) => window.__hold
      ? new Promise(resolve => { window.__release = () => resolve(original(inputs, options)); })
      : original(inputs, options);
  });
  await page.selectOption("#receipt", "match");
  await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
  await page.focus("#reset");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#findings").isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "check");
  assert.equal(await page.locator("#receipt").inputValue(), "draft");
  assert.equal(await page.locator("#download").isDisabled(), true);
  await page.evaluate(async () => { window.__hold = false; window.__release(); await new Promise(r => setTimeout(r, 0)); });
  assert.equal(await page.locator("#findings").isHidden(), true);       // the late run stayed discarded
  assert.equal(await page.locator("#download").isDisabled(), true);
});

test("if SQLite cannot start, intake stays unconfirmed and no receipt is invented", async () => {
  const page = await open({blockSql: true});
  await page.selectOption("#receipt", "match");
  await check(page);
  assert.equal(await text(page, "#intake-title"), "Submission unconfirmed");
  assert.match(await recordValue(page, "Receiver"), /Unavailable \(engine-unavailable\)/);
  assert.equal(await text(page, "#deadline-title"), "Outdated deadline");  // the independent deadline check still works
});

test("FV-5 verdicts stay hidden until the visitor answers the deadline question or skips it", async () => {
  const verdictText = () => page.evaluate(() => ["deadline-title", "intake-title", "decision-title", "correction", "records"]
    .map(id => document.getElementById(id).textContent).join("").trim());
  const page = await open();
  await page.click("#check");
  await page.locator("#family-question").waitFor({state: "visible"});
  assert.match(await text(page, "#family-question-title"), /would you tell this family the deadline had passed\?/);
  assert.equal(await page.locator("#findings").isHidden(), true, "[FV-5] findings stay hidden before the answer");
  assert.equal(await verdictText(), "", "[FV-5] no verdict text exists before the answer");
  assert.equal(await page.locator("#download").isDisabled(), true, "[FV-5] no evidence download before the answer");
  await page.selectOption("#receipt", "match");                     // changing evidence before answering reveals nothing
  assert.equal(await verdictText(), "", "[FV-5] a control change before the answer reveals nothing");
  await page.click("#answer-no");
  await settled(page);
  assert.equal(await page.locator("#family-question").isHidden(), true);
  assert.match(await text(page, "#family-answer"), /You answered: no, it was still open/, "[FV-5] the answer is shown beside the records");
  assert.equal(await text(page, "#deadline-title"), "Outdated deadline", "[FV-5] the verdicts appear after the answer");
  assert.equal(await text(page, "#intake-title"), "Received in this simulation");
  await page.focus("#reset");
  await page.keyboard.press("Enter");
  await page.click("#check");
  assert.equal(await page.locator("#family-question").isVisible(), true, "[FV-5] after a reset the question is asked again");
  assert.equal(await verdictText(), "");
  await page.click("#answer-skip");
  await settled(page);
  assert.match(await text(page, "#family-answer"), /You skipped the question/, "[FV-5] an explicit skip also reveals the records");
  assert.deepEqual(page.errors, []);
});

test("R-scope controls are labelled, there is exactly one <summary>, and scope labels are visible", async () => {
  const page = await open();
  assert.equal(await page.locator("summary").count(), 1);
  const unlabelled = await page.locator("select, input[type=file]").evaluateAll(nodes => nodes.filter(node => !node.labels.length).map(node => node.id));
  assert.deepEqual(unlabelled, []);
  await check(page);
  assert.match(await text(page, ".scope"), /Historical exercise · fictional applicant DEMO-017 · browser-local SQLite simulation/);
  assert.match(await text(page, ".case-line"), /Fictional applicant/);
});

(async () => {
  server = await serve(__dirname);
  base = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({executablePath: process.env.BLACKOUT_TEST_CHROME || undefined});
  let failed = 0;
  try {
    for (const [name, fn] of tests) {
      try { await fn(); console.log("PASS  " + name); }
      catch (error) { failed++; console.log("FAIL  " + name + "\n      " + String(error.stack || error).split("\n").slice(0, 7).join("\n      ")); }
    }
  } finally { await browser.close(); server.close(); }
  console.log("\n" + (tests.length - failed) + " passed, " + failed + " failed, " + tests.length + " total");
  process.exitCode = failed ? 1 : 0;
})();

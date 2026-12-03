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
  await page.locator("#answer summary").click();      // "Challenge the checker" holds the claim, packet and county controls
  return page;
}
// FV-5: the verifier asks its question before showing verdicts. These tests take the explicit skip.
async function check(page) { await page.click("#check"); await page.click("#answer-skip"); await settled(page); }
async function set(page, id, value) { await page.selectOption("#" + id, value); await settled(page); }
const recordValue = (page, label) => page.evaluate(label => {
  const term = [...document.querySelectorAll("#records dt")].find(node => node.textContent === label);
  return term ? term.nextElementSibling.textContent : null;
}, label);
async function downloaded(page, button = page.locator("#download")) {
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return JSON.parse(fs.readFileSync(await download.path(), "utf8"));
}
const refit = saved => { const {checksum, engine, ...rest} = saved; return {...rest, engine, checksum: Hash.sha256(Hash.canonical(rest))}; };
// Hold runs of the verifier's engine so a test decides when each response arrives. `only` limits the hold to runs whose
// inputs contain all of the given values; other runs go through at once. Held runs are released by index.
const holdRuns = (page, only = null) => page.evaluate(only => {
  const original = BlackoutVerify.assess.bind(BlackoutVerify);
  window.__held = [];
  window.__hold = true;
  BlackoutVerify.assess = (inputs, options) => window.__hold && (!only || Object.entries(only).every(([key, value]) => inputs[key] === value))
    ? new Promise(resolve => window.__held.push(() => resolve(original(inputs, options).finally(() => { window.__done = true; }))))
    : original(inputs, options);
}, only);
// Releases one held run and waits until its result has been handed back and the page has had time to act on it,
// so a late response that wrongly renders would be visible to the next assertion. With `resume`, later runs are no longer held.
const release = (page, index, {resume = false} = {}) => page.evaluate(async ([index, resume]) => {
  if (resume) window.__hold = false;
  window.__done = false;
  window.__held[index]();
  for (let i = 0; i < 200 && !window.__done; i++) await new Promise(r => setTimeout(r, 25));
  await new Promise(r => setTimeout(r, 100));
}, [index, resume]);
// While the findings are stale their cards and correction are dimmed by verify.css; fresh findings are fully opaque.
// Wait for the CSS transition to finish (an event in the page, not a fixed delay), then read the computed opacity.
const dimmed = (page, expected) => page.waitForFunction(expected => ["#findings .cards", "#findings .correction"].every(selector => {
  const node = document.querySelector(selector);
  return node && Math.abs(Number(getComputedStyle(node).opacity) - expected) < 0.001;
}), expected);
const snapshotOf = page => page.evaluate(() => ({state: document.getElementById("findings").dataset.state,
  busy: document.getElementById("findings").getAttribute("aria-busy"), download: document.getElementById("download").disabled,
  verdicts: ["deadline-title", "intake-title", "case-county", "claimed-text", "wording-text"].map(id => document.getElementById(id).textContent).join("|")}));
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
  assert.equal(await text(page, "#deadline-title + #county-guidance"), "The March 7 notice doesn’t list Wake County, so it can’t confirm this household’s deadline.");
  assert.match(await text(page, "#deadline-why"), /Wake County is not among them/);
  assert.equal(await page.locator("#program-date").isVisible(), true);
  assert.match(await text(page, "#program-date"), /Published program date: April 7, 2025 · NC Department of Public Safety · March 7 extension/);
  assert.match(await text(page, "#coverage-line"), /Coverage for Wake County: not listed in the governing notice/);
  assert.equal(await text(page, "#intake-title"), "Received in this simulation");
  await set(page, "county", "Buncombe");                          // the listed county is untouched by the rule
  assert.equal(await text(page, "#deadline-title"), "Supported as of March 10");
  assert.ok(await page.locator("#county-guidance").isHidden());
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
  await holdRuns(page);
  await page.selectOption("#county", "Wake");
  await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
  assert.equal(await text(page, "#case-county"), "Wake County, NC");
  await release(page, 0, {resume: true});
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
  await dimmed(page, 1);
  await holdRuns(page, {wording: "approved"});
  await page.selectOption("#wording", "approved");                    // run A: held
  await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
  assert.equal(await page.locator("#download").isDisabled(), true);
  assert.equal(await page.locator("#findings").getAttribute("aria-busy"), "true");
  await dimmed(page, 0.45);                                           // [R-stale] the old verdict is dimmed while it is stale
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#findings .cards")).opacity), "0.45", "[R-stale] the stale verdict cards are dimmed to 0.45");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#findings .correction")).opacity), "0.45", "[R-stale] the stale correction is dimmed to 0.45");
  await page.selectOption("#wording", "received");                    // run B: completes first
  await settled(page);
  assert.equal(await page.locator("#download").isEnabled(), true);
  await dimmed(page, 1);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#findings .cards")).opacity), "1", "[R-stale] fresh findings are not dimmed");
  await release(page, 0, {resume: true});                             // the older response arrives late
  assert.equal(await page.locator("#decision").isHidden(), true, "[R-stale] the superseded run did not render");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#findings .cards")).opacity), "1", "[R-stale] a late response does not dim or change the fresh findings");
  assert.equal(await text(page, "#wording-text"), "received");
  assert.equal(await page.locator("#findings").getAttribute("data-state"), "fresh");
  assert.equal((await downloaded(page)).inputs.wording, "received");
});

test("R-stale reset works from the keyboard and discards a run still in flight", async () => {
  const page = await open();
  await check(page);
  await holdRuns(page);
  await page.selectOption("#receipt", "match");
  await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
  await page.focus("#reset");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#findings").isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "check");
  assert.equal(await page.locator("#receipt").inputValue(), "draft");
  assert.equal(await page.locator("#download").isDisabled(), true);
  await release(page, 0, {resume: true});
  assert.equal(await page.locator("#findings").isHidden(), true);       // the late run stayed discarded
  assert.equal(await page.locator("#download").isDisabled(), true);
});

// Gap closures. Every supported input, by the engine's name and the control that sets it.
const CONTROLS = {asOf: "day", claimed: "claim", packet: "packet", county: "county", receiver: "receipt", wording: "wording"};
test("R-stale every supported input invalidates the verdict and download, and a late older response cannot bring them back", async () => {
  const engineInputs = await (await open()).evaluate(() => Object.keys(BlackoutVerify.OPTIONS).sort());
  assert.deepEqual(engineInputs, Object.keys(CONTROLS).sort(), "[R-stale] the test covers every input the engine supports");
  for (const [name, id] of Object.entries(CONTROLS)) {
    const page = await open();
    await check(page);
    const values = await page.locator("#" + id + " option").evaluateAll(nodes => nodes.map(node => node.value));
    const current = await page.locator("#" + id).inputValue();
    const [first, second] = values.filter(value => value !== current).concat(current);   // two values, the second may be the original
    const before = await snapshotOf(page);
    assert.equal(before.state, "fresh");
    assert.equal(before.download, false);
    await holdRuns(page);
    await page.selectOption("#" + id, first);                              // run A, held
    await page.waitForFunction(() => document.getElementById("findings").dataset.state === "stale");
    const staleA = await snapshotOf(page);
    assert.equal(staleA.state, "stale", "[R-stale] changing " + name + " marks the old verdict stale");
    assert.equal(staleA.busy, "true", "[R-stale] changing " + name + " marks the findings busy");
    assert.equal(staleA.download, true, "[R-stale] changing " + name + " disables the download");
    await page.selectOption("#" + id, second);                             // run B, held, newer
    await release(page, 0);                                                // the older response arrives late
    const afterLate = await snapshotOf(page);
    assert.equal(afterLate.state, "stale", "[R-stale] a late response for " + name + " cannot mark the findings fresh");
    assert.equal(afterLate.busy, "true");
    assert.equal(afterLate.download, true, "[R-stale] a late response for " + name + " cannot re-enable the download");
    assert.equal(afterLate.verdicts.split("|").slice(0, 2).join("|"), before.verdicts.split("|").slice(0, 2).join("|"),
      "[R-stale] a late response for " + name + " renders no verdict");
    await page.evaluate(() => { window.__hold = false; });
    await release(page, 1);                                                // the newest response renders
    await settled(page);
    assert.equal((await snapshotOf(page)).download, false);
    assert.equal((await downloaded(page)).inputs[name], second, "[R-stale] only the newest " + name + " value reaches the download");
    assert.deepEqual(page.errors, []);
  }
});

test("R-retry replaying again and again leaves the same single persisted row on the page", async () => {
  const page = await open();
  await check(page);
  await set(page, "receipt", "match");
  const receipt = await recordValue(page, "Receiver receipt");
  const saved = await downloaded(page);
  for (let i = 0; i < 3; i++) {
    assert.match(await loadFile(page, saved), /^Replay matches\./);          // replay from the saved file
    assert.equal(await recordValue(page, "Rows read"), "1 intake row(s) in total, 1 for DEMO-017", "[R-retry] the page still reads 1 row after replay " + i);
    await page.click("#replay"); await settled(page);                        // the page's own replay toggle, to draft
    assert.equal(await recordValue(page, "Rows read"), "0 intake row(s) in total, 0 for DEMO-017");
    await page.click("#replay"); await settled(page);                        // and back to the committed run
    assert.equal(await recordValue(page, "Rows read"), "1 intake row(s) in total, 1 for DEMO-017", "[R-retry] the replay toggle never creates a second row (" + i + ")");
    assert.equal(await recordValue(page, "Receiver receipt"), receipt, "[R-retry] the same receipt after replay " + i);
    assert.match(await recordValue(page, "Retry check"), /created no second row \(1 row before, 1 after\)/, "[R-retry] resubmission creates no second row after replay " + i);
  }
});

test("R-replay a forged snapshot and saved verdict show a visible mismatch with the fresh values, and the page keeps its own verdict", async () => {
  const page = await open();
  await check(page);
  await set(page, "day", "2025-03-06");
  await set(page, "county", "Wake");
  await set(page, "receipt", "match");
  const saved = await downloaded(page);
  const shown = await text(page, "#deadline-title");
  assert.equal(shown, "Coverage unverified");
  const forged = JSON.parse(JSON.stringify(saved));
  forged.snapshot = "blackout-verify-packet-forged";
  forged.verdicts.deadline.title = "Supported as of March 6";
  forged.verdicts.deadline.status = "supported";
  const result = await loadFile(page, refit(forged));
  assert.doesNotMatch(result, /Replay matches/, "[R-replay] a forged snapshot and verdict never display as a match");
  assert.match(result, /Replay mismatch\. The saved file and a fresh run disagree on: snapshot, verdicts\./, "[R-replay] the mismatch names the snapshot and the verdicts");
  const lines = await page.locator("#replay-result li").allTextContents();
  assert.ok(lines.some(line => line.includes('snapshot — saved "blackout-verify-packet-forged"') && line.includes('fresh run "blackout-verify-packet-2025-12-02"')),
    "[R-replay] the fresh snapshot is shown beside the forged one");
  assert.ok(lines.some(line => line.startsWith("verdicts — saved") && line.includes("fresh run")), "[R-replay] the verdicts line shows saved and fresh values");
  assert.equal(await text(page, "#deadline-title"), shown, "[R-replay] the forged verdict is not reused as the page's verdict");
  assert.match(await loadFile(page, saved), /^Replay matches\./);
  assert.deepEqual(page.errors, []);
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

test("A one-input comparison keeps the original run and exports both replayable records", async () => {
  const page = await open();
  await page.setViewportSize({width: 390, height: 844});
  await check(page);
  const original = await downloaded(page);
  await page.locator("#open-comparison").press("Enter");
  assert.equal(await page.locator(":focus").getAttribute("id"), "compare-title");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("data-compare"), "wording");
  for (const [key, finding] of [["receiver", "application intake"], ["county", "household deadline"], ["wording", "award claim"]]) {
    const control = page.locator('[data-compare="' + key + '"]');
    await control.focus();
    await control.press("Enter");
    await page.waitForSelector("#compare-output tbody");
    assert.equal(await text(page, "#compare-status"), "Changed findings: " + finding + ".");
    assert.equal(await control.getAttribute("aria-pressed"), "true");
    const fixed = await downloaded(page, page.getByRole("button", {name: "Save original evidence"}));
    const changed = await downloaded(page, page.getByRole("button", {name: "Save changed evidence"}));
    assert.deepEqual(fixed, original);
    assert.deepEqual(Object.keys(fixed.inputs).filter(input => fixed.inputs[input] !== changed.inputs[input]), [key]);
    assert.equal(changed.verdicts.intake.status, key === "receiver" ? "received" : "unconfirmed");
    assert.equal(changed.observed.matching_rows, key === "receiver" ? 1 : 0);
    assert.equal(changed.observed.decision_rows, 0);
    if (key === "county") assert.equal(changed.verdicts.deadline.coverage, "unlisted");
    if (key === "wording") assert.equal(changed.verdicts.approval.status, "unconfirmed");
    const replayOK = await page.evaluate(async saved => (await BlackoutVerify.replay(saved, {SQL: await initSqlJs()})).ok, changed);
    assert.equal(replayOK, true);
  }
  assert.equal(await page.locator("#compare-output table").evaluate(table => table.getBoundingClientRect().right <= window.innerWidth), true);
  await set(page, "receipt", "unavailable");
  assert.equal(await page.locator("#compare-output table").count(), 0);
  await page.locator('[data-compare="wording"]').click();
  await page.waitForSelector("#compare-output tbody");
  assert.match(await text(page, "#compare-output"), /Receiver unavailable/);
  await page.click("#reset");
  assert.equal(await page.locator("#compare-output").innerText(), "");
  assert.deepEqual(page.errors, []);
});

test("The same-timeout challenge finds a checked alternative and withholds it for an unreadable receiver", async () => {
  const page = await open();
  await page.setViewportSize({width:390, height:844});
  await check(page);
  await set(page, "county", "Wake");
  await set(page, "wording", "approved");
  const challenge = page.locator("#same-timeout");
  await challenge.focus();
  await challenge.press("Enter");
  await page.waitForSelector("#compare-output .same-message");
  const fixed = await downloaded(page, page.getByRole("button", {name: "Save original evidence"}));
  const changed = await downloaded(page, page.getByRole("button", {name: "Save changed evidence"}));
  assert.deepEqual(Object.keys(fixed.inputs).filter(key => fixed.inputs[key] !== changed.inputs[key]), ["receiver"]);
  assert.equal(changed.inputs.county, "Wake");
  assert.equal(changed.inputs.wording, "approved");
  assert.deepEqual(fixed.applicant, changed.applicant);
  assert.ok((await text(page, ".same-message")).includes(fixed.applicant.message));
  assert.ok((await text(page, "#compare-output")).includes("check for a receiver receipt matching this application and draft"));
  assert.deepEqual([fixed.observed.matching_rows, changed.observed.matching_rows], [0, 1]);
  assert.notEqual(fixed.observed.artifact.sha256, changed.observed.artifact.sha256);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const record of [fixed, changed]) {
    assert.equal(await page.evaluate(async saved => (await BlackoutVerify.replay(saved, {SQL: await initSqlJs()})).ok, record), true);
  }
  await set(page, "receipt", "unavailable");
  await challenge.press("Enter");
  await page.waitForFunction(() => {
    const status = document.querySelector("#compare-status").textContent;
    return status.length > 0 && !status.startsWith("Looking for");
  });
  assert.equal(await page.locator("#compare-output table").count(), 0);
  assert.match(await text(page, "#compare-status"), /receiver|database|artifact/i);
  assert.deepEqual(page.errors, []);
});

test("A family note carries the current finding, historical source and matching evidence checksum", async () => {
  const page = await open();
  assert.equal(await page.locator("#save-note").isVisible(), false);
  await check(page);
  await set(page, "county", "Wake");
  await set(page, "wording", "approved");
  for (const state of ["match", "unavailable"]) {
    await set(page, "receipt", state);
    const evidence = await downloaded(page);
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("#save-note")]);
    assert.equal(file.suggestedFilename(), "blackout-family-note.txt");
    const note = fs.readFileSync(await file.path(), "utf8");
    assert.match(note, /Historical exercise with a fictional applicant/);
    assert.match(note, /Wake County/);
    assert.match(note, /deadline is unconfirmed/);
    assert.match(note, /https:\/\//);
    assert.ok(note.includes(evidence.checksum));
    assert.ok(note.includes(evidence.verdicts.intake.reason));
    for (const line of evidence.correction) assert.ok(note.includes(line.text));
    if (state === "match") assert.ok(note.includes(evidence.receipt.receipt_ref));
    else assert.doesNotMatch(note, /SIM-[0-9A-F]{10}/);
  }
  await page.click("#reset");
  assert.equal(await page.locator("#save-note").isDisabled(), true);
});

test("The same case exposes only findings supported by the selected sources", async () => {
  const page = await open();
  const panel = page.locator("#source-lab");
  const results = panel.locator("dd");
  assert.ok(await panel.isHidden());
  await check(page);
  await set(page, "county", "Buncombe");
  await set(page, "wording", "approved");
  await set(page, "receipt", "match");
  await panel.getByRole("button", {name: "Notice only"}).click();
  assert.match(await results.nth(0).innerText(), /April 7/);
  assert.match(await results.nth(1).innerText(), /Unconfirmed/);
  await panel.getByRole("button", {name: "Receiver only"}).click();
  assert.match(await results.nth(0).innerText(), /Unconfirmed/);
  assert.match(await results.nth(1).innerText(), /SIM-/);
  assert.match(await results.nth(2).innerText(), /0 matching decision rows/);
  await set(page, "county", "Wake");
  assert.equal(await panel.getByRole("button", {name: "Receiver only"}).getAttribute("aria-pressed"), "true");
  await panel.getByRole("button", {name: "Both sources"}).click();
  assert.equal(await panel.getByRole("button", {name: "Both sources"}).getAttribute("aria-pressed"), "true");
  assert.match(await results.nth(0).innerText(), /Household date unconfirmed/);
  await set(page, "receipt", "unavailable");
  assert.match(await results.nth(1).innerText(), /Receiver unavailable/);
  await page.click("#reset");
  assert.ok(await panel.isHidden());
  await check(page);
  assert.equal(await panel.getByRole("button", {name: "Both sources"}).getAttribute("aria-pressed"), "true");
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
  server = await serve(path.resolve(__dirname,".."));
  base = "http://127.0.0.1:" + server.address().port + "/exhibit";
  browser = await chromium.launch({executablePath: process.env.BLACKOUT_TEST_CHROME || undefined});
  let failed = 0;
  try {
    for (const [name, fn] of tests) {
      try { await fn(); console.log("PASS  " + name); }
      catch (error) { failed++; console.log("FAIL  " + name + "\n      " + String(error.stack || error).split("\n").slice(0, 7).join("\n      ")); }
      finally { await Promise.all(browser.contexts().map(context => context.close())); }
    }
  } finally { await browser.close(); server.close(); }
  console.log("\n" + (tests.length - failed) + " passed, " + failed + " failed, " + tests.length + " total");
  process.exitCode = failed ? 1 : 0;
})();

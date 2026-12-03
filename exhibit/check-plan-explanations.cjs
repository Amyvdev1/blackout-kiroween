"use strict";
/*
 * Plan explanations and decision-first reveal (.kiro/specs/first-visit-clarity: FV-1, FV-2, FV-3, FV-4).
 *   node exhibit/check-plan-explanations.cjs              all checks (the browser part needs Playwright + Chrome/Edge)
 *   node exhibit/check-plan-explanations.cjs --no-browser engine and coverage checks only
 *   node exhibit/check-plan-explanations.cjs --coverage-only [--engine <path to engine.py>]
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const ENGINE_PY = path.resolve(option("--engine") || path.join(ROOT, "blackout", "engine.py"));
const X = require("./plan-explanations.js");
global.window = {initSqlJs: require("./vendor/sql-asm.js")};
require("./live-engine.js");

const tests = [];
const test = (name, fn, browser = false) => tests.push({name, fn, browser});
const usd = cents => new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"}).format(cents / 100);

/* FV-3 --------------------------------------------------------------------------------- */
function pythonCodes(source) {
  const codes = new Set();
  for (const line of source.split(/\r?\n/)) {
    if (!/append\(|reasons|return "invalid"/.test(line)) continue;
    // A literal opening a list or a call argument. `record["data_status"]` is a subscript (a "[" after a name), not a reason.
    for (const match of line.matchAll(/(?:\(|(?<![\w\]])\[)f?"([a-z]+(?:_[a-z]+)+)(?::\{|")/g)) codes.add(match[1]);
  }
  const dynamic = /f"\{type\(exc\)\.__name__\}:/.test(source);   // an exception's class name becomes the reason
  return {codes, dynamic};
}
function browserCodes(source) {
  const start = source.indexOf("function reasons("), end = source.indexOf("async function run(");
  assert.ok(start !== -1 && end > start, "live-engine.js reasons() block found");
  return new Set([...source.slice(start, end).matchAll(/"([a-z]+(?:_[a-z]+)+):?"/g)].map(match => match[1]));
}
test("FV-3 every reason code either engine can emit maps to an explanation", async () => {
  const py = pythonCodes(fs.readFileSync(ENGINE_PY, "utf8"));
  const js = browserCodes(fs.readFileSync(path.join(__dirname, "live-engine.js"), "utf8"));
  assert.ok(py.codes.size >= 11, "found " + py.codes.size + " Python reason codes");   // guards against a silently broken extractor
  assert.ok(js.size >= 6, "found " + js.size + " browser reason codes");
  const unmapped = [...py.codes].filter(code => !X.covers(code)).map(code => "engine.py: " + code)
    .concat([...js].filter(code => !X.covers(code)).map(code => "live-engine.js: " + code));
  if (py.dynamic && !X.covers("engine_error")) unmapped.push("engine.py: exception class names (engine_error)");
  assert.deepEqual(unmapped, [], "[FV-3] unmapped reason codes: " + unmapped.join(", "));
  for (const code of [...py.codes, ...js]) {
    const [item] = X.explain({reasons: [code + ":ID-1"], operations: [{id: "ID-1", state: "authorized", amountCents: 100}]});
    assert.ok(item.mapped && item.store && item.why && item.fix, "[FV-3] " + code + " has a store, a reason and a fix");
  }
  assert.equal(X.explain({reasons: ["ValueError:bad file"]})[0].code, "engine_error", "[FV-3] Python exceptions map to engine_error");
  console.log("      codes: engine.py " + [...py.codes].sort().join(", ") + (py.dynamic ? ", <exception>" : "") + " | live-engine.js " + [...js].sort().join(", "));
});

/* FV-2 --------------------------------------------------------------------------------- */
const run = request => window.BlackoutLive.run(request);
test("FV-2 explanations come from the engine's reasons and rows, so IDs, amounts and the prior receipt change what is shown", async () => {
  const variants = [{id: "CASE-01", amountCents: 25000}, {id: "NAV-7731", amountCents: 1234}];
  const seen = {};
  for (const variant of variants) for (const alreadyDelivered of [false, true]) for (const plan of ["earlier", "paused", "later"]) {
    const label = [variant.id, variant.amountCents, alreadyDelivered ? "prior" : "clean", plan].join(" / ");
    const result = await run({...variant, plan, alreadyDelivered});
    const items = X.explain({reasons: result.reasons, operations: result.ledger, receipts: result.receipts,
      context: {preexisting: alreadyDelivered ? [result.cancelledId] : [], restartCounts: result.restartCounts}});
    if (result.status === "accepted") { assert.equal(items.length, 0, label); continue; }
    assert.ok(items.length > 0 && items.every(item => item.mapped), "[FV-2] " + label + ": every rejected or incomplete plan is explained");
    const text = JSON.stringify(items);
    assert.ok(items.every(item => !item.operationId || item.operationId.startsWith(variant.id + "-")), "[FV-2] " + label + ": operation IDs come from this run");
    assert.ok(text.includes(usd(variant.amountCents)), "[FV-2] " + label + ": the amount shown is this run's amount");
    for (const other of variants.filter(v => v !== variant)) assert.ok(!text.includes(other.id + "-") && !text.includes(usd(other.amountCents)), label + ": nothing from another run");
    if (result.reasons.some(r => r.startsWith("cancelled_action_executed:"))) {
      const item = items.find(i => i.code === "cancelled_action_executed");
      assert.equal(item.operationId, result.cancelledId, label);
      assert.equal(item.observed, "A receipt for " + usd(variant.amountCents), label);
      assert.match(item.fix, alreadyDelivered ? /already there before the recovery started/ : /Restore a queue snapshot taken after the cancellation/,
        "[FV-2] " + label + ": the already-delivered receipt changes what to fix");
    }
    seen[label] = items.map(item => item.code + ":" + item.operationId);
  }
  assert.deepEqual(seen["CASE-01 / 25000 / clean / earlier"], ["cancelled_action_executed:CASE-01-C"]);
  assert.deepEqual(seen["CASE-01 / 25000 / clean / paused"], ["worker_not_resumed:null", "authorized_work_not_completed:CASE-01-A"]);
  assert.deepEqual(seen["NAV-7731 / 1234 / prior / later"], ["cancelled_action_executed:NAV-7731-C", "authorized_work_not_completed:NAV-7731-A"]);
});
test("FV-2 recorded plans are explained from the Python engine's reasons and recorded rows", async () => {
  const record = JSON.parse(fs.readFileSync(path.join(__dirname, "evidence.json"), "utf8"));
  const operations = X.fromRecorded(record.operations);
  let explained = 0;
  for (const plan of record.cases) {
    assert.ok(Array.isArray(plan.reasons), plan.id + " carries the engine's reasons");
    const items = X.explain({reasons: plan.reasons, operations, receipts: X.fromRecordedReceipts(plan.receipts)});
    if (plan.status === "acceptable") { assert.deepEqual(items, [], plan.id); continue; }
    explained++;
    assert.ok(items.length && items.every(item => item.mapped && /^T-\d$/.test(item.operationId || "T-0")), "[FV-2] " + plan.id + " is explained with its recorded IDs");
    assert.ok(JSON.stringify(items).includes("$250.00"), plan.id + ": recorded amount shown");
  }
  assert.equal(explained, 2);
});

/* Browser: FV-1 and FV-4 ----------------------------------------------------------------- */
const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json",
  ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png"};
function serve() {
  const server = http.createServer((request, response) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(request.url, "http://local").pathname));
    if (!file.startsWith(ROOT)) { response.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, {"content-type": types[path.extname(file)] || "application/octet-stream"}).end(data);
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}
let browser, base;
async function openLab(hash = "#live") {
  const context = await browser.newContext({acceptDownloads: true, reducedMotion: "reduce", viewport: {width: 1280, height: 900}});
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", error => page.errors.push(error.message));
  await page.goto(base + "exhibit/index.html" + hash, {waitUntil: "domcontentloaded"});
  return page;
}
async function configure(page, id, amount) {
  await page.fill("#live-id", id);
  await page.fill("#live-amount", amount);
}
// Text a visitor could read about this run, outside the form inputs. Scripts and the recorded JSON are excluded.
const runText = (page, id) => page.evaluate(id => {
  const live = document.getElementById("live").cloneNode(true);
  live.querySelectorAll("script, input, select, option").forEach(node => node.remove());
  return {text: live.textContent, mentions: live.textContent.includes(id + "-"), verdictCells: document.querySelectorAll("#live [data-verdict]").length,
    rows: document.querySelectorAll("#live-all-rows tr").length, explanations: document.querySelectorAll("#live .plan-explanation").length,
    downloads: [...document.querySelectorAll("#download-live, #download-handoff, #review-recovery")].filter(link => link.hasAttribute("href") || !link.hidden).length};
}, id);
async function decide(page, choice) {
  await page.locator("#plan-decision").waitFor({state: "visible"});
  await page.check('#plan-decision input[value="' + choice + '"]');
  await page.click("#reveal-outcomes");
  await page.locator("#live-all-result").waitFor({state: "visible"});
}

test("FV-4 the three-plan comparison stays out of the DOM until the first decision, and a changed decision is recorded", async () => {
  const page = await openLab();
  await configure(page, "FV-CASE-4", "77.10");
  await page.click("#run-all-live");
  await page.locator("#plan-decision").waitFor({state: "visible"});
  const before = await runText(page, "FV-CASE-4");
  assert.equal(before.mentions, false, "[FV-4] no receipt or operation ID from this run is in the DOM before the decision");
  assert.equal(before.verdictCells + before.rows + before.explanations, 0, "[FV-4] no verdict, row or explanation is in the DOM before the decision");
  assert.doesNotMatch(before.text, /Accepted · Reopen|Rejected · Keep offline|Incomplete · Keep offline|met the reopening criteria|\$77\.10/,
    "[FV-4] no outcome text before the decision");
  assert.equal(before.downloads, 0, "[FV-4] no download is offered before the decision");
  assert.equal(await page.locator("#live-all-result").isHidden(), true);
  await page.click("#reveal-outcomes");                                            // a decision is required
  assert.equal(await page.locator("#live-all-result").isHidden(), true, "[FV-4] revealing without a choice does nothing");
  await decide(page, "earlier");
  const after = await runText(page, "FV-CASE-4");
  assert.ok(after.mentions && after.rows >= 3, "[FV-4] the outcomes appear after the decision");
  assert.match(await page.locator("#first-decision-result").textContent(), /Your first decision: Reopen with “Resume the earlier queue”\. The receipts point elsewhere/);
  await page.selectOption("#change-decision", "later");
  const log = await page.locator("#decision-log li").allTextContents();
  assert.deepEqual(log, ["Before the reveal: Reopen with “Resume the earlier queue”", "After the reveal, changed to: Reopen with “Resume the later queue”"],
    "[FV-4] a changed decision after the reveal is recorded");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download-live")]);
  const saved = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.deepEqual(saved.decisions, [{stage: "before reveal", choice: "earlier"}, {stage: "after reveal", choice: "later"}], "[FV-4] the download records both decisions");
  assert.deepEqual(page.errors, []);
  await page.context().close();
}, true);

test("FV-1/FV-2 each rejected or incomplete plan shows the disagreeing records, why, and what to fix; new inputs change them", async () => {
  const page = await openLab();
  const rows = () => page.evaluate(() => [...document.querySelectorAll("#live-all-explanations [data-plan]")].map(row => ({
    plan: row.dataset.plan,
    records: [...row.querySelectorAll(".explanation-records tbody tr")].map(tr => [...tr.cells].map(td => td.textContent)),
    why: [...row.querySelectorAll(".explanation-why")].map(p => p.textContent),
    fix: [...row.querySelectorAll(".explanation-fix")].map(p => p.textContent)})));
  for (const [id, amount, cents] of [["CASE-01", "250.00", 25000], ["NAV-7731", "12.34", 1234]]) {
    await configure(page, id, amount);
    await page.click("#run-all-live");
    await decide(page, "none");
    const shown = await rows();
    assert.deepEqual(shown.map(row => row.plan), ["earlier", "paused"], "[FV-1] the rejected and the incomplete plan are explained; the accepted one is not");
    assert.deepEqual(await page.locator("#live-all-rows td[aria-describedby]").evaluateAll(cells => cells.map(c => c.getAttribute("aria-describedby"))),
      ["explanation-earlier", "explanation-paused"], "[FV-1] each explained plan's decision cell points to its explanation");
    assert.equal(await page.locator("#live-all-rows tr").count(), 3, "the comparison table keeps exactly one row per plan");
    const earlier = shown[0], paused = shown[1];
    assert.deepEqual(earlier.records, [["Receiver", id + "-C", "No payment. The ledger marks " + id + "-C canceled.", "A receipt for " + usd(cents)]],
      "[FV-1] store, operation, expected and observed for the canceled payment");
    assert.deepEqual(paused.records.map(r => r.slice(0, 2)), [["Worker", "—"], ["Receiver", id + "-A"]], "[FV-1] paused plan: worker and missing receipt");
    assert.equal(paused.records[1][2], "One receipt for " + usd(cents) + ". The ledger marks " + id + "-A approved.", "[FV-2] expected value follows the amount");
    assert.ok(earlier.why[0].length > 20 && /^Before reopening: /.test(earlier.fix[0]), "[FV-1] one sentence on why it matters and what to fix");
    const all = JSON.stringify(shown);
    for (const other of ["CASE-01", "NAV-7731"].filter(other => other !== id)) assert.ok(!all.includes(other + "-"), "[FV-2] no IDs left over from the previous inputs");
  }
  await page.click("#change-receiver");                                           // the canceled payment already delivered
  await decide(page, "later");
  const prior = await rows();
  assert.deepEqual(prior.map(row => row.plan), ["earlier", "paused", "later"], "[FV-1] all three plans are rejected and explained");
  assert.ok(prior.every(row => /already there before the recovery started/.test(row.fix.join(" "))), "[FV-2] the prior receipt changes what to fix");
  // A single run explains itself too.
  await page.selectOption("#live-plan", "paused");
  await page.click("#run-live");
  await page.locator("#live-result").waitFor({state: "visible"});
  assert.match(await page.locator("#live-explanation").textContent(), /Already|Receiver|Worker/, "[FV-1] a single rejected or incomplete run is explained");
  assert.deepEqual(page.errors, []);
  await page.context().close();
}, true);

test("FV-1 the recorded challenge explains a rejected plan after the visitor decides", async () => {
  const context = await browser.newContext({reducedMotion: "reduce", viewport: {width: 1280, height: 900}});
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base + "exhibit/index.html", {waitUntil: "domcontentloaded"});
  if (await page.locator("#prediction").isVisible()) await page.click("#prediction button[type=submit]");
  assert.equal(await page.locator("#feedback .plan-explanation").count(), 0, "no explanation before the decision");
  await page.click('[data-action="hold"]');
  const box = page.locator("#feedback .plan-explanation");
  await box.waitFor();
  const cells = await box.locator(".explanation-records tbody td").allTextContents();
  assert.deepEqual(cells, ["Receiver", "T-1", "No payment. The ledger marks T-1 canceled.", "A receipt for $250.00 to Acct-A"],
    "[FV-1] the recorded rejected plan shows its disagreeing receiver record");
  assert.match(await box.locator(".explanation-fix").textContent(), /^Before reopening: Keep the system offline/);
  assert.deepEqual(errors, []);
  await context.close();
}, true);

(async () => {
  const coverageOnly = args.includes("--coverage-only"), noBrowser = args.includes("--no-browser") || coverageOnly;
  const selected = tests.filter(t => coverageOnly ? t.name.startsWith("FV-3") : !(noBrowser && t.browser));
  let server, failed = 0;
  try {
    if (selected.some(t => t.browser)) {
      const {chromium} = require("playwright");
      server = await serve();
      base = "http://127.0.0.1:" + server.address().port + "/";
      browser = await chromium.launch({executablePath: process.env.BLACKOUT_TEST_CHROME || undefined});
    }
    for (const {name, fn} of selected) {
      try { await fn(); console.log("PASS  " + name); }
      catch (error) { failed++; console.log("FAIL  " + name + "\n      " + String(error.message).split("\n").slice(0, 4).join("\n      ")); }
    }
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
  }
  console.log("\n" + (selected.length - failed) + " passed, " + failed + " failed, " + selected.length + " total" +
    (selected.length < tests.length ? " (" + (tests.length - selected.length) + " browser checks not run)" : ""));
  process.exitCode = failed ? 1 : 0;
})();

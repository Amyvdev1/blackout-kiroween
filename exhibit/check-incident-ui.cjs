/* Run with Node, Playwright and Chromium. The page uses its real bundled SQLite engine. */
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {pathToFileURL} = require("node:url");
const path = require("node:path");

const entry = pathToFileURL(path.join(__dirname, "incident.html")).href;
const find = (page, name) => page.locator("#incident-" + name);

async function handoff(page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    find(page, "download").press("Enter"),
  ]);
  assert.match(download.suggestedFilename(), /\.md$/i);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function evidence(page) {
  return page.locator("#incident-services dd,#incident-evidence dd").evaluateAll(nodes =>
    Object.fromEntries(nodes.map(node => [node.id.replace("incident-",""), node.textContent])));
}

async function events(page) {
  return find(page, "timeline").locator("li").evaluateAll(nodes =>
    nodes.map(node => ({action:node.dataset.action, outcome:node.dataset.outcome, text:node.textContent})));
}

async function act(page, action) {
  const before = (await events(page)).length;
  await find(page, action).press("Enter");
  await page.waitForFunction(count => document.querySelectorAll("#incident-timeline li").length > count, before);
  const history = await events(page);
  assert.equal(history.length, before + 1);
  assert.equal(history.at(-1).action, action);
  return evidence(page);
}

async function start(page, index, seed) {
  const picker = find(page, "scenario");
  await find(page, "seed").fill(seed);
  await picker.press("Home");
  for (let i = 0; i < index; i++) await picker.press("ArrowDown");
  await find(page, "start").press("Enter");
  await find(page, "work").waitFor({state:"visible"});
  assert.deepEqual(await events(page), []);
}

async function main() {
  const browser = await chromium.launch({headless:true, executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  const errors = [];
  try {
    const page = await browser.newPage({viewport:{width:320,height:720},reducedMotion:"reduce"});
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(new URL("index.html#live", entry).href);
    await page.getByRole("link", {name:"Incident desk"}).press("Enter");
    await page.waitForURL(entry);
    assert.ok(await find(page,"work").isHidden());
    await page.keyboard.press("Tab");
    assert.match(await page.locator(":focus").innerText(), /Skip to incident controls/);
    for (const [index, scenario] of ["partial","cancelled","unavailable","payee"].entries()) {
      const seed = "QA_" + scenario.toUpperCase();
      await start(page,index,seed);
      const untouched = await evidence(page);
      assert.equal(untouched.backup, scenario === "payee" ? "wrong-payee" : "current");
      assert.equal(untouched.integrity, "ok");
      assert.equal(untouched.checkpoint, "100");
      assert.match(untouched.digest, /^[0-9a-f]{64}$/);
      assert.equal(untouched["new-units"], "Unknown");
      const lookup = await act(page,"lookup");
      assert.match(lookup["lookup-state"], /read.only/i);
      for (const key of ["payments-state","shipping-state","warehouse-receipts","confirmed-units","remaining-units","new-units"]) {
        assert.equal(lookup[key], untouched[key], "lookup must not open fulfillment or imply evidence: " + key);
      }
      await act(page,"dispatch");
      await act(page,"retry");
      const payment = await act(page,"inspect-payment");
      const inspected = await act(page,"inspect-shipping");
      const dispatched = await act(page,"dispatch");
      const retried = await act(page,"retry");
      const log = await events(page);
      assert.deepEqual(log.map(event => event.action), ["lookup","dispatch","retry","inspect-payment","inspect-shipping","dispatch","retry"]);
      assert.ok(log.every(event => event.outcome && event.text.trim().length > 5));
      assert.deepEqual(log.slice(1,3).map(event => event.outcome), ["held","held"]);
      assert.deepEqual(log.slice(-2).map(event => event.outcome),
        scenario === "partial" ? ["dispatched","deduplicated"] : ["held","held"]);
      assert.equal(retried["new-units"], dispatched["new-units"]);
      assert.equal(retried["warehouse-receipts"], dispatched["warehouse-receipts"]);
      const report = await handoff(page);
      assert.ok(report.includes(seed));
      assert.ok(report.includes(untouched.digest));
      for (const event of log) assert.ok(report.includes(event.text));
      for (const selector of ["services","evidence"]) {
        const displayed = await find(page,selector).locator("dl > div, :scope > div").evaluateAll(nodes =>
          nodes.map(node => [node.querySelector("dt").textContent, node.querySelector("dd").textContent]));
        assert.ok(displayed.length >= 3);
        for (const [label,value] of displayed) assert.ok(report.includes(label + " — " + value));
      }
      if (scenario === "partial") {
        assert.match(inspected["remaining-units"], /^1\b/);
        assert.match(retried["new-units"], /^1\b/);
        assert.equal(retried["confirmed-units"], "3");
        assert.match(retried["remaining-units"], /^0\b/);
        assert.ok(retried["warehouse-receipts"].includes(seed + "-S1"));
        assert.ok(retried["warehouse-receipts"].includes(seed + "-S2"));
        assert.ok(report.includes(seed + "-S1") && report.includes(seed + "-S2"));
      } else {
        assert.ok(!retried["warehouse-receipts"].includes(seed + "-S2"));
        assert.ok(!report.includes(seed + "-S2"));
        if (scenario === "unavailable") {
          assert.equal(retried["shipping-state"], "held");
          assert.match(retried["confirmed-units"], /unknown|unavailable|unobserved/i);
          assert.match(retried["new-units"], /unknown|unavailable|unobserved/i);
        } else {
          assert.match(retried["new-units"], /^0\b/);
        }
        if (scenario === "payee") {
          assert.equal(payment["expected-payee"], "Harbor Studio");
          assert.equal(payment["observed-payee"], "Harbor Supply");
          assert.match(payment["payments-state"], /block/i);
          assert.equal(retried["shipping-state"], "held");
        }
        if (scenario === "cancelled") {
          assert.equal(retried.cancelled, "1");
          assert.equal(retried["confirmed-units"], "2");
          assert.equal(retried["remaining-units"], "0");
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (scenario === "partial") {
        await page.waitForFunction(() => document.getElementById("incident-replay-link").href.includes("#replay="));
        const link = await find(page,"replay-link").getAttribute("href");
        const fresh = await browser.newPage({viewport:{width:320,height:720}});
        try {
          await fresh.goto(new URL(link, entry).href);
          await fresh.waitForFunction(() => document.querySelectorAll("#incident-timeline li").length === 7);
          assert.match(await find(fresh,"replay-status").innerText(), /^Verified replay/);
          assert.deepEqual(await evidence(fresh), retried);
          assert.deepEqual(await events(fresh), log);
        } finally { await fresh.close(); }
      }
      await find(page,"seed").fill(seed + "_EDIT");
      assert.ok(await find(page,"work").isHidden());
      assert.equal(await find(page,"download").getAttribute("href"), null);
      assert.ok(await find(page,"replay-link").isHidden());
    }
    assert.deepEqual(errors, []);
    console.log("Passed four SQLite incidents, independent lookup, held premature actions, exact shipment and retry, portable handoff, fresh-tab replay, invalidation, keyboard and 320px layout.");
  } finally { await browser.close(); }
}

main().catch(error => {console.error(error); process.exitCode = 1;});

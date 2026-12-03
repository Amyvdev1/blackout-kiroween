/* Serve local release assets to Chromium at one origin. External requests are blocked. */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const entry = "https://blackout.test/exhibit/index.html";

async function readDownload(page, selector, filename) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(selector).press("Enter"),
  ]);
  assert.match(file.suggestedFilename(), filename);
  const stream = await file.createReadStream();
  const parts = [];
  for await (const part of stream) parts.push(part);
  return Buffer.concat(parts).toString("utf8");
}

async function downloadEvidence(page) {
  return JSON.parse(await readDownload(page,"#download-live",/\.json$/i));
}

async function checkAllPlans(page) {
  const id = "EXPORT-917";
  const amountCents = 8765;
  const expectedClean = {earlier:["rejected", ["C","A"]], paused:["incomplete", []], later:["accepted", ["A","P"]]};
  await page.locator("#live-id").fill(id);
  await page.locator("#live-amount").fill("87.65");
  for (const alreadyDelivered of [false, true]) {
    await page.locator("#live-already").setChecked(alreadyDelivered);
    assert.equal(await page.locator("#download-handoff").getAttribute("href"), null);
    await page.locator("#run-all-live").press("Enter");
    // FV-4: the comparison is revealed only after a first decision.
    await page.locator("#plan-decision").waitFor({state:"visible"});
    await page.check('#plan-decision input[value="none"]');
    await page.click("#reveal-outcomes");
    await page.locator("#live-all-result").waitFor({state:"visible"});
    const rows = await page.locator("#live-all-rows tr").evaluateAll(rows =>
      rows.map(row => Array.from(row.cells, cell => cell.textContent)));
    assert.equal(rows.length, 3);
    assert.ok(await page.locator("#counts").isHidden());
    assert.match(await page.locator("#live-all-retry").innerText(),
      alreadyDelivered ? /No plan qualified/ : /0 → 1 → 1 → 1 receipts/);
    const data = await downloadEvidence(page);
    const handoff = await readDownload(page,"#download-handoff",/^blackout-EXPORT-917-handoff\.md$/);
    const sections = handoff.split("\n## ");
    assert.equal(sections.length,4);
    assert.ok(sections[0].startsWith(alreadyDelivered ? "# Keep all plans offline\n" : "# Reopen with the later queue\n"));
    assert.ok(sections[0].includes("Case `EXPORT-917` · $87.65"));
    assert.ok(sections[0].includes(alreadyDelivered ? "canceled payment already recorded" : "empty receiver"));
    assert.equal(data.format, "blackout-browser-run-v1");
    assert.equal(data.mode, "all");
    assert.deepEqual(data.inputs, {id, amountCents, alreadyDelivered});
    assert.deepEqual(data.observations.map(item => item.plan), ["earlier", "paused", "later"]);
    for (const [index, item] of data.observations.entries()) {
      const [status, suffixes] = alreadyDelivered ? ["rejected", ["C"]] : expectedClean[item.plan];
      const expectedIds = suffixes.map(suffix => id + "-" + suffix);
      const section = sections[index+1];
      assert.ok(section.startsWith(["Earlier queue","Paused queue","Later queue"][index] + " · " + status));
      assert.deepEqual([...section.matchAll(/`([^`]+)`/g)].map(match => match[1]),expectedIds);
      for (const suffix of suffixes) {
        const name = {C:"Canceled payment",A:"Approved payment",P:"Separate retry test"}[suffix];
        assert.ok(section.includes(name + " receipt `" + id + "-" + suffix + "` · $87.65."));
      }
      assert.ok(section.includes(status === "accepted" ? "0 → 1 → 1 → 1" : "Retry test did not run"));
      if (!suffixes.length) assert.ok(section.includes("No original payment receipts"));
      assert.equal(item.status, status);
      assert.ok(rows[index][2].toLowerCase().includes(status));
      const originalIds = item.receipts.filter(receipt => receipt.id !== item.probeId).map(receipt => receipt.id);
      const expectedSummary = originalIds.length ? originalIds.length + " · " + originalIds.join(", ") : "0 · No receipts";
      assert.equal(rows[index][1], expectedSummary);
      assert.deepEqual(item.receipts.map(row => row.id).sort(), [...expectedIds].sort());
      assert.equal(item.receiptCount, expectedIds.length);
      for (const row of item.receipts) assert.equal(row.amountCents, amountCents);
      assert.equal(item.reopened, status === "accepted");
      assert.deepEqual(item.restartCounts, status === "accepted" ? [0,1,1,1] : []);
      assert.equal(item.sqliteVersion, "3.49.1");
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
}

async function offlinePage(browser, blocked = new Set()) {
  const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
  const assets = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const target = new URL(route.request().url());
    assert.equal(target.origin, new URL(entry).origin);
    if (target.pathname === "/judge/orientation.css") {
      return route.fulfill({path: path.join(__dirname, "../judge/orientation.css"), contentType: "text/css"});
    }
    assert.ok(target.pathname.startsWith("/exhibit/"));
    const filename = target.pathname.slice("/exhibit/".length);
    const fullPath = path.resolve(__dirname, filename);
    assert.ok(fullPath.startsWith(__dirname + path.sep));
    assets.push(filename);
    if (blocked.has(filename)) return route.abort();
    const contentType = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" }[path.extname(filename)];
    await route.fulfill({ body: await fs.readFile(fullPath), contentType });
  });
  return { page, assets, errors };
}

async function checkLive(browser) {
  const { page, assets, errors } = await offlinePage(browser);
  try {
    await page.goto(entry);
    await page.getByRole("button", { name: "Keep offline" }).click();
    assert.ok((await page.getByRole("status").innerText()).startsWith("Correct."));
    assert.deepEqual(assets.filter(name => name.startsWith("vendor/") || name === "live-engine.js"), []);
    await page.locator("#open-live").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#mode").inputValue(), "live");
    const id = page.locator("#live-id");
    const amount = page.locator("#live-amount");
    const seen = page.locator("#live-already");
    const plan = page.locator("#live-plan");
    const run = page.locator("#run-live");
    const result = page.locator("#live-result");
    const verdict = page.locator("#live-verdict");
    const receipts = page.locator("#live-receipts tr");
    await id.fill("QA-57");
    await amount.fill("18.47");
    assert.ok(!assets.includes("vendor/sql-asm.js"));
    const cases = [
      ["earlier", false, "Rejected", ["C", "A"]],
      ["paused", false, "Incomplete", []],
      ["later", false, "Accepted", ["A", "P"]],
      ["earlier", true, "Rejected", ["C"]],
      ["paused", true, "Rejected", ["C"]],
      ["later", true, "Rejected", ["C"]],
    ];
    async function verifyRun(expectedVerdict, expectedIds, dollars) {
      await run.focus();
      await page.keyboard.press("Enter");
      await result.waitFor({state:"visible"});
      assert.match(await verdict.innerText(), new RegExp("^" + expectedVerdict, "i"));
      const rows = await receipts.evaluateAll(rows => rows.map(row => Array.from(row.cells, cell => cell.textContent)));
      if (!expectedIds.length) assert.deepEqual(rows, [["No receipts recorded."]]);
      else {
        assert.deepEqual(rows.map(cells => cells[0]).sort(), [...expectedIds].sort());
        for (const cells of rows) assert.equal(cells[2], dollars);
      }
      const proof = await page.locator("#live-proof").innerText();
      if (expectedVerdict === "Accepted") assert.match(proof, /0 → 1 → 1 → 1/);
      else assert.match(proof, /retry test did not run/);
      assert.equal(await page.evaluate(() => document.activeElement.id), "live-verdict");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }
    for (const [choice, contaminated, expectedVerdict, suffixes] of cases) {
      await plan.selectOption(choice);
      await seen.setChecked(contaminated);
      await verifyRun(expectedVerdict, suffixes.map(suffix => "QA-57-" + suffix), "$18.47");
    }
    await seen.uncheck();
    await id.fill("NEW_82");
    assert.ok(await result.isHidden());
    await amount.fill("0.01");
    for (let repeat = 0; repeat < 2; repeat++) {
      await verifyRun("Accepted", ["NEW_82-A", "NEW_82-P"], "$0.01");
      assert.doesNotMatch(await result.innerText(), /QA-57|\$18\.47/);
    }
    await amount.fill("0.001");
    await run.press("Enter");
    assert.ok(await result.isHidden());
    assert.equal(await amount.evaluate(field => field.validity.stepMismatch), true);
    await amount.fill("0.01");
    await id.fill("invalid ID");
    await run.press("Enter");
    assert.ok(await result.isHidden());
    assert.equal(await id.evaluate(field => field.validity.patternMismatch), true);
    const longId = "LongCase".repeat(5);
    await id.fill(longId);
    await amount.fill("1000000.00");
    await verifyRun("Accepted", [longId + "-A", longId + "-P"], "$1,000,000.00");
    const single = await downloadEvidence(page);
    assert.equal(single.mode, "single");
    assert.ok(await page.locator("#download-handoff").isHidden());
    assert.equal(single.observations.length, 1);
    assert.equal(single.inputs.id, longId);
    assert.equal(single.inputs.amountCents, 100000000);
    assert.equal(single.inputs.alreadyDelivered, false);
    assert.deepEqual(single.observations[0].receipts.map(row => [row.id,row.amountCents]).sort(), [
      [longId + "-A",100000000], [longId + "-P",100000000],
    ]);
    assert.equal(single.observations[0].sqliteVersion, "3.49.1");
    await checkAllPlans(page);
    await seen.uncheck();
    await plan.selectOption("later");
    // Check the UI independently of a successful real engine call. Alter one returned fact.
    await page.evaluate(() => {
      const original = window.BlackoutLive;
      window.BlackoutLive = {async run(inputs) {
        const fault = window.testEvidenceFault;
        if (fault === "different ID") return original.run({...inputs, id:"UNRELATED"});
        if (fault === "wrong plan") {
          const evidence = await original.run({...inputs, plan:"later"});
          return {...evidence, plan:inputs.plan};
        }
        const evidence = await original.run(inputs);
        if (fault === "probe amount") evidence.receipts.find(row => row.id === evidence.probeId).amountCents++;
        if (fault === "unobserved retry") evidence.restartCounts = [];
        return evidence;
      }};
    });
    for (const fault of ["different ID", "probe amount", "unobserved retry", "wrong plan"]) {
      if (fault === "wrong plan") await plan.selectOption("paused");
      await page.evaluate(fault => {window.testEvidenceFault = fault;}, fault);
      await run.press("Enter");
      await page.waitForFunction(() => /^Not verified/i.test(document.querySelector("#live-status").textContent));
      assert.ok(await result.isHidden());
      assert.ok(await page.locator("#download-live").isHidden());
    }
    await page.locator("#run-all-live").press("Enter");
    await page.waitForFunction(() => /^Not verified/i.test(document.querySelector("#live-status").textContent));
    assert.ok(await page.locator("#live-all-result").isHidden());
    assert.ok(await page.locator("#download-live").isHidden());
    assert.ok(await page.locator("#download-handoff").isHidden());
    assert.equal(await page.locator("#download-handoff").getAttribute("href"), null);
    assert.equal(assets.filter(name => name === "vendor/sql-asm.js").length, 1);
    assert.equal(assets.filter(name => name === "live-engine.js").length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  const unavailable = new Set(["vendor/sql-asm.js"]);
  const blocked = await offlinePage(browser, unavailable);
  try {
    await blocked.page.goto(entry + "#live");
    assert.equal(await blocked.page.locator("#mode").inputValue(), "live");
    await blocked.page.locator("#run-live").focus();
    await blocked.page.keyboard.press("Enter");
    await blocked.page.waitForFunction(() => /^Not verified/i.test(document.querySelector("#live-status").textContent));
    assert.ok(await blocked.page.locator("#live-result").isHidden());
    assert.ok(blocked.assets.includes("vendor/sql-asm.js"));
    unavailable.clear();
    await blocked.page.locator("#run-live").press("Enter");
    await blocked.page.locator("#live-result").waitFor({state:"visible"});
    assert.match(await blocked.page.locator("#live-verdict").innerText(), /^Rejected/);
    assert.deepEqual(blocked.errors, []);
  } finally {
    await blocked.page.close();
  }
  console.log("Passed six live SQLite plan/receipt combinations, clean and preseeded three-plan comparisons, three JSON downloads, custom and maximum inputs, repeat and change, four inconsistent evidence responses, runtime failure and retry, lazy offline replay, keyboard and 320px layout.");
}

module.exports = { checkLive };

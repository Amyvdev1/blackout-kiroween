/* From the release root: node exhibit/check-server-ui.cjs (Playwright and Chromium). */
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const browser = await chromium.launch({headless:true, executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    const page = await browser.newPage({viewport:{width:320, height:720}});
    const errors = [];
    const requests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => requests.push(request.url()));
    await page.goto(pathToFileURL(path.join(__dirname, "server.html")).href);
    const ui = name => page.locator("#server-" + name);
    const backup = ui("backup");
    const version = ui("version");
    const point = ui("point");
    const note = ui("note");
    const accept = ui("accept");
    const history = ui("history");
    const retry = ui("retry");

    async function keySelect(field, value) {
      const values = await field.locator("option").evaluateAll(options => options.map(option => option.value));
      const index = values.indexOf(value);
      assert.ok(index >= 0, value);
      await field.focus();
      await field.press("Home");
      for (let step = 0; step < index; step++) await field.press("ArrowDown");
      assert.equal(await field.inputValue(), value);
    }

    async function waitText(locator, pattern) {
      await page.waitForFunction(({id, source, flags}) => {
        const text = document.getElementById(id)?.textContent || "";
        return new RegExp(source,flags).test(text);
      }, {id:await locator.getAttribute("id"), source:pattern.source, flags:pattern.flags}, {timeout:8000});
    }

    async function narrow() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        "Server rehearsal overflowed the 320px viewport");
    }

    async function verify() {
      const previous = await ui("run").textContent();
      await ui("check").press("Enter");
      await page.waitForFunction(previous => {
        const run = document.querySelector("#server-run").textContent;
        return /[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}/i.test(run) &&
          run !== previous && !document.querySelector("#server-evidence").hidden;
      }, previous);
      const rows = await ui("trace").locator("tbody tr").evaluateAll(rows =>
        rows.map(row => Array.from(row.cells, cell => cell.textContent)));
      return new Map(rows.map(([name, ...cells]) => [name, cells]));
    }

    assert.equal(await backup.inputValue(), "wrong-payee");
    assert.equal(await version.inputValue(), "2");
    assert.equal(await point.inputValue(), "100");
    assert.ok(await accept.isDisabled());
    await note.fill("Hold until the receiver matches the intended payee.");
    let trace = await verify();
    assert.deepEqual(trace.get("Database integrity").slice(0,2), ["ok","ok"]);
    assert.deepEqual(trace.get("Transfer amount (cents)").slice(0,2), ["9317","9317"]);
    assert.deepEqual(trace.get("Authorized transfer ID").slice(0,2), ["T-47","T-47"]);
    assert.deepEqual(trace.get("Payee").slice(0,2), ["Harbor Studio","Harbor Supply"]);
    assert.match(trace.get("Payee")[2], /fail/i);
    assert.ok(await accept.isDisabled());
    assert.match(await ui("status").innerText(), /^Blocked/);
    await narrow();
    await keySelect(backup, "older");
    trace = await verify();
    assert.deepEqual(trace.get("Recovery checkpoint").slice(0,2), ["At least 100","90"]);
    assert.match(trace.get("Recovery checkpoint")[2], /fail/i);
    assert.deepEqual(trace.get("Authorized transfer ID").slice(0,2), ["T-47","Missing"]);
    assert.ok(await accept.isDisabled());
    await keySelect(backup, "current");
    trace = await verify();
    for (const observed of trace.values()) assert.match(observed[2], /pass/i);
    assert.deepEqual(trace.get("Payee").slice(0,2), ["Harbor Studio","Harbor Studio"]);
    const original = await ui("run").textContent();
    const digest = original.match(/[\da-f]{64}\b/)[0];
    await page.waitForFunction(() => !document.querySelector("#server-accept").disabled);
    await accept.press("Enter");
    await waitText(ui("status"), /^Accepted/);
    assert.match(await history.locator("summary").first().innerText(), /^Accepted/);
    await keySelect(backup, "older");
    assert.ok(await accept.isDisabled());
    assert.ok(await ui("probe").isHidden());
    await keySelect(backup, "current");
    assert.ok(await accept.isDisabled());
    assert.match(await history.locator("summary").first().innerText(), /^Stale/);
    assert.equal(await note.inputValue(), "Hold until the receiver matches the intended payee.");
    await verify();
    const repeated = await ui("run").textContent();
    assert.notEqual(repeated, original);
    assert.ok(repeated.includes(digest), "Checking the same image must preserve the backup digest");
    await page.waitForFunction(() => !document.querySelector("#server-accept").disabled);
    await accept.press("Enter");
    await waitText(ui("status"), /^Accepted/);
    await note.fill("Reviewed again with the shift lead.");
    assert.match(await ui("status").innerText(), /^Accepted/);
    assert.equal(await history.locator("li").count(), 4);
    const newest = history.locator("details").first();
    await newest.locator("summary").press("Enter");
    assert.match(await newest.innerText(), /Reviewed again with the shift lead/);
    assert.match(await newest.innerText(), /Check suite server-restore-v1.*Contract T-47-v1/);
    const previous = history.locator("details").nth(1);
    await previous.locator("summary").press("Enter");
    assert.match(await previous.innerText(), /Hold until the receiver matches the intended payee/);
    assert.ok(await retry.isDisabled());
    const state = ui("probe-state");
    const inspect = ui("inspect");
    const availability = ui("available");
    await ui("timeout").press("Enter");
    await waitText(state, /^Unknown/i);
    assert.ok(await retry.isDisabled());
    await availability.press("Space");
    assert.equal(await availability.isChecked(), false);
    await inspect.press("Enter");
    await waitText(state, /^Unknown.*no receipt count/i);
    assert.ok(await retry.isDisabled());
    await availability.press("Space");
    await inspect.press("Enter");
    await waitText(state, /^Committed.*1 receipt/i);
    assert.equal(await retry.isDisabled(), false);
    // Withdrawing evidence must relock a previously enabled retry.
    await availability.press("Space");
    assert.ok(await retry.isDisabled());
    await availability.press("Space");
    assert.ok(await retry.isDisabled());
    await inspect.press("Enter");
    await retry.press("Enter");
    await waitText(state, /^Retry complete.*1 receipt.*0 additional receipts/i);
    assert.ok(await retry.isDisabled());
    assert.ok(await inspect.isDisabled());
    await keySelect(version, "1");
    assert.ok(await ui("probe").isHidden());
    trace = await verify();
    assert.deepEqual(trace.get("Application version"), ["1","2","Fail"]);
    assert.ok(await accept.isDisabled());
    await keySelect(point, "95");
    assert.ok(await ui("evidence").isHidden());
    await narrow();
    assert.deepEqual(errors, []);
    assert.deepEqual(requests.filter(url => /^(https?|wss?):/i.test(url)), []);
    console.log("Passed wrong payee, old checkpoint, verified current image, stale-run invalidation, run identity and digest, shift note history, missing receipt evidence, receipt inspection, one idempotent retry, version mismatch, keyboard and 320px layout.");
  } finally {
    await browser.close();
  }
}

main().catch(error => {console.error(error); process.exitCode = 1;});

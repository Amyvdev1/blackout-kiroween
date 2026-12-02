/* Optional browser test. The published exhibit has no package dependencies. */
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { checkLive } = require("./check-live-ui.cjs");

async function main() {
  const browser = await chromium.launch({headless:true, executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    const radios = page.getByRole("radio");
    const counterfactual = page.getByText("What if the canceled transfer already arrived?");
    assert.equal(await counterfactual.isVisible(), false);
    assert.equal(await radios.count(), 3);
    await radios.first().focus();
    const cases = [
      { recorded: 2, verdict: "rejected", action: "Keep offline" },
      { recorded: 0, verdict: "incomplete", action: "Keep offline" },
      { recorded: 1, verdict: "accepted", action: "Reopen system" },
    ];
    for (const [index, sample] of cases.entries()) {
      const radio = radios.nth(index);
      if (index) {
        await radios.nth(index - 1).focus();
        await page.keyboard.press("ArrowDown");
      }
      assert.equal(await radio.isChecked(), true);
      assert.equal(await page.getByRole("cell", {name:"$250.00 recorded", exact:true}).count(), sample.recorded);
      assert.equal(await page.getByRole("status").innerText(), "");
      const other = sample.action === "Keep offline" ? "Reopen system" : "Keep offline";
      await page.getByRole("button", {name:other}).click();
      assert.ok((await page.getByRole("status").innerText()).startsWith("Look again."));
      await page.getByRole("button", {name:sample.action}).focus();
      await page.keyboard.press("Enter");
      assert.ok((await page.getByRole("status").innerText()).includes("Correct. Recovery " + sample.verdict));
      const proof = page.getByText("Inspect the restart and retry");
      assert.equal(await proof.isVisible(), sample.verdict === "accepted");
    }
    const proof = page.getByText("Inspect the restart and retry");
    await proof.focus();
    await page.keyboard.press("Enter");
    const retryTable = page.getByRole("table", {name:"Recorded retry evidence"});
    const retryStages = await retryTable.getByRole("row").allTextContents();
    assert.deepEqual(retryStages.slice(1), ["Before first post00", "After first post11", "After service restart11", "After same-ID retry11"]);
    assert.ok(await page.getByText("Retry created a transfer: no.", {exact:false}).isVisible());
    assert.ok(await page.getByText("JUDGE-RETRY-01", {exact:false}).isVisible());
    await page.setViewportSize({width:320, height:700});
    const recap = page.getByRole("region", {name:"Your recovery decisions"});
    await page.getByRole("button", {name:"See my decisions"}).click();
    assert.ok((await recap.innerText()).includes("0 of 3 first decisions"));
    assert.equal(await recap.getByRole("listitem").count(), 3);
    assert.ok(await page.evaluate(() => document.activeElement.id === "recap-title"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await counterfactual.focus();
    await page.keyboard.press("Enter");
    assert.ok(await page.getByText("one $250.00 receiver receipt for canceled transfer T-1", {exact:false}).isVisible());
    assert.ok(await page.getByText("4 plans rejected. 0 acceptable.", {exact:false}).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByText("How to read the evidence").click();
    assert.ok(await page.getByRole("link", {name:"Download the recorded evidence", exact:true}).isVisible());
    await radios.first().check();
    assert.equal(await proof.isVisible(), false);
    assert.equal(await retryTable.isVisible(), false);
    assert.equal(await counterfactual.isVisible(), false);
    const url = pathToFileURL(path.join(__dirname, "index.html")).href;
    await page.reload();
    for (const [index, sample] of cases.entries()) {
      assert.equal(await radios.nth(index).isChecked(), true);
      assert.equal(await page.locator("#progress").innerText(), "Plan " + (index+1) + " of 3 Â· " + index + " decided");
      await page.getByRole("button", {name:sample.action}).focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      if (sample.action === "Reopen system") await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.id), "next-plan");
      await page.keyboard.press("Enter");
    }
    assert.ok((await recap.innerText()).includes("3 of 3 first decisions"));
    const decisions = await recap.getByRole("listitem").allTextContents();
    assert.match(decisions[0], /You chose to keep offline\. Rejected\. T-1 was canceled/);
    assert.match(decisions[1], /You chose to keep offline\. Incomplete\. T-2 was authorized/);
    assert.match(decisions[2], /You chose to reopen\. Accepted\. Only the authorized transfer/);
    await recap.getByRole("button", {name:"Start again"}).focus();
    await page.keyboard.press("Enter");
    assert.equal(await recap.isVisible(), false);
    assert.equal(await radios.first().isChecked(), true);
    assert.equal(await page.locator("#progress").innerText(), "Plan 1 of 3 Â· 0 decided");
    await page.goto(url + "#predict");
    await page.reload();
    const mode = page.getByRole("combobox", {name:"Explore the evidence"});
    assert.equal(await mode.inputValue(), "predict");
    const reveal = page.getByRole("button", {name:"Reveal receipts"});
    const reopen = page.getByRole("button", {name:"Reopen system"});
    for (const [index, mask] of [3,0,2].entries()) {
      await radios.nth(index).check();
      assert.equal(await reopen.isVisible(), false);
      assert.equal(await page.getByRole("columnheader", {name:"Receiver receipt"}).isVisible(), false);
      const boxes = page.getByRole("checkbox");
      for (let n = 0; n < 2; n++) {
        if (mask & (1 << n)) {
          await boxes.nth(n).focus();
          await page.keyboard.press("Space");
        }
      }
      await reveal.focus();
      await page.keyboard.press("Enter");
      assert.ok(await page.getByText("Correct prediction.", {exact:false}).isVisible());
      assert.ok(await reopen.isVisible());
    }
    await radios.first().check();
    await reveal.click();
    assert.ok(await page.getByText("Prediction differs.", {exact:false}).isVisible());
    await mode.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await mode.inputValue(), "compare");
    const comparison = page.getByRole("table", {name:"Receiver receipts by plan"});
    const pickLeft = page.getByRole("combobox", {name:"First plan"});
    const pickRight = page.getByRole("combobox", {name:"Second plan"});
    assert.equal(await reopen.isVisible(), false);
    assert.equal(await comparison.isVisible(), true);
    assert.equal(await page.locator("#compare-left option:disabled").getAttribute("value"), await pickRight.inputValue());
    const amounts = ["$250.00 recorded", "No receipt"];
    for (const [leftIndex,rightIndex, canceled, authorized] of [
      [0,2,[0,1],[0,0]],[1,2,[1,1],[1,0]],[1,0,[1,0],[1,0]],
      [2,0,[1,0],[0,0]],[2,1,[1,1],[0,1]],[0,1,[0,1],[0,1]],
    ]) {
      await pickLeft.selectOption({index:leftIndex});
      await pickRight.selectOption({index:rightIndex});
      const rows = comparison.getByRole("row");
      assert.deepEqual(await rows.nth(1).getByRole("cell").allTextContents(), canceled.map(i=>amounts[i]));
      assert.deepEqual(await rows.nth(2).getByRole("cell").allTextContents(), authorized.map(i=>amounts[i]));
    }
    await page.setViewportSize({width:320, height:700});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await mode.selectOption("live");
    await page.locator("#crash-evidence summary").focus();
    await page.keyboard.press("Enter");
    const crash = page.getByRole("table", {name:"Recorded worker crash checkpoints"});
    const counts = await crash.locator("tbody tr").evaluateAll(rows =>
      rows.map(row => Array.from(row.querySelectorAll("td"), cell => cell.textContent)));
    assert.deepEqual(counts, [["1","1"],["1","1"],["1","0"]]);
    assert.match(await page.locator("#crash-outcome").innerText(), /^Passed\./);
    assert.ok(await page.getByText("python -m scenarios.lost_ack", {exact:true}).isVisible());
    assert.equal(await page.getByRole("link", {name:"Open the recorded crash evidence (JSON)"}).getAttribute("href"), "crash-evidence.json");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepEqual(errors, []);
    console.log("Passed the three-plan keyboard walkthrough, first-decision recap and reset, six decisions, four retry checkpoints, the counterfactual, four blind predictions, all six comparison pairs and 320px layout.");
    await checkLive(browser);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

/* Optional browser test. The published exhibit has no package dependencies. */
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const browser = await chromium.launch({ headless: true });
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
    await counterfactual.focus();
    await page.keyboard.press("Enter");
    assert.ok(await page.getByText("one $250.00 receiver receipt for canceled transfer T-1", {exact:false}).isVisible());
    assert.ok(await page.getByText("4 plans rejected. 0 acceptable.", {exact:false}).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByText("How to read the evidence").click();
    assert.ok(await page.getByRole("link", {name:"downloadable evidence"}).isVisible());
    await radios.first().check();
    assert.equal(await proof.isVisible(), false);
    assert.equal(await retryTable.isVisible(), false);
    assert.equal(await counterfactual.isVisible(), false);
    const url = pathToFileURL(path.join(__dirname, "index.html")).href;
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
    assert.deepEqual(errors, []);
    console.log("Passed six decisions, four replay checkpoints, the counterfactual, four blind predictions, all six plan comparison pairs, keyboard use and 320px layout.");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

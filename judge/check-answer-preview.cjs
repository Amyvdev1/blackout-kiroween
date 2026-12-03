// Run with Node and Playwright. Defaults to the local public-release checkout.
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

const pageUrl = process.argv[2] || pathToFileURL(path.resolve(__dirname,
  "../exhibit/verify.html")).href;

// Fixed expected results from the March 6 reminder and March 7 extension.
// Each pair gives the expected result for a March 8 claim and an April 7 claim.
const deadlineTrials = [
  ["2025-03-06","full",["Coverage unverified","Coverage unverified"]],
  ["2025-03-10","full",["Outdated deadline","Supported as of March 10"]],
  ["2025-03-06","other",["No applicable notice","No applicable notice"]],
  ["2025-03-10","other",["No applicable notice","No applicable notice"]],
];
const receipts = [
  ["draft","Submission unconfirmed"],
  ["match","Received in this simulation"],
  ["other","Submission unconfirmed"],
];

async function main() {
  const browser = await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    const page = await browser.newPage();
    await page.goto(pageUrl);
    await page.locator("#check").click();
    await page.locator("#answer-skip").click();
    await page.locator("#answer summary").click();
    let runs = 0;
    for (const [day,packet,expected] of deadlineTrials) {
      await page.locator("#day").selectOption(day);
      await page.locator("#packet").selectOption(packet);
      for (const [i,claim] of ["2025-03-08","2025-04-07"].entries()) {
        await page.locator("#claim").selectOption(claim);
        for (const [record,intake] of receipts) {
          await page.locator("#receipt").selectOption(record);
          await page.locator('#findings[data-state="fresh"][aria-busy="false"]').waitFor();
          const label = [day,packet,claim,record].join(" / ");
          assert.equal(await page.locator("#deadline-title").innerText(),expected[i],label);
          assert.equal(await page.locator("#intake-title").innerText(),intake,label);
          runs++;
        }
      }
    }
    console.log(runs + " combinations passed across the two supported claims. Receiver evidence is simulated.");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

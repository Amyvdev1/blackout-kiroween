"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const {spawn} = require("node:child_process");
const {once} = require("node:events");
const {chromium} = require("playwright");

const sections = [
  ["index.html", "#judge-start"],
  ["exhibit/verify.html", "#check"],
  ["exhibit/index.html", "#start-fresh"],
  ["exhibit/server.html", ".backup-picker button:first-of-type"],
  ["exhibit/incident.html", "#incident-seed"],
  ["exhibit/answers.html", ".answer-jump"],
];
const labels = ["Your role:", "What happened:", "What you're deciding:", "What to look for:", "What you'll learn:"];
const positioning = "A timeout doesn't tell you what happened. BLACKOUT shows what the system actually saved before you retry, restart, or trust an AI's answer.";

async function checkSections(page, base) {
  for (const [route, control] of sections) {
    const errors = [];
    const onError = error => errors.push(error.message);
    page.on("pageerror", onError);
    await page.goto(new URL(route, base).href);
    const briefing = page.locator(".case-opening");
    assert.deepEqual(await briefing.locator("p strong").allTextContents(), labels, route);
    const lines = await briefing.locator("p").all();
    await page.evaluate(() => document.fonts.ready);
    const firstControl = await page.locator(control).boundingBox();
    assert.ok(firstControl, route + " first control missing");
    for (const line of lines) {
      const bounds = await line.boundingBox();
      assert.ok(bounds && bounds.y + bounds.height <= firstControl.y + 1, route + " briefing below the exercise control");
    }
    const bottom = await lines[4].evaluate(el => el.getBoundingClientRect().bottom);
    assert.ok(bottom <= 840, route + " last prompt outside first phone viewport: " + bottom);
    console.log(route + " final prompt ends at " + Math.ceil(bottom) + "px, control starts at " + Math.floor(firstControl.y) + "px");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, route);
    assert.deepEqual(errors, [], route);
    page.off("pageerror", onError);
    console.log("390px PASS: opening precedes first exercise control on " + route);
  }
}

async function sweep(page, base, checkExternal) {
  await page.goto(base);
  const hrefs = await page.locator("a[href]").evaluateAll(links => links.map(link => link.getAttribute("href")));
  const readme = await page.request.get(new URL("README.md", base).href);
  assert.equal(readme.status(), 200);
  for (const match of (await readme.text()).matchAll(/\]\(([^)\s]+)\)/g)) hrefs.push(match[1]);

  const local = new Set(), external = new Set();
  const root = new URL(base);
  for (const href of hrefs) {
    let url = new URL(href, base);
    if (!["http:", "https:"].includes(url.protocol)) continue;
    const pagesPrefix = "/blackout-kiroween/";
    const sourcePrefix = "/Amyvdev1/blackout-kiroween/blob/main/";
    if (url.hostname === "github.com" && url.pathname.startsWith(sourcePrefix)) {
      url = new URL(url.pathname.slice(sourcePrefix.length), root);
    } else if (url.hostname === "amyvdev1.github.io" && url.pathname.startsWith(pagesPrefix)) {
      url = new URL(url.pathname.slice(pagesPrefix.length) + url.search, root);
    } else if (["localhost", "127.0.0.1"].includes(url.hostname)) {
      url = new URL(url.pathname + url.search, root);
    }
    url.hash = "";
    (url.origin === root.origin ? local : external).add(url.href);
  }
  for (const url of local) {
    const response = await page.request.get(url);
    assert.equal(response.status(), 200, url);
    await response.dispose();
  }
  console.log(local.size + " distinct README and landing-page destinations returned HTTP 200 on localhost.");
  if (!checkExternal) {
    console.log(external.size + " off-site destinations require --external for live HTTP checks.");
    return;
  }
  const failures = [];
  for (const url of external) {
    try {
      const response = await page.request.get(url, {timeout:18000});
      console.log(response.status() + " " + url);
      if (response.status() !== 200) failures.push(url + " " + response.status());
      await response.dispose();
    } catch (error) { failures.push(url + " " + error.message.split("\n")[0]); }
  }
  assert.deepEqual(failures, [], "off-site URLs");
}

async function check(browser, address, width) {
  const context = await browser.newContext({viewport:{width, height:840}, reducedMotion:"reduce"});
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(address, {waitUntil:"domcontentloaded"});
    assert.equal(await page.locator(".cin-stage #judge-start.primary").count(), 1);
    assert.equal(await page.locator(".blackout-position").innerText(), positioning);
    assert.equal(await page.locator(".drill-purpose").innerText(), "BLACKOUT is a recovery drill for the person who has to decide whether it's safe to act after a timeout.");
    // Follow the actual skip link from a cold page using only physical keys.
    assert.ok(await page.locator("#findings").isHidden());
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").innerText(), "Skip to the receipt test");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "judge-start");
    await page.keyboard.press("Enter");
    // FV-5: the verifier asks its question first. Still keys only: Tab to the first answer, Enter.
    await page.locator("#family-question").waitFor({state:"visible"});
    assert.match(await page.locator("#family-question-title").innerText(), /one matching receipt.*approved\?/);
    assert.equal(await page.locator("#answer-no").innerText(), "No, I need the award decision");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("id"), "answer-yes");
    await page.keyboard.press("Enter");
    await page.locator('#findings[data-state="fresh"][aria-busy="false"]').waitFor({state:"visible"});
    const receiptVerdict = "Application received. Approval unconfirmed.";
    assert.equal(await page.locator("#findings-title").innerText(), receiptVerdict);
    assert.equal(await page.locator("#intake-title").innerText(), "Received in this simulation");
    assert.equal(await page.locator("#decision-title").innerText(), "Approval unconfirmed");
    assert.match(await page.locator("#decision-why").innerText(), /Missing evidence: a decision on application DEMO-017/);
    assert.equal(await page.locator("#wording").inputValue(), "approved");
    assert.match(await page.locator("#records").innerText(), /SIM-[0-9A-F]+/);
    if (width === 390) {
      await page.evaluate(() => document.fonts.ready);
      const visible = await page.locator("#correction li").evaluateAll(items => {
        const headerBottom = document.querySelector(".mast").getBoundingClientRect().bottom;
        return items.map(item => {
          const bounds = item.getBoundingClientRect();
          return bounds.top >= Math.max(0, headerBottom) && bounds.bottom <= innerHeight;
        });
      });
      assert.deepEqual(visible, [true, true, true], "All three findings and their evidence links fit after the decision");
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.locator('[data-source="both"]').click();
    assert.match(await page.locator("#source-verdicts").innerText(), /Approval unconfirmed.*0 matching decision rows/s);
    await page.reload();
    await page.locator("#judge-start").click();
    await page.locator("#judge-start").click();
    assert.ok(await page.locator("#findings").isHidden());
    await page.getByRole("button", {name:"Check both claims without answering"}).click();
    await page.locator("#findings").waitFor({state:"visible"});
    assert.equal(await page.locator("#findings-title").innerText(), receiptVerdict);
    await page.selectOption("#receipt", "draft");
    await page.waitForFunction(() => document.getElementById("findings").getAttribute("aria-busy") === "false");
    assert.equal(await page.locator("#findings-title").innerText(), "What the records say.");
    console.log(width + "px PASS: Tab, Enter, Enter from root; matching intake and missing award decision; no overflow or page error.");
    await page.goto(address + "#live");
    await page.waitForURL("**/exhibit/index.html#live");
    await page.locator('.green-console[data-active-mode="live"]').waitFor();
    if (width === 390) await checkSections(page, address);
  } finally { await context.close(); }
}

(async () => {
  let address = process.argv.slice(2).find(arg => !arg.startsWith("--"));
  let server, browser;
  try {
    if (!address) {
      const script = "from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler\ns=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)\nprint(s.server_port,flush=True)\ns.serve_forever()";
      server = spawn("python", ["-u", "-c", script], {cwd:path.resolve(__dirname,".."), stdio:["ignore","pipe","ignore"]});
      const [port] = await once(server.stdout, "data");
      address = "http://127.0.0.1:" + Number(port.toString().trim()) + "/";
    }
    browser = await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
    for (const width of [390,1280]) await check(browser,address,width);
    const page = await browser.newPage();
    await sweep(page, address, process.argv.includes("--external"));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill();
  }
})().catch(error => {console.error(error);process.exitCode=1;});

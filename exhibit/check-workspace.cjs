/* Optional shell regression tests; Playwright is never required by the exhibit. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { default: AxeBuilder } = require('@axe-core/playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const browser = await chromium.launch({headless:true, executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const url = pathToFileURL(path.join(__dirname,'index.html')).href;
    const nav = mode => page.locator('.nav-button[data-mode="'+mode+'"]');
    const badge = page.locator('#monitor-state');
    const idle = page.locator('#live-idle');
    async function resize(width) {
      await page.setViewportSize({width,height:1000});
      await page.waitForFunction(expected => innerWidth === expected, width);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    async function synced(mode) {
      await page.waitForFunction(m => document.querySelector('.app-main').dataset.activeMode === m, mode);
      assert.equal(await page.locator('#mode').inputValue(),mode);
      assert.equal(await nav(mode).getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.nav-button[aria-pressed="true"]').count(),1);
      assert.ok(await page.locator('#mode').isVisible());
    }
    for (const mode of ['predict','compare','live']) {
      await page.goto('about:blank');
      await page.goto(url+'#'+mode);
      await synced(mode);
    }
    await page.goto(url);
    for (const mode of ['predict','compare','live','inspect']) {
      await nav(mode).click();
      await synced(mode);
      await page.selectOption('#mode',mode === 'inspect' ? 'compare' : 'inspect');
      await synced(mode === 'inspect' ? 'compare' : 'inspect');
    }
    await page.locator('#open-live').click();
    await synced('live');
    assert.equal(await page.evaluate(() => document.activeElement.id),'live-id');
    assert.equal(await page.getByRole('heading',{level:1}).count(),1);
    assert.ok(await idle.isVisible());
    assert.equal(await badge.innerText(),'Awaiting run');
    assert.equal(await page.locator('#live-form .setup-step').count(),3);
    assert.ok(await page.evaluate(() => ['live-id','live-amount','live-plan','live-already','run-live','run-all-live'].every(id => document.getElementById('live-form').contains(document.getElementById(id)))));
    assert.ok(await page.locator('#live-result').isHidden());
    assert.ok(await page.locator('#live-all-result').isHidden());
    assert.equal(await page.locator('[role="status"]').count(),1);

    await page.fill('#live-id','WORKSPACE-41');
    await page.fill('#live-amount','17.83');
    await page.selectOption('#live-plan','later');
    await page.locator('#run-live').click();
    await page.locator('#live-result').waitFor({state:'visible'});
    await page.waitForFunction(() => document.getElementById('monitor-state').dataset.state === 'complete');
    assert.ok(await idle.isHidden());
    assert.equal(await badge.innerText(),'Run complete');
    assert.equal(await page.evaluate(() => document.activeElement.id),'live-verdict');
    const download = await page.locator('#download-live').getAttribute('href');
    const receipts = await page.locator('#live-receipts').innerText();
    await nav('live').click();
    await synced('live');
    assert.ok(await page.locator('#live-result').isVisible());
    assert.equal(await page.locator('#download-live').getAttribute('href'),download);
    assert.equal(await page.locator('#live-receipts').innerText(),receipts);
    await page.fill('#live-id','NEW-INPUT');
    await page.waitForFunction(() => document.getElementById('monitor-state').dataset.state === 'idle');
    assert.ok(await idle.isVisible());
    assert.ok(await page.locator('#live-result').isHidden());
    assert.ok(await page.locator('#download-live').isHidden());
    assert.ok(await page.locator('#download-handoff').isHidden());
    await page.locator('#run-all-live').click();
    // FV-4: the comparison is revealed only after a first decision.
    await page.locator('#plan-decision').waitFor({state:'visible'});
    await page.waitForFunction(() => document.getElementById('monitor-state').textContent === 'Awaiting your decision');
    await page.check('#plan-decision input[value="later"]');
    await page.click('#reveal-outcomes');
    await page.locator('#live-all-result').waitFor({state:'visible'});
    await page.waitForFunction(() => document.getElementById('monitor-state').textContent === 'Comparison complete');
    assert.ok(await idle.isHidden());
    assert.ok(await page.locator('#download-handoff').isVisible());
    await nav('live').click();
    assert.ok(await page.locator('#download-handoff').isVisible());

    // Actual error path, not a fabricated UI state. The original handler must invalidate both downloads.
    await page.evaluate(() => { window.BlackoutLive = {async run() { throw new Error('workspace injected test failure'); }}; });
    await page.locator('#run-all-live').click();
    await page.waitForFunction(() => document.getElementById('monitor-state').dataset.state === 'unverified');
    assert.equal(await badge.innerText(),'Not verified');
    assert.ok(await idle.isHidden());
    assert.ok(await page.locator('#live-all-result').isHidden());
    assert.ok(await page.locator('#download-live').isHidden());
    assert.ok(await page.locator('#download-handoff').isHidden());
    await page.fill('#live-id','AFTER-FAILURE');
    await page.waitForFunction(() => document.getElementById('monitor-state').dataset.state === 'idle');
    assert.ok(await idle.isVisible());

    for (const mode of ['inspect','predict','compare','live']) {
      await nav(mode).click();
      for (const width of [320,390,768,1440]) {
        await resize(width);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),mode+' overflow at '+width);
        if (width <= 390) {
          assert.ok(await page.locator('.nav-button').evaluateAll(buttons => buttons.every(b => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth;
          })), 'all four mobile modes fit without horizontal navigation');
        }
      }
    }
    for (const selector of ['.workspace-shell','.choice','.panel','.scenario-card','.run-monitor','#live-id','#live-plan','#run-live']) {
      assert.ok(await page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 10),selector+' must use the global rounded system');
    }
    assert.deepEqual(errors,[]);
    await page.goto(pathToFileURL(path.join(__dirname,'server.html')).href);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className),'skip-link');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.id === 'server-workspace');
    assert.equal(await page.evaluate(() => document.activeElement.id),'server-workspace');
    assert.equal(await page.getByRole('heading',{level:1}).count(),1);
    assert.equal(await page.locator('.app-nav [aria-current="page"]').innerText(),'⌘\nServer recovery lab\n›');
    for (const width of [320,390,768,1440]) {
      await resize(width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),'server overflow at '+width);
    }
    let scan = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    assert.deepEqual(scan.violations.map(v => ({id:v.id,targets:v.nodes.map(n=>n.target)})),[],'server initial accessibility');
    await page.selectOption('#server-backup','current');
    await page.locator('#server-check').click();
    await page.locator('#server-evidence').waitFor({state:'visible'});
    for (const width of [320,390,768,1440]) {
      await resize(width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),'server trace overflow at '+width);
    }
    scan = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    assert.deepEqual(scan.violations.map(v => ({id:v.id,targets:v.nodes.map(n=>n.target)})),[],'server trace accessibility');
    assert.deepEqual(errors,[]);
    console.log('Passed sidebar/native/hash/open-live sync, three native setup groups, real idle/complete/error monitor, focus, same-mode result/download preservation, invalidation, four visible mobile modes, 20 unique mode/page-width combinations, global rounded controls, server skip link and two server axe scans.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode=1; });

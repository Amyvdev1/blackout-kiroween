/* Optional development check; no dependencies are loaded by the published site. */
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
    await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.fonts.check('500 16px "Space Grotesk"')));
    assert.ok(await page.evaluate(() => document.fonts.check('400 16px "IBM Plex Mono"')));
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'workspace');
    assert.equal(await page.locator('#verification-state').innerText(), 'Not verified');
    assert.equal(await page.locator('#provenance-label').innerText(), 'Recorded replay');
    assert.equal(await page.locator('#provenance-boundary').innerText(), 'Not a live recovery');
    const states = ['rejected','incomplete','acceptable'];
    for (const [index,state] of states.entries()) {
      await page.getByRole('radio').nth(index).check();
      assert.equal(await page.locator('#verification-state').innerText(), 'Not verified');
      await page.locator('[data-action="reopen"]').click();
      assert.equal(await page.locator('#verification-state').getAttribute('data-verdict'),state);
      assert.equal(await page.locator('#feedback').getAttribute('data-verdict'),state);
      assert.match(await page.locator('#verification-state').innerText(), /recorded/);
    }
    await page.selectOption('#mode','predict');
    assert.equal(await page.locator('#verification-state').innerText(),'Not verified');
    assert.ok(await page.locator('#observed').isHidden());
    assert.ok(await page.locator('#restart-proof').isHidden());
    assert.equal(await page.locator('#queue-caption').innerText(),'Later snapshot Â· worker on');
    let scanCount = 0;
    let layoutCount = 0;
    for (const mode of ['inspect','predict','compare','live']) {
      await page.selectOption('#mode',mode);
      if (mode === 'live') {
        assert.equal(await page.locator('#provenance-label').innerText(),'Fresh browser execution');
        assert.match(await page.locator('#provenance-boundary').innerText(),/Not production infrastructure/);
        assert.ok(await page.locator('#live-result').isHidden());
      } else {
        assert.equal(await page.locator('#provenance-label').innerText(),'Recorded replay');
      }
      for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:1000});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),mode+' overflow at '+width);
        layoutCount++;
      }
      const results = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      assert.deepEqual(results.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],mode+' accessibility violations');
      scanCount++;
    }
    await page.fill('#live-id','DESIGN-41');
    await page.fill('#live-amount','17.83');
    await page.selectOption('#live-plan','later');
    await page.locator('#run-live').click();
    await page.locator('#live-result').waitFor({state:'visible'});
    assert.equal(await page.locator('#live-result').getAttribute('data-verdict'),'accepted');
    assert.match(await page.locator('#live-proof').innerText(), /0 â†’ 1 â†’ 1 â†’ 1/);
    const acceptedScan = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    assert.deepEqual(acceptedScan.violations.map(v=>v.id),[],'fresh accepted accessibility violations');
    scanCount++;
    await page.locator('#run-all-live').click();
    // FV-4: the comparison is revealed only after a first decision.
    await page.locator('#plan-decision').waitFor({state:'visible'});
    await page.check('#plan-decision input[value="later"]');
    await page.click('#reveal-outcomes');
    await page.locator('#live-all-result').waitFor({state:'visible'});
    assert.deepEqual(await page.locator('#live-all-rows td:last-child').evaluateAll(cells=>cells.map(c=>c.dataset.verdict)),['rejected','incomplete','accepted']);
    await page.setViewportSize({width:320,height:700});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),'expanded fresh comparison overflow');
    assert.equal(await page.locator('.hero-copy').evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.deepEqual(errors,[]);
    console.log('Passed mode-aware provenance, three recorded verdict labels, hidden blind answers, skip link, reduced motion, self-hosted fonts, '+layoutCount+' responsive mode/width combinations, '+scanCount+' axe scans, fresh accepted retry and three-plan colors.');
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});

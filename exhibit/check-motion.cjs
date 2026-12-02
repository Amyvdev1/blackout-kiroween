/* Optional motion and image check; requires Playwright only in development. */
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
(async()=>{
  const browser=await chromium.launch({headless:true, executablePath:process.env.BLACKOUT_TEST_CHROME || undefined});
  try {
    const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'no-preference'});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
    assert.equal(await page.locator('#hero-title').getAttribute('aria-label'),'Ghost transactions. Which payment comes back?');
    assert.ok(await page.locator('.kinetic-letter').count()>20);
    assert.equal(await page.locator('.kinetic-letter').first().evaluate(el=>getComputedStyle(el).animationName),'letter-enter');
    const word=page.locator('.kinetic-word').first();
    await word.hover();
    assert.ok(await word.evaluate(el=>el.classList.contains('is-waving')));
    const art=page.locator('.hero-art');
    const box=await art.boundingBox();
    await page.mouse.move(box.x+box.width*.8,box.y+box.height*.4);
    await page.waitForFunction(()=>document.querySelector('.hero-art').style.getPropertyValue('--art-x')!=='');
    assert.ok(await art.evaluate(el=>Math.abs(parseFloat(el.style.getPropertyValue('--art-x')))<=5));
    await page.locator('.story').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>[...document.querySelectorAll('.story-card')].every(card=>card.classList.contains('is-revealed')));
    const images=page.locator('img[src*="assets/art/"]');
    assert.equal(await page.locator('.hero-art img, .story-art img').count(),4);
    assert.equal(await images.count(),13);
    assert.equal(await page.locator('.story-art img[loading="lazy"]').count(),3);
    assert.equal(await page.locator('.tools-directory img[loading="lazy"]').count(),6);
    await page.locator('.tools-directory').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>[...document.querySelectorAll('img[src*="assets/art/"]')].every(image=>image.complete&&image.naturalWidth>0));
    assert.equal(await page.locator('img[loading="lazy"]').count(),9);
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:1000});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'animated layout overflow at '+width);
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('.kinetic-letter').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.equal(await art.locator('img').evaluate(el=>getComputedStyle(el).transform),'none');
    assert.deepEqual(errors,[]);
    console.log('Passed 13 loaded local images, the four hero/story images and nine lazy images, accessible kinetic headline, letter entrance and hover wave, bounded pointer parallax, three scroll reveals, four animated viewport widths and reduced-motion shutdown.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

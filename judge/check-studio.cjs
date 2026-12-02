const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
async function test(){
 const browser=await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
  const base='http://127.0.0.1:8792/exhibit/';
  const lab=base+'index.html#live';
  await page.goto(lab);await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(1400);
  await page.screenshot({path:path.join(__dirname,'results/studio-desktop.jpg')});
  await page.locator('#guided-run').click();
    await page.locator('#plan-decision input[value="later"]').check();
    await page.locator("#reveal-outcomes").click();
    await page.locator('#live-all-result').waitFor();
  assert.equal(await page.locator('#live-all-rows tr').count(),3);
  await page.locator('#review-recovery').click();await page.locator('#report').waitFor();
  assert.deepEqual(await page.locator('.verdict').allTextContents(),['Number differs in passage','Wording found','Wording found']);
  await page.goto(lab);await page.locator('#live-already').check();await page.locator('#run-live').click();
  await page.locator('#review-recovery').click();await page.locator('#report').waitFor();
  assert.deepEqual(await page.locator('.verdict').allTextContents(),['Number differs in passage']);
  await page.goto(lab);await page.locator('#run-live').click();await page.locator('#live-result').waitFor();
  await page.locator('#live-amount').fill('3.25');assert.ok(await page.locator('#review-recovery').isHidden());
  await page.goto(base+'answers.html#recovery?case=BAD&prior=0&plan=invalid&cents=90');
  await page.getByText('This recovery link is incomplete.',{exact:false}).waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const width of [320,390,768]){
   await page.setViewportSize({width,height:844});await page.goto('about:blank');await page.goto(lab);
   await page.waitForTimeout(300);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
   assert.equal(await page.locator('.receiver-image').evaluate(el=>getComputedStyle(el).animationName),'none');
   if(width===390)await page.screenshot({path:path.join(__dirname,'results/studio-mobile.jpg')});
  }
  assert.deepEqual(errors,[]);console.log('Studio passed. Three plans, one plan, preexisting receipt, invalid link, stale results, desktop and mobile, reduced motion.');
 } finally {await browser.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});

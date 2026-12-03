const assert=require("node:assert/strict");
const path=require("node:path");
const {chromium}=require("playwright");
async function main(){
  const browser=await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME});
  try{
    const page=await browser.newPage();
    const root=process.argv[2]||"http://127.0.0.1:8792/exhibit/";
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    page.on("response",r=>{if(r.url().startsWith(root)&&r.status()>=400)errors.push(r.status()+" "+r.url());});
    for(const width of [375,768,1440,1920]){
      await page.setViewportSize({width,height:width===375?812:900});
      for(const route of ["index.html","verify.html","answers.html","cases.html"]){
        await page.goto(root+route);await page.evaluate(()=>document.fonts.ready);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+" "+route);
        assert.equal(await page.locator(".brand-mark,.brand .mark").first().evaluate(el=>getComputedStyle(el).borderLeftColor),"rgb(229, 255, 90)");
        if(width===1440||width===375){
          await page.waitForTimeout(1050);
          await page.screenshot({path:path.join(__dirname,"results","edition-"+width+"-"+route+".jpg")});
        }
      }
    }
    await page.goto(root+"verify.html");await page.locator(".edition-rail").scrollIntoViewIfNeeded();
    for(const img of await page.locator(".edition-rail img").all())await img.evaluate(el=>el.decode());
    await page.locator('.edition-rail a[href="index.html"]').click();assert.equal(new URL(page.url()).pathname.endsWith("/index.html"),true);
    await page.locator(".studio-nav a[href*=live]").click();
    await page.locator("#guided-run").click();
    await page.locator('#plan-decision input[value="later"]').check();
    await page.locator("#reveal-outcomes").click();
    await page.locator("#live-all-result").waitFor();await page.locator("#review-recovery").click();await page.locator("#report").waitFor();
    assert.deepEqual(await page.locator(".verdict").allTextContents(),["Number differs in passage","Wording found","Wording found"]);
    await page.emulateMedia({reducedMotion:"reduce"});await page.goto(root+"answers.html");assert.equal(await page.locator(".optics-study img").evaluate(el=>getComputedStyle(el).animationName),"none");
    assert.deepEqual(errors,[]);console.log("Four widths, four pages, logo, art plates, reduced motion, recorded-to-live navigation and SQLite-to-evidence review passed.");
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

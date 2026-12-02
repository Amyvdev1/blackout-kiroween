const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const fs=require("node:fs/promises");
const path=require("node:path");
async function main(){
  const browser=await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:840}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    const root="http://127.0.0.1:8792/exhibit/",book=root+"cases.html";
    await page.goto(root+"verify.html");await page.getByRole("link",{name:"Explore real-world cases"}).click();
    assert.equal(page.url(),book);assert.equal(await page.locator("article.case-study").count(),10);
    await page.screenshot({path:path.join(__dirname,"results/real-cases-desktop.png")});
    const routes=await page.locator(".case-study .actions a").evaluateAll(links=>links.map(a=>a.href));
    for(const url of new Set(routes)){
      await page.goto(url);
      const u=new URL(url),q=u.searchParams;
      if(q.has("backup"))assert.equal(await page.locator("#server-backup").inputValue(),q.get("backup"));
      if(q.has("scenario"))assert.equal(await page.locator("#incident-scenario").inputValue(),q.get("scenario"));
      if(u.pathname.endsWith("/index.html"))assert.equal(await page.locator("#mode").inputValue(),u.hash.slice(1)||"inspect");
      if(q.has("example"))assert.ok(await page.locator("#report").isVisible());
    }
    async function openCase(id){await page.goto(book+"#"+id);await page.locator("#"+id+" a.primary").click();}
    await openCase("postage");
    assert.deepEqual(await page.locator(".verdict").allTextContents(),["Sources disagree","Calculation disagrees"]);
    assert.match(await page.locator(".claim").nth(1).innerText(),/1560/);
    const saved=page.waitForEvent("download");await page.locator("#export").click();
    const report=JSON.parse(await fs.readFile(await (await saved).path(),"utf8"));
    assert.match(report.context,/July 14, 2025/);assert.equal(report.sources.length,2);
    for(const id of ["restore","payee","retry"]){
      await openCase(id);await page.locator("#server-check").click();
      await page.locator("#server-evidence").waitFor();
      assert.equal(await page.locator("#server-accept").isEnabled(),id==="retry");
    }
    for(const id of ["accept","timeout","inspect","retry"])await page.locator("#server-"+id).click();
    await page.getByText(/retry created 0 additional receipts/i).waitFor();
    await openCase("ship");await page.locator("#incident-start").click();
    for(const id of ["lookup","inspect-payment","inspect-shipping","dispatch","retry"])await page.locator("#incident-"+id).click();
    assert.match(await page.locator("#incident-timeline").innerText(),/accepted 1 unit/i);
    assert.match(await page.locator("#incident-timeline").innerText(),/zero units/i);
    const replay=await page.locator("#incident-replay-link").getAttribute("href");
    await page.goto(replay);await page.waitForFunction(()=>document.querySelector("#incident-timeline").children.length===5);
    await page.goto(root+"index.html#live");await page.locator("#run-all-live").click();
    await page.locator('#plan-decision input[value="later"]').check();
    await page.locator("#reveal-outcomes").click();
    
    await page.locator("#download-handoff").waitFor();
    await page.goto(book);await page.setViewportSize({width:320,height:700});await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"mobile overflow");
    for(const a of await page.locator(".case-index a").all()) {
      const fragment=await a.getAttribute("href");assert.equal(await page.locator(fragment).count(),1);
    }
    assert.deepEqual(errors,[]);console.log("10 sourced cases; "+routes.length+" exercise links; postage, restore gates, retry, partial dispatch, replay, payment handoff and mobile navigation passed.");
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

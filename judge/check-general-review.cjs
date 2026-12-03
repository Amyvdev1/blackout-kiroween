const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
async function verify(){
  const browser=await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME});
  const base=path.resolve(__dirname,"../exhibit");
  try{
    const page=await browser.newPage({viewport:{width:1280,height:820}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(base,"verify.html")).href);
    await page.locator(".studio-nav").getByRole("link",{name:"Evidence desk"}).click();
    await page.waitForURL("**/answers.html");
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(__dirname,"results/general-review-desktop.png")});
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow "+width);
    }
    await page.getByRole("button",{name:/Does free admission guarantee entry/}).click();
    assert.deepEqual(await page.locator(".verdict").allTextContents(),["Supported by source","Contradicted by source","Evidence needed"]);
    await page.locator("#sources>summary").click();
    await page.getByRole("button",{name:"Remove passage"}).click();
    assert.equal(await page.locator("#report").isVisible(),false);
    await page.getByRole("button",{name:"Review claims"}).click();
    assert.deepEqual(await page.locator(".verdict").allTextContents(),Array(3).fill("Evidence needed"));
    await page.getByRole("button",{name:/Which moon is larger/}).click();
    assert.deepEqual(await page.locator(".verdict").allTextContents(),["Supported by source","Contradicted by source"]);
    await page.getByRole("button",{name:"Reset"}).click();
    await page.locator("#answer-input").fill("The warranty lasts 24 months.\n5% of 80 = 4");
    await page.locator("#sources>summary").click();
    await page.locator("#passage").fill("The warranty lasts 12 months.");
    await page.locator("#source-link").fill("Example warranty <script>");
    await page.getByRole("button",{name:"Review claims"}).click();
    assert.deepEqual(await page.locator(".verdict").allTextContents(),["Number differs in passage","Calculation checks out"]);
    const card=page.locator(".claim").first();await card.locator("summary").click();
    await card.getByLabel("Your decision").selectOption("Contradicted");
    await card.getByLabel("Why, or what evidence is missing?").fill("Example warranty states 12 months.");
    await card.getByRole("button",{name:"Save finding"}).click();
    const ready=page.waitForEvent("download");await page.locator("#export").click();
    const downloaded=await ready;const json=JSON.parse(await fs.readFile(await downloaded.path(),"utf8"));
    assert.equal(json.claims[0].review.decision,"Contradicted");assert.equal(json.sources[0].name,"Example warranty <script>");
    await page.locator("#answer-input").fill("A different answer.");assert.equal(await page.locator("#report").isVisible(),false);
    await page.getByRole("button",{name:"Reset"}).click();await page.locator("#sources>summary").click();
    await page.getByText("Find a public reference",{exact:true}).click();
    const endpoint = "https://en.wikipedia.org/w/api.php?**";
    const live = process.argv.includes("--live-wikipedia");
    if (!live) {
      await page.route(endpoint, route => {
        const query = new URL(route.request().url()).searchParams;
        assert.equal(query.get("gsrsearch"), "moons of Mars");
        return route.fulfill({json:{query:{pages:[{title:"Test reference", index:1,
          extract:"Fixture excerpt for the reference attachment test.", revisions:[{revid:12345}]}]}}});
      });
    }
    await page.locator("#topic").fill("moons of Mars");await page.locator("#lookup").click();
    await page.locator("#references summary").first().waitFor({timeout:20000});
    await page.locator("#references summary").first().click();
    await page.getByRole("button",{name:"Attach this reference"}).first().click();
    const attached = await page.locator("#attached a").first().getAttribute("href");
    assert.match(attached,/oldid=\d+/);
    if (!live) assert.equal(attached, "https://en.wikipedia.org/w/index.php?oldid=12345");
    await page.route(endpoint,route=>route.abort());await page.locator("#lookup").click();
    await page.getByText("Search unavailable.",{exact:false}).waitFor();
    assert.equal(await page.locator("#source-count").innerText(),"(1)");
    assert.deepEqual(errors,[]);console.log("Browser review passed including reference attachment (" + (live ? "live Wikipedia" : "fixture revision") + "), offline failure and preservation of the attached source.");
  }finally{await browser.close();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});

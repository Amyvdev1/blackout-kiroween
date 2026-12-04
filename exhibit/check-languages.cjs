'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const root = path.resolve(__dirname,'..');
const pages = ['index.html','exhibit/verify.html','exhibit/answers.html','exhibit/cases.html','exhibit/index.html',
  'exhibit/server.html','exhibit/incident.html','exhibit/backlog.html','judge/navigator-trial.html','judge/trace-replay/index.html'];

async function switchTo(page, code) {
  await page.selectOption('#blackout-language', code);
  await page.waitForFunction(value=>document.documentElement.lang===value,code);
}
async function exercise(browser, base, width) {
  const context=await browser.newContext({viewport:{width,height:900}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    for (const file of pages) {
      await page.goto(base+file);
      await switchTo(page,'en');
      const heading=page.locator('h1').first();
      const english=await heading.innerText();
      const choices=page.locator('#blackout-language option');
      assert.deepEqual(await choices.allTextContents(),['English','Español','Português']);
      assert.deepEqual(await choices.evaluateAll(opts=>opts.map(o=>o.lang)),['en','es','pt']);
      for(const code of ['es','pt']){
        await switchTo(page,code);
        const translated=await heading.innerText();
        assert.notEqual(translated,english,file+' untranslated '+code+' heading');
        assert.ok(!translated.includes('▁'),file+' invalid token spacing');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file+' overflow at '+width+' in '+code);
        assert.equal(await page.locator('label[for="blackout-language"] span').innerText(),'Idioma');
      }
      await switchTo(page,'en');
      assert.equal(await heading.innerText(),english,file+' failed English round trip');
    }
    await page.goto(base+'exhibit/verify.html?lang=es');
    await page.locator('#answer summary').click();
    await page.selectOption('#county','Wake');
    await page.selectOption('#receipt','match');
    await page.click('#check');
    await page.click('#answer-skip');
    for (const [code, date, deadline] of [
      ['es','Al 10 de marzo de 2025','no permite confirmar el plazo de esta familia'],
      ['pt','Em 10 de março de 2025','não permite confirmar o prazo dessa família']
    ]) {
      await switchTo(page,code);
      const correction=page.locator('#correction');
      await correction.getByText(date,{exact:false}).first().waitFor();
      const result=await correction.innerText();
      assert.ok(result.includes('condado de Wake') && result.includes(deadline),result);
      assert.ok((await page.locator('#county-guidance').innerText()).includes('condado de Wake'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.goto(base+'judge/navigator-trial.html?mode=agent-test');
    await switchTo(page,'es');
    await page.click('#begin');
    assert.equal(await page.locator('#verdict').count(),0);
    const answer='Probé la solicitud. Minha observação pessoal.';
    await page.fill('#answer',answer);
    await page.selectOption('#award','No');
    await page.check('[value="receiver-intake"]');
    await switchTo(page,'pt');
    assert.equal(await page.inputValue('#answer'),answer);
    assert.equal(await page.inputValue('#award'),'No');
    await page.check('#consent');
    await page.click('#response button[type="submit"]');
    await page.waitForSelector('#verdict');
    assert.deepEqual(await page.locator('#verdict article h3').allTextContents(),
      ['Cobertura não confirmada','Solicitação recebida nesta simulação','Aprovação não confirmada']);
    const receipt=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('blackout.navigator.v1.')))));
    assert.equal(receipt.answer,answer);assert.equal(receipt.award,'No');assert.equal(receipt.caseInputs.county,'Wake');
    const track=page.locator('#film track[srclang=pt]');
    assert.equal(await track.evaluate(t=>t.track.mode),'showing');
    await switchTo(page,'es');
    assert.equal(await page.locator('#film track[srclang=es]').evaluate(t=>t.track.mode),'showing');
    assert.match(await page.locator('#verdict').innerText(),/no incluye al condado de Wake/);
    await page.goto(base+'exhibit/cases.html');
    await page.waitForFunction(()=>document.documentElement.lang==='es');
    await page.goto(base+'exhibit/answers.html?example=mars');
    await page.waitForFunction(()=>document.querySelector('#answer-input').value.includes('Marte tiene dos lunas.'));
    assert.match(await page.locator('#claims blockquote').first().innerText(),/Mars/);
    await switchTo(page,'pt');
    assert.match(await page.inputValue('#answer-input'),/Marte tem duas luas/);
    await page.fill('#answer-input',answer);
    await switchTo(page,'en');
    assert.equal(await page.inputValue('#answer-input'),answer);
    await page.goto(base+'?lang=pt');
    await page.waitForFunction(()=>document.documentElement.lang==='pt');
    assert.equal(await page.locator('#judge-start').count(),1);
    await page.click('#watch');
    const film=page.locator('#film[open] video');
    assert.match(await film.getAttribute('src'), /BLACKOUT-final\.mp4$/);
    assert.equal(await film.locator('track[kind=captions][srclang=en]').count(),1);
    await film.locator('track[srclang=pt]').waitFor({state:'attached'});
    assert.equal(await film.evaluate(v=>Array.from(v.textTracks).find(t=>t.language==='pt')?.mode),'showing');
    await page.click('#close-film');
    await page.goto(base+'?lang=es#predict');
    await page.waitForURL('**/exhibit/index.html?lang=es#predict');
    await page.waitForFunction(()=>document.documentElement.lang==='es');
    assert.deepEqual(errors,[]);
    console.log('PASS '+width+'px: all ten pages, both translations, English restoration, blind answers, evidence, captions and navigation.');
  }finally{await context.close();}
}
(async()=>{
  const server=spawn('python',['-u','-m','http.server','0','--bind','127.0.0.1'],{cwd:root,stdio:['ignore','pipe','ignore']});
  try{
    const base=await new Promise((resolve,reject)=>{
      let text='';server.stdout.on('data',d=>{text+=d; const m=text.match(/port (\d+)/);if(m)resolve('http://127.0.0.1:'+m[1]+'/');});
      server.once('error',reject);server.once('exit',c=>reject(Error('Test HTTP server exited '+c)));
    });
    const browser=await chromium.launch({executablePath:process.env.BLACKOUT_TEST_CHROME||undefined});
    try{for(const width of [390,1280])await exercise(browser,base,width);}finally{await browser.close();}
  }finally{server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1});

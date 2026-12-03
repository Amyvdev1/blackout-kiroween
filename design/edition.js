(() => {
  const key=document.body.dataset.edition, q=selector=>document.querySelector(selector);
  const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el};
  const button=(label,handler)=>{const el=make('button','',label);el.type='button';el.addEventListener('click',handler);return el};
  if(key==='trial'){
    const main=q('main'),header=q('main>header'),title=q('h1'),start=q('#begin');
    const mast=make('div','file-mast');mast.append(q('.brand'),make('span','','Historical exercise / Fictional household'));main.prepend(mast);
    const intro=make('div','file-intro'),note=q('#mode + p');
    const copy=make('div','file-copy');copy.append(make('p','file-label','Hurricane Helene · North Carolina'),title,note,start);
    const jacket=make('div','file-jacket');jacket.setAttribute('aria-hidden','true');
    const folder=make('div','file-folder'),tab=make('span','file-tab','NC / 2025');
    folder.append(tab,make('span','folder-line','Household case file'),make('strong','','Wake County'),make('span','folder-date','10 March 2025'));
    jacket.append(folder);intro.append(copy,jacket);
    const meta=make('div','file-meta');meta.append(q('#mode'),q('#status'));header.append(intro,meta);
    const records=q('#records'),reader=make('div','file-reader'),nav=make('nav','file-index');
    nav.setAttribute('aria-label','Case records');records.before(reader);reader.append(nav,records);
    start.addEventListener('click',()=>{
      document.body.classList.add('file-open');
      const articles=[...records.querySelectorAll('article')];
      const buttons=[];
      function select(i){articles.forEach((a,j)=>{a.hidden=i!==-1&&i!==j});buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===(i===-1?articles.length:i))))}
      for(const [i,article] of articles.entries()){
        const title=article.querySelector('h3');
        const b=button(window.BlackoutLanguage?.canonicalText(title) ?? title.textContent,()=>select(i));buttons.push(b);nav.append(b);
      }
      const all=button('Read together',()=>select(-1));buttons.push(all);nav.append(all);select(0);
      q('#case-heading').scrollIntoView({block:'start',behavior:'instant'});
    },{once:true});
    q('#response').prepend(make('h2','file-response-title','Your finding'));
  }
  if(key==='verify'){
    const opening=q('.opening'),head=q('#case-heading'),brief=q('.case-opening'),frame=make('div','verify-heading');
    const intro=make('div','verify-intro');intro.append(make('p','file-label','Application verifier / Historical exercise'),head);
    const more=make('div','verify-brief'),notes=make('div','verify-notes');
    notes.id='case-briefing';notes.append(brief);
    for(const text of opening.querySelectorAll('.drill-purpose,.blackout-position'))notes.append(text);
    const toggle=button('Case briefing',()=>setBriefing(notes.hidden));
    toggle.setAttribute('aria-controls',notes.id);
    function setBriefing(open){notes.hidden=!open;toggle.setAttribute('aria-expanded',String(open))}
    setBriefing(matchMedia('(max-width:760px)').matches);more.append(notes,toggle);
    frame.append(intro,more,opening.querySelector('a.source'),q('#watch'));opening.replaceChildren(frame);
    const line=q('.case-line');q('.paper').prepend(line);
    q('#findings .correction').before(q('#findings .cards'));
  }
  if(['server','incident','backlog'].includes(key)){
    const stage=q('.cin-stage');
    stage.classList.add('operations-cover');
    if(key==='server'||key==='incident'){
      const brief=q('.cin-stage .case-opening');
      if(brief){const d=make('details','ops-brief');d.open=matchMedia('(max-width:760px)').matches;d.append(make('summary','','Case briefing'));brief.before(d);d.append(brief)}
    }
    if(key==='incident'){
      const first=q('#incident-form').closest('.workspace-shell');
      first.classList.add('dispatch-desk');
      first.querySelector('h2').textContent='Active case';
      const picker=q('#incident-form');
      stage.querySelector('.cin-actions').replaceChildren(picker);
      const timeline=q('#incident-timeline').closest('.panel');timeline.classList.add('dispatch-log');
    }
    if(key==='server'){
      const control=q('#server-backup'),chooser=make('fieldset','backup-picker');
      chooser.append(make('legend','','Choose a backup'));
      for(const option of control.options){
        const choose=button(option.textContent,()=>{
          control.value=option.value;
          control.dispatchEvent(new Event('change',{bubbles:true}));
          q('#server-workspace').scrollIntoView({block:'start'});control.focus({preventScroll:true});
        });
        choose.dataset.backup=option.value;chooser.append(choose);
      }
      stage.querySelector('.cin-actions').replaceChildren(chooser);
    }
    if(key==='backlog'){
      const inputs=q('#inputs').closest('section'),policy=q('#policy').closest('section'),desk=make('div','shift-desk');inputs.before(desk);desk.append(inputs,policy);
      const decisions=make('section','shift-decisions'),heading=make('h2','','Order decisions');
      // Keep status messaging in the original control surface; move the native, invalidatable output nodes together.
      decisions.append(heading,q('#results'),q('#download'));desk.after(decisions);
      const results=q('#results'),sync=()=>{decisions.hidden=!results.childElementCount};
      new MutationObserver(sync).observe(results,{childList:true});sync();
      const sample=q('#sample');stage.querySelector('.cin-actions').prepend(sample);
      sample.addEventListener('click',()=>{
        const done=new MutationObserver(()=>{
          if(sample.disabled)return;done.disconnect();
          const target=results.childElementCount?heading:q('#status');
          target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'center'});
        });
        done.observe(sample,{attributes:true,attributeFilter:['disabled']});
      });
    }
  }
})();

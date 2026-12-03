(() => {
  const data = JSON.parse(document.getElementById('cinema-config').textContent);
  const {key,variant} = data;
  const body = document.body;
  body.classList.add('cinematic','cut-'+variant,'page-'+key);
  const first = document.querySelector('h1');
  if (!first) return;
  const nativeTarget = document.querySelector(data.target);
  const create=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el};
  const main=document.querySelector('main') || body;
  const stage=create('section','cin-stage');
  const photo=create('div','cin-photo');photo.setAttribute('aria-hidden','true');
  photo.style.backgroundImage='url("'+new URL(data.asset,location.href)+'")';
  const frame=create('div','cin-frame'); frame.setAttribute('aria-hidden','true');
  const copy=create('div','cin-copy'),caption=create('p','cin-scope',data.scope);
  const headline=create('div','cin-headline');
  const descriptions={
    home:'A family sent an application. The screen timed out. What can you tell them?',
    verify:'A public notice can settle a deadline. What would settle the fate of one application?',
    answers:'Read the answer one claim at a time. Attach the passages that could support it.',
    cases:'Open a documented incident. Read the source, then take the decision yourself.',
    payment:'Two transfers were queued. One was canceled. Find out what happens when the queue comes back.',
    server:'The payment service is back. Inspect the backup before you authorize a restart.',
    incident:'One parcel arrived. Inspect the warehouse record before the next dispatch.',
    backlog:'Rehearse the next shift using the order book and shipment receipts.',
    trial:'Read the fictional household’s case independently. Timing starts when you open its records.',
    notices:'Read only the notices in your assigned packet. Record your own answers.',
    reference:'Read only the material in your assigned packet. Record your own answers.',
    trace:'Remove a tagged assertion. Run the trace. Inspect the line that changed the result.'
  };
  const nativeHeading=first;
  // Keep the real heading and its ID: the application can still update it when the selected case changes.
  if(main===body)body.insertBefore(stage,first);
  else {
    const bar=main.firstElementChild;
    if(bar && bar.tagName==='HEADER'&&!bar.contains(first))bar.after(stage);
    else main.prepend(stage);
  }
  headline.append(nativeHeading);copy.append(caption,headline,create('p','cin-description',descriptions[key]));
  const anchors=create('div','cin-actions');
  let nativeButton=document.querySelector(({home:'#judge-start',verify:'.opening a.primary',payment:'#start-fresh',server:'.challenge-start',incident:'.challenge-start',answers:'.answer-jump',trial:'#begin'})[key]||'nonexistent');
  if(nativeButton){anchors.append(nativeButton);if(key==='home'&&document.querySelector('#watch'))anchors.append(document.querySelector('#watch'));if(key==='home'&&document.querySelector('#screen-tour'))anchors.append(document.querySelector('#screen-tour'));}
  else if(nativeTarget){const a=create('button','cin-go',data.action+' ↓');a.type='button';a.onclick=()=>nativeTarget.scrollIntoView({block:'start'});anchors.append(a)}
  const brief=document.querySelector('.case-opening');
  if(brief)copy.append(brief);
  copy.append(anchors);stage.append(photo,frame,copy);
  if(key==='trial'){
    document.getElementById('begin')?.addEventListener('click',()=>document.getElementById('trial')?.scrollIntoView({block:'start'}));
  }
  const chapters={
    home:[['#answer','AI answer'],['#findings','Findings'],['#tools','Tools']],
    verify:[['#answer','AI answer'],['#findings','Findings'],['.replay-check','Replay']],
    answers:[['.case-menu','Worked examples'],['#review-form','Source desk'],['#report','Claim review']],
    cases:[['#visit','Public records'],['#orders','Financial systems'],['#restore','Recovery'],['#ship','Fulfillment']],
    payment:[['.app-nav','Recovery modes'],['.evidence-panel','Receipts'],['#tools','All tools']],
    server:[['#server-workspace','Restore settings'],['#verify-title','Trace'],['.history','Run history']],
    incident:[['#incident-form','Case'],['#services-title','Services'],['#timeline-title','Timeline']],
    backlog:[['#inputs','Shift records'],['#policy','Restart rule'],['#results','Decisions']],
    trace:[['#pane','Replay'],['details','Source'],['#reproduce-title','Reproduce']],
    trial:[['#trial','Case records'],['#response','Your response']],
    notices:[['form','Assigned cases']],reference:[['form','Assigned cases']]
  };
  const ribbon=create('nav','cin-ribbon');ribbon.setAttribute('aria-label','Screen sections');
  ribbon.append(create('strong','',data.name));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const motion=(el,kind='receipt')=>{
    if(reduced.matches||!el||el.closest('[hidden]'))return;
    const frames=kind==='slide'?[{transform:'translateX(-18px)',opacity:.67},{transform:'none',opacity:1}]:
      [{transform:'translateY(9px)',boxShadow:'inset 3px 0 #b6ff66'},{transform:'none',boxShadow:'inset 0 0 transparent'}];
    el.animate(frames,{duration:480,easing:'cubic-bezier(.15,.7,.2,1)'});
  };
  const markers=[];
  for(const [sel,label] of chapters[key]){
    const target=document.querySelector(sel);if(!target)continue;
    const b=create('button','',label);b.type='button';
    const sync=()=>{b.disabled=Boolean(target.closest('[hidden]'));};
    sync();let p=target;while(p&&p!==body){new MutationObserver(sync).observe(p,{attributes:true,attributeFilter:['hidden']});p=p.parentElement}
    b.onclick=()=>{target.scrollIntoView({block:'start'});motion(target,'slide')};ribbon.append(b);markers.push([target,b]);
  }
  stage.after(ribbon);
  // Keep navigation, source links and all original inputs; remove duplicate decorative art only.
  document.querySelectorAll('.hero-aside,.opening .hero-art,.optics-study').forEach(el=>el.classList.add('cin-superseded-art'));
  const resultSelectors='#findings,#report,#live-result,#live-all-result,#prediction-result,#compare-output,#results,#pane,#trial,.history,#incident-timeline';
  document.querySelectorAll(resultSelectors).forEach(el=>{
    let queued=false;
    new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;motion(el)})})
      .observe(el,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true});
  });
  const draw=()=>{
    const eligible=markers.filter(([target,b])=>!b.disabled&&target.getBoundingClientRect().top<innerHeight*.52);
    const selected=eligible.at(-1)?.[1];
    for(const [,b] of markers){if(b===selected)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current')}
    const bounds=stage.getBoundingClientRect();if(bounds.bottom<0||bounds.top>innerHeight||reduced.matches)return;
    photo.style.setProperty('--pan',Math.min(52,Math.max(-30,-bounds.top*.12))+'px');
  };
  if(matchMedia('(pointer:fine)').matches){
    stage.addEventListener('pointermove',e=>{if(!reduced.matches){const rect=stage.getBoundingClientRect();photo.style.setProperty('--aim',((e.clientX-rect.left)/rect.width-.5)*10+'px')}});
    stage.addEventListener('pointerleave',()=>photo.style.setProperty('--aim','0px'));
  }
  let scheduled=false;window.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;draw()})}},{passive:true});
  const orientation=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){orientation.unobserve(e.target);motion(e.target,'slide')}},{rootMargin:'0px 0px 38px'});
  document.querySelectorAll('.case-study,.tools-directory,.plan-explanation,.panel,.cards article,fieldset').forEach(x=>orientation.observe(x));
  if(!reduced.matches)photo.animate([{opacity:.75,transform:'scale(1.035)'},{opacity:1,transform:'scale(1)'}],{duration:900,easing:'ease-out'});
  body.dataset.cinemaReady='yes';
})();

(() => {
  const {key}=JSON.parse(document.getElementById('cinema-config').textContent);
  const q=s=>document.querySelector(s);
  const node=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el};
  if(key==='trace'){
    const pane=q('#pane'),source=q('#title'),out=q('#output'),command=q('#command'),raw=q('#full-output').closest('details');
    const graphic=node('div','connection');
    graphic.setAttribute('aria-hidden','true');
    for(const [role,name] of [['rule','R-program'],['test','Tagged assertion']]){
      const end=node('div','endpoint '+role),symbol=node('i','contact');
      end.append(symbol,node('span','endpoint-caption',name));graphic.append(end);
    }
    const title=node('h2','trace-title'),caption=node('p','trace-explain'),stamp=node('span','trace-meta');
    const top=node('div','trace-top');top.append(node('span','','Requirement coverage'),stamp);
    const copy=node('div','trace-copy');copy.append(title,caption);
    const board=node('div','trace-board');board.append(copy,graphic);
    const stdout=node('div','trace-raw');stdout.append(command,source,out);
    raw.querySelector('summary').after(stdout);
    pane.replaceChildren(top,board);
    const steps=q('nav[aria-label="Trace replay controls"]');
    steps.classList.add('trace-steps');pane.append(steps);
    const focusButton=node('button','trace-focus','Focus replay');
    focusButton.type='button';focusButton.setAttribute('aria-haspopup','dialog');
    top.append(focusButton);
    const projection=node('dialog','trace-projection');
    projection.setAttribute('aria-label','Requirement coverage replay');
    document.body.append(projection);
    const originalPosition=document.createComment('Recorded trace board');
    pane.before(originalPosition);
    focusButton.addEventListener('click',()=>{
      if(projection.open){projection.close();return}
      projection.append(pane);focusButton.textContent='Exit focus';
      projection.showModal();focusButton.focus({preventScroll:true});
    });
    projection.addEventListener('close',()=>{
      originalPosition.after(pane);focusButton.textContent='Focus replay';
      focusButton.focus({preventScroll:true});
    });
    const counts=()=>out.textContent.match(/all (\d+) requirement IDs in (\d+) spec/);
    let selected='source';
    const update=()=>{
      const result=counts();
      const failed=pane.dataset.state==='fail';
      const isRun=['restore','trace','current'].includes(selected);
      const state=isRun?(failed?'fail':'pass'):selected==='remove'?'removed':'rule';
      pane.dataset.traceView=state;
      const copy={
        rule:['One rule needs a test.','A household deadline needs evidence from the right aid program. The tagged assertion checks that distinction.','Archived requirement'],
        removed:['The link is broken.','The requirement is still in the spec. Its tagged assertion has been removed from the temporary copy.','Assertion removed'],
        fail:['The trace caught it.','R-program has no tagged assertion. The recorded checker exits with code 1.','Recorded failure'],
        pass:[selected==='current'?'Release coverage verified.':'The link holds.',result?'All '+result[1]+' requirement IDs have tagged assertions across '+result[2]+' specs in this recorded run.':'Read the saved output for the recorded result.',selected==='current'?'Release · exit 0':'Archive · exit 0']
      }[state];
      title.textContent=copy[0];caption.textContent=copy[1];stamp.textContent=copy[2];
      for(const b of steps.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.id===selected));
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        graphic.animate([{opacity:.55,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:320});
      }
    };
    for(const b of steps.querySelectorAll('button'))b.addEventListener('click',()=>{selected=b.id;update()});
    update();
    if(new URLSearchParams(location.search).get('scene')==='restored'){
      q('#restore').click();focusButton.click();
    }
  }
  if(key==='trial'){
    const original=q('#mode').parentElement, start=q('#begin'), intro=q('.cin-stage .cin-description');
    intro.textContent=original.querySelector('#mode + p').textContent;
    original.querySelector('#mode + p').remove();
    const meta=node('div','trial-meta');meta.append(q('#mode'),q('#status'));start.parentElement.after(meta);
    const branded=original.querySelector('.brand');if(branded)branded.remove();
    if(!original.children.length)original.remove();
    const quote=q('#trial > p');if(quote)quote.classList.add('trial-question');
    q('#response').classList.add('answer-sheet');
    const list=q('#records');list.before(node('h3','records-heading','Case records'));
    const heading=q('#trial > h2');heading?.insertAdjacentElement('beforebegin',node('p','trial-kicker','Historical case file · fictional household'));
    q('#begin').addEventListener('click',()=>{document.body.classList.add('case-open')});
  }
  if(key==='verify'||key==='home'){
    const findings=q('#findings'),cards=findings?.querySelector('.cards'),heading=q('#findings-title');
    const intro=heading?.closest('.section-heading,.section-head,.result-head,.report-head');
    const correction=findings?.querySelector('.correction');
    if(cards&&correction&&correction.parentElement===cards.parentElement
      && (key!=='home'||!matchMedia('(max-width:700px)').matches))correction.before(cards);
    if(intro)intro.classList.add('verdict-heading');
  }
  if(key==='cases'){
    const links=[...document.querySelectorAll('.case-index a')];
    function sync(){for(const a of links)if(a.hash===location.hash)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')}
    window.addEventListener('hashchange',sync);sync();
  }
  if(key==='server'){
    const evidence=q('#server-evidence');
    function flag(){for(const row of evidence.querySelectorAll('tbody tr'))row.classList.toggle('failed-check',/^fail(?:ed)?$/i.test(row.lastElementChild?.textContent.trim()||''))}
    new MutationObserver(flag).observe(evidence,{childList:true,subtree:true});flag();
  }
})();

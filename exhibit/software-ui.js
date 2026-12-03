/* Software shell: mirrors existing mode and result state; never executes or classifies a recovery. */
(() => {
  'use strict';
  const mode=document.getElementById('mode');
  const main=document.querySelector('.app-main');
  const nav=[...document.querySelectorAll('.nav-button[data-mode]')];
  const live=document.getElementById('live');
  const single=document.getElementById('live-result');
  const all=document.getElementById('live-all-result');
  const status=document.getElementById('live-status');
  const idle=document.getElementById('live-idle');
  const badge=document.getElementById('monitor-state');
  const locations={inspect:'Recorded plans',predict:'Blind prediction',compare:'Compare plans',live:'Fresh recovery'};
  const titles={inspect:'Would you reopen this system?',predict:'Predict the effect before revealing.',compare:'Compare recovery strategies.',live:'Fresh recovery workspace'};

  function syncMode() {
    main.dataset.activeMode=mode.value;
    document.getElementById('app-location').textContent=locations[mode.value];
    let heading=document.getElementById('workspace-title');
    const tag=mode.value==='live'?'H1':'H2';
    if (heading.tagName!==tag) {
      const replacement=document.createElement(tag);
      replacement.id=heading.id;
      heading.replaceWith(replacement);
      heading=replacement;
    }
    heading.textContent=titles[mode.value];
    nav.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===mode.value)));
  }
  nav.forEach(button=>button.addEventListener('click',()=>{
    if (mode.value===button.dataset.mode) return;
    mode.value=button.dataset.mode;
    mode.dispatchEvent(new Event('change',{bubbles:true}));
  }));
  mode.addEventListener('change',syncMode);

  function syncMonitor() {
    const running=document.getElementById('run-live').disabled || document.getElementById('run-all-live').disabled;
    const hasResult=!single.hidden || !all.hidden;
    const unverified=/^Not verified/i.test(window.BlackoutLanguage?.canonicalText(status) ?? status.textContent);
    const decision=document.getElementById('plan-decision');
    const deciding=Boolean(decision) && !decision.hidden;   // FV-4: runs finished, outcomes withheld until the first decision
    idle.hidden=hasResult || running || unverified || deciding;
    let text='Awaiting run';
    let state='idle';
    if (running) {text='Running SQLite';state='running';}
    else if (unverified) {text='Not verified';state='unverified';}
    else if (deciding) {text='Awaiting your decision';state='deciding';}
    else if (hasResult) {text=!all.hidden?'Comparison complete':'Run complete';state='complete';}
    badge.textContent=text;
    badge.dataset.state=state;
  }
  const monitor=new MutationObserver(syncMonitor);
  for (const element of [single,all,status]) monitor.observe(element,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true,characterData:true});
  const decisionForm=document.getElementById('plan-decision');
  if (decisionForm) monitor.observe(decisionForm,{attributes:true,attributeFilter:['hidden']});
  for (const button of [document.getElementById('run-live'),document.getElementById('run-all-live')]) monitor.observe(button,{attributes:true,attributeFilter:['disabled']});
  // The existing open-live control and hash initialization use the same panel state without emitting change.
  const modeObserver=new MutationObserver(()=>{syncMode();syncMonitor();});
  modeObserver.observe(live,{attributes:true,attributeFilter:['hidden']});
  syncMode();
  syncMonitor();
})();

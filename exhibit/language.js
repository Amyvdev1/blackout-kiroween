/* Local presentation layer. The simulation, original evidence and exported records keep their canonical values. */
(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src || location.href);
  const names = {en:'English', es:'Español', pt:'Português'};
  const labels = {en:'Language', es:'Idioma', pt:'Idioma'};
  const storageKey = 'blackout.language';
  const originals = new WeakMap();
  const attributes = ['aria-label','title','alt','placeholder'];
  const protectedContent = 'script,style,code,pre,kbd,textarea,noscript,blockquote,[translate=no],.kinetic-line';
  const normalize = s => s.trim().replace(/\s+/g, ' ');
  const has = (object, key) => Object.hasOwn(object, key);
  let language = 'en', request = 0, catalog = {}, patterns = [];
  const loads = new Map();
  const bar = document.createElement('nav');
  bar.className = 'blackout-language';
  bar.setAttribute('translate','no');
  const label = document.createElement('label');
  const caption = document.createElement('span');
  const select = document.createElement('select');
  select.id = 'blackout-language';
  label.htmlFor = select.id;
  for (const [code, nativeName] of Object.entries(names)) {
    const option = new Option(nativeName, code);
    option.lang = code;
    select.add(option);
  }
  label.append(caption, select);
  bar.append(label);
  const skip = document.body.querySelector(':scope > a[href^="#"]');
  if (skip) skip.after(bar); else document.body.prepend(bar);

  function translate(source) {
    const key = normalize(source);
    if (language === 'en' || !key) return source;
    let translated = has(catalog, key) ? catalog[key] : null;
    if (translated === null && key.length < 1800) {
      for (const {regex, parts} of patterns) {
        const values = regex.exec(key);
        if (!values) continue;
        let index=1;
        translated=parts.map(part=>{
          if (part !== null) return part;
          const value=values[index++];
          return has(catalog,value) ? catalog[value] : value;
        }).join('');
        break;
      }
    }
    if (translated === null) return source;
    return source.slice(0,source.length-source.trimStart().length) + translated + source.slice(source.trimEnd().length);
  }
  function original(node, field, current) {
    const cache = originals.get(node);
    const old = cache?.get(field);
    return old && old.rendered === current ? old.source : current;
  }
  function update(node, field, current, write) {
    const source = original(node,field,current);
    const rendered = translate(source);
    if (rendered === current) return;
    if (!originals.has(node)) originals.set(node,new Map());
    originals.get(node).set(field,{source,rendered});
    write(rendered);
  }
  function renderText(node) {
    if (!node.parentElement || node.parentElement.closest(protectedContent)) return;
    const parent = node.parentElement;
    // An option without an explicit value derives it from its label. Preserve the value used by the engine.
    if (parent.tagName === 'OPTION' && !parent.hasAttribute('value')) parent.value = parent.value;
    update(node,'text',node.data,value=>{node.data=value;});
  }
  function tracks(video) {
    const film=video.getAttribute('src')?.split('/').pop();
    if (film !== 'BLACKOUT-recovery-drill.mp4' && film !== 'BLACKOUT-final.mp4') return;
    if (language !== 'en' && !video.querySelector('track[data-blackout]')) {
      for (const code of ['es','pt']) {
        const track = document.createElement('track');
        track.dataset.blackout = code;
        track.kind='subtitles'; track.label=names[code]; track.srclang=code;
        track.src=new URL('../presentation/'+film.replace(/\.mp4$/,'.'+code+'.vtt'),base).href;
        video.append(track);
      }
    }
    for (const track of video.querySelectorAll('track[data-blackout]')) {
      track.track.mode = track.srclang === language ? 'showing' : 'disabled';
    }
  }
  function render(root) {
    if (root.nodeType===Node.TEXT_NODE) {renderText(root);return;}
    if (root.nodeType!==Node.ELEMENT_NODE || root.closest(protectedContent)) return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
      acceptNode(node){return node.nodeType===1 && node.matches(protectedContent) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;}
    });
    let node=root;
    do {
      if(node.nodeType===Node.TEXT_NODE) renderText(node);
      else {
        for(const field of attributes) if(node.hasAttribute(field)) {
          const el=node;
          update(el,field,el.getAttribute(field),value=>el.setAttribute(field,value));
        }
        if(node.tagName==='VIDEO') tracks(node);
      }
    } while((node=walker.nextNode()));
  }
  function load(code) {
    if(code==='en') return Promise.resolve({});
    if(window.blackoutLocales?.[code]) return Promise.resolve(window.blackoutLocales[code]);
    if(!loads.has(code)) {
      const promise=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=new URL('locales/'+code+'.js',base).href;
        script.onload=()=>resolve(window.blackoutLocales[code]);
        script.onerror=()=>{loads.delete(code);script.remove();reject(new Error('Locale unavailable'));};
        document.head.append(script);
      });
      loads.set(code,promise);
    }
    return loads.get(code);
  }
  async function choose(code) {
    if(!has(names,code)) code='en';
    const token=++request;
    let loaded;
    try { loaded=await load(code); }
    catch {
      if(token===request) {
        select.value=language;
        bar.setAttribute('role','status');
        const error = bar.querySelector('small') || bar.appendChild(document.createElement('small'));
        error.textContent={en:'Language unavailable. Try again.',es:'Idioma no disponible. Inténtalo de nuevo.',pt:'Idioma indisponível. Tente novamente.'}[code];
      }
      return;
    }
    if(token!==request) return;
    bar.querySelector('small')?.remove();
    language=code; catalog=loaded;
    patterns=(catalog.__patterns || []).map(([parts,translated])=>{
      const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const regex=new RegExp('^'+parts.map(part=>part===null?'(.+?)':escape(part)).join('')+'$');
      return {regex,parts:translated};
    });
    document.documentElement.lang=code;
    select.value=code; caption.textContent=labels[code];
    bar.setAttribute('aria-label',labels[code]);
    try {localStorage.setItem(storageKey,code);} catch {}
    render(document.documentElement);
    window.dispatchEvent(new Event('blackoutlanguagechange'));
  }
  window.BlackoutLanguage={
    translate,
    canonicalText(el){return Array.from(el.childNodes,n=>n.nodeType===3?original(n,'text',n.data):n.textContent).join('');}
  };
  let saved;
  try {saved=localStorage.getItem(storageKey);} catch {}
  const observer=new MutationObserver(records=>{
    if(language==='en') return;
    for(const rec of records) {
      if(rec.type==='childList') for(const node of rec.addedNodes) render(node);
      else render(rec.target);
    }
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
  const url=new URL(location.href);
  select.addEventListener('change',()=>{
    if (url.searchParams.has('lang')) {
      const current=new URL(location.href);
      current.searchParams.set('lang',select.value);
      history.replaceState(history.state,'',current);
    }
    choose(select.value);
  });
  const requested=url.searchParams.get('lang');
  choose(has(names,requested) ? requested : saved || 'en');
})();

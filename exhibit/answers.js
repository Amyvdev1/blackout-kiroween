"use strict";
(() => {
  const {cases,splitClaims,assess,relevantPassages}=BlackoutAnswers;
  const $=id=>document.getElementById(id);
  const node=(tag,text)=>{const e=document.createElement(tag); if(text!==undefined)e.textContent=text;return e;};
  const sources=[];
  let serial=0,results=[],search=null;
  let caseQuestion="";
  let exampleClaims=null;
  const localized=text=>window.BlackoutLanguage?.translate(text) ?? text;
  const decisions=["Supported","Contradicted","Still uncertain"];
  const say=text=>{$("message").textContent=text;};
  function invalidate() {
    results=[];
    $("report").hidden=true;
    $("claims").replaceChildren();
  }
  function httpLink(value) {
    try {const url=new URL(value);return ["http:","https:"].includes(url.protocol)?url.href:"";} catch {return "";}
  }
  function renderSource(source,parent) {
    const caption=node("div");caption.className="source-meta";
    if (source.id.startsWith("local-") || source.wiki) caption.translate=false;
    if(source.url) {
      const a=node("a",source.name);a.href=source.url;a.target="_blank";a.rel="noopener noreferrer";caption.append(a);
    } else caption.append(node("span",source.name));
    if(source.checked) caption.append(document.createTextNode(" · Checked "+source.checked));
    parent.append(caption);
    if(source.summary)parent.append(node("small","Rate table row in plain English"));
    for(const p of source.passages||[source.text])parent.append(node("blockquote",p));
    if(source.wiki) {
      const license=node("a","Wikipedia contributors · CC BY-SA 4.0");license.href="https://creativecommons.org/licenses/by-sa/4.0/";parent.append(license);
    }
  }
  function updateSources() {
    invalidate();$("source-count").textContent="("+sources.length+")";
    $("attached").replaceChildren();
    for(const source of sources) {
      const box=node("div"); box.className="citation";
      renderSource(source,box);
      const remove=node("button","Remove passage");remove.type="button";remove.className="text-action";
      remove.onclick=()=>{sources.splice(sources.indexOf(source),1);updateSources();say("Passage removed. Review the answer again.");};
      box.append(remove);$("attached").append(box);
    }
  }
  function addSource(source) {
    if(sources.some(s=>s.id===source.id || (s.text===source.text && s.name===source.name))) {say("That passage is already attached.");return false;}
    if(sources.length>=12){say("Review up to 12 sources at once. Remove a passage to add another.");return false;}
    sources.push(source);updateSources();say("Passage attached.");return true;
  }
  function attachDraft() {
    const text=$("passage").value.trim(),name=$("source-link").value.trim();
    if(!text||!name) {say("Give the passage and its source so the review can be traced.");return false;}
    const ok=addSource({id:"local-"+ ++serial,text,name,url:httpLink(name)});
    if(ok){$("passage").value="";$("source-link").value="";}
    return ok;
  }
  $("attach").onclick=attachDraft;
  function cancelSearch() {
    search?.abort();search=null;$("references").replaceChildren();$("lookup-status").textContent="";$("lookup").disabled=false;
  }
  $("topic").addEventListener("input",cancelSearch);
  $("lookup").onclick=async()=>{
    cancelSearch();
    const topic=$("topic").value.trim();
    if(!topic){$("lookup-status").textContent="Enter a public topic first.";return;}
    const request=new AbortController();search=request;
    const wikiLanguage=({es:"es",pt:"pt"})[document.documentElement.lang] || "en";
    const timer=setTimeout(()=>request.abort(),12000);
    $("lookup").disabled=true;$("lookup-status").textContent="Looking for public references…";
    try {
      const params=new URLSearchParams({action:"query",generator:"search",gsrsearch:topic,gsrnamespace:"0",gsrlimit:"3",prop:"extracts|info|revisions",exintro:"1",explaintext:"1",exlimit:"3",exchars:"1200",rvprop:"ids",format:"json",formatversion:"2",origin:"*"});
      const response=await fetch("https://"+wikiLanguage+".wikipedia.org/w/api.php?"+params,{signal:request.signal,credentials:"omit",referrerPolicy:"no-referrer"});
      if(!response.ok)throw Error("Search unavailable");
      const data=await response.json();if(data.error) throw Error("Search unavailable");
      if(search!==request)return;
      const pages=(data.query?.pages||[]).filter(p=>p.extract && p.revisions?.[0]?.revid).sort((a,b)=>a.index-b.index);
      $("lookup-status").textContent=pages.length?"Choose a reference to attach. Read its sources before deciding.":"No article excerpt found. Try another topic or paste the original source.";
      for(const p of pages){
        const rev=p.revisions[0].revid;
        const source={id:(wikiLanguage==="en"?"wiki-":"wiki-"+wikiLanguage+"-")+rev,name:p.title+" · Wikipedia",url:"https://"+wikiLanguage+".wikipedia.org/w/index.php?oldid="+encodeURIComponent(rev),text:p.extract,wiki:true,checked:new Date().toISOString().slice(0,10)};
        const item=node("details");item.className="ref";item.append(node("summary",p.title));renderSource(source,item);
        const button=node("button","Attach this reference");button.type="button";button.className="quiet";button.onclick=()=>{if(addSource(source))button.textContent="Reference attached";};item.append(button);$("references").append(item);
      }
    }catch{if(search===request)$("lookup-status").textContent="Search unavailable. You can still paste a passage and its source.";}
    finally{clearTimeout(timer);if(search===request){search=null;$("lookup").disabled=false;}}
  };
  function clear() {
    exampleClaims=null;
    caseQuestion="";
    cancelSearch();sources.length=0;$("review-form").reset();
    $("sources").open=false;$("sources").querySelector("details").open=false;
    updateSources();say("");
  }
  $("clear").onclick=()=>{clear();$("answer-input").focus();};
  function loadExample(key) {
    clear();
    if(key==="postage") {
      const url="https://about.usps.com/who/profile/history/domestic-letter-rates-since-1863.htm";
      const rate=cents=>"Postage for one standard domestic one-ounce letter is "+cents+" cents.";
      caseQuestion="Historical estimate · July 14, 2025 · 20 standard domestic one-ounce letters · amounts in cents";
      $("answer-input").value=[rate(73),"20 × 78 = 1460"].join("\n");
      for(const [date,cents] of [["2024-07-14",73],["2025-07-13",78]]) {
        addSource({id:"usps-"+date,name:"USPS · Rate effective "+date,url,text:rate(cents),summary:true,checked:"2026-12-02"});
      }
    } else {
      const c=cases[key];
      $("answer-input").value=c.claims.map(row=>row[0]).join("\n");addSource({...c.source});
    }
    exampleClaims=$("answer-input").value.split("\n");
    $("answer-input").value=exampleClaims.map(localized).join("\n");
    $("review-form").requestSubmit();
  }
  for(const button of document.querySelectorAll("[data-example]"))button.onclick=()=>loadExample(button.dataset.example);
  $("answer-input").addEventListener("input",()=>{caseQuestion="";exampleClaims=null;});
  window.addEventListener("blackoutlanguagechange",()=>{
    if(exampleClaims) $("answer-input").value=exampleClaims.map(localized).join("\n");
  });
  for(const id of ["answer-input","passage","source-link"])$(id).addEventListener("input",()=>{invalidate();say("");});
  function totals() {
    const open=results.filter(r=>r.review ? r.review.decision==="Still uncertain" : ["Evidence needed","Wording found","Number differs in passage","Sources disagree","Review sources"].includes(r.status)).length;
    $("totals").textContent=results.length+" claim"+(results.length===1?"":"s")+" reviewed · "+open+" still need judgment or evidence";
  }
  function reviewCard(row) {
    const item=node("article");item.className="claim";
    const left=node("div"),right=node("div");
    const status=node("span",row.status);status.className="verdict";const key=exampleClaims?.find(text=>localized(text)===row.claim);
    const claimTitle=node("h3",key ?? row.claim); claimTitle.translate=Boolean(key);
    left.append(status,claimTitle,node("p",row.reason));
    for(const id of row.evidence)renderSource(sources.find(s=>s.id===id),right);
    if(row.candidates?.length) {
      right.append(node("p","Passages with related wording"));
      for(const candidate of row.candidates){
        const s=sources.find(s=>s.id===candidate.source);
        renderSource({...s,text:candidate.passage,passages:[candidate.passage]},right);
      }
    }
    const manual=node("details");manual.append(node("summary","Record your own finding"));
    const choice=node("select"),source=node("select"),note=node("textarea");note.rows=2;note.maxLength=1500;
    const labeled=(title,control)=>{const label=node("label",title);label.append(control);manual.append(label);};
    for(const decision of decisions)choice.add(new Option(decision,decision));
    choice.value="Still uncertain";
    source.add(new Option("No supporting record",""));
    for(const s of sources)source.add(new Option(s.name,s.id));
    if(row.evidence.length)source.value=row.evidence[0];
    labeled("Your decision",choice);labeled("Source for this decision",source);labeled("Why, or what evidence is missing?",note);
    const feedback=node("p");feedback.setAttribute("role","status");
    const save=node("button","Save finding");save.type="button";save.className="quiet";
    const annotation=node("p");
    save.onclick=()=>{
      if(!note.value.trim() || (!source.value && choice.value!=="Still uncertain")){feedback.textContent="Explain your decision and select evidence for a supported or contradicted finding.";return;}
      row.review={decision:choice.value,source:source.value||null,note:note.value.trim()};
      annotation.textContent="Your finding · "+choice.value+" — "+row.review.note;feedback.textContent="Finding saved.";totals();manual.open=false;};
    manual.append(save,feedback);right.append(annotation,manual);item.append(left,right);$("claims").append(item);
  }
  $("review-form").onsubmit=event=>{
    event.preventDefault();
    if(($("passage").value.trim()||$("source-link").value.trim()) && !attachDraft()){$("sources").open=true;return;}
    const claims=splitClaims($("answer-input").value);
    if(!claims.length||claims.length>100){invalidate();say("Enter between 1 and 100 sentences for this review.");return;}
    results=claims.map(c=>{
      const example=exampleClaims?.find(text=>localized(text)===c);
      const result=assess(example ?? c,sources);
      result.claim=c;
      if(!result.evidence.length && result.status==="Evidence needed")result.candidates=relevantPassages(c,sources);
      return result;
    });$("claims").replaceChildren();results.forEach(reviewCard);
    $("case-question").textContent=caseQuestion;
    $("report").hidden=false;totals();say("");$("report-heading").focus();
  };
  $("export").onclick=()=>{
    const claims=exampleClaims ? results.map((row,index)=>({...row,claim:localized(exampleClaims[index])})) : results;
    const report={version:1,answer:$("answer-input").value,...(caseQuestion?{context:caseQuestion}:{}),sources,claims};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const a=node("a");a.href=url;a.download="blackout-answer-review.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const requested=new URLSearchParams(location.search).get("example");
  if(Array.from(document.querySelectorAll("[data-example]")).some(button=>button.dataset.example===requested))loadExample(requested);
  if(location.hash.startsWith("#recovery?")) replayRecovery(location.hash.slice(10));

  async function replayRecovery(query) {
    const params=new URLSearchParams(query);
    const id=params.get("case")||"", amount=params.get("cents")||"", prior=params.get("prior");
    const plan=params.get("plan");
    const labels={earlier:"Earlier queue",paused:"Paused queue",later:"Later queue"};
    if(!/^[a-zA-Z0-9_-]{1,40}$/.test(id)||!/^\d{1,9}$/.test(amount)||+amount<1||+amount>100000000||
      !["0","1"].includes(prior)||!(plan==="all"||Object.hasOwn(labels,plan))) {
      say("This recovery link is incomplete. Open the recovery lab and run the case again.");return;
    }
    let interrupted=false;
    const cancel=()=>{interrupted=true;};
    const main=document.querySelector("main");
    main.addEventListener("input",cancel,true);main.addEventListener("click",cancel,true);
    const load=src=>new Promise((resolve,reject)=>{
      const script=document.createElement("script");script.src=src;script.onload=resolve;script.onerror=reject;document.head.append(script);
    });
    say("Replaying the recovery in a fresh local database…");
    try {
      if(!window.initSqlJs)await load("vendor/sql-asm.js");
      if(!window.BlackoutLive)await load("live-engine.js");
      const passages=[],claims=[];
      for(const choice of plan==="all"?Object.keys(labels):[plan]) {
        if(interrupted)return;
        const result=await window.BlackoutLive.run({id,plan:choice,amountCents:+amount,alreadyDelivered:prior==="1"});
        const count=result.receipts.filter(row=>row.id===id+"-C").length;
        const statement=n=>labels[choice]+" canceled payment receipt count is "+n+".";
        claims.push(statement(0));
        passages.push({id:"receiver-"+choice,name:labels[choice]+" · "+id+" · SQLite receiver",text:statement(count),
          records:result.receipts,operation:id+"-C"});
      }
      if(interrupted)return;
      clear();caseQuestion="Sample claim under review: each selected plan left the canceled payment unpaid. Evidence comes from a fresh SQLite replay of "+id+".";
      $("answer-input").value=claims.join("\n");passages.forEach(addSource);$("review-form").requestSubmit();
    } catch {
      if(!interrupted)say("The receiver replay could not finish. Return to the lab to rerun the case.");
    } finally {
      main.removeEventListener("input",cancel,true);main.removeEventListener("click",cancel,true);
    }
  }
})();

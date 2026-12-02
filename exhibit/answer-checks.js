"use strict";
const BlackoutAnswers = (() => {
  const cases = {
    zoo: {
      source:{id:"smithsonian-zoo",name:"Smithsonian National Zoo · Visitor FAQ",url:"https://nationalzoo.si.edu/visit/faqs",text:"Admission to the Zoo is free, but Entry Passes are required.",checked:"2026-12-02"},
      claims:[
        ["Admission to the Smithsonian’s National Zoo is free.","Supported by source","The Zoo confirms the admission price."],
        ["You can enter the Smithsonian’s National Zoo without a pass.","Contradicted by source","Get a free entry pass before going inside."],
        ["My entry pass is already booked.","Evidence needed","Only a booking confirmation for your visit could establish this."]
      ]
    },
    mars: {
      source:{id:"nasa-mars",name:"NASA Science · Moons of Mars",url:"https://science.nasa.gov/mars/moons/",text:"Mars has two moons, Phobos and Deimos. Phobos is the larger of Mars' two moons.",checked:"2026-12-02",
        // These are separate quotations in the NASA article.
        passages:["Mars has two moons, Phobos and Deimos.","Phobos is the larger of Mars' two moons."]},
      claims:[
        ["Mars has two moons.","Supported by source","NASA names both moons, Phobos and Deimos."],
        ["Deimos is larger than Phobos.","Contradicted by source","NASA identifies Phobos as the larger moon."]
      ]
    }
  };
  const normalized = s => s.normalize("NFC").replace(/[’]/g,"'").replace(/\s+/g," ").trim();
  function splitClaims(text) {
    const sentences = new Intl.Segmenter("en",{granularity:"sentence"});
    return text.split(/\r?\n/).flatMap(line=>Array.from(sentences.segment(line), s=>s.segment.trim())).filter(Boolean);
  }
  function calculation(claim) {
    // Whole, unitless equalities only. Compare scaled integers to avoid rounding evidence.
    const found = claim.match(/^(-?\d{1,15}(?:\.\d{1,10})?)\s*(% of|[+*/×÷−-])\s*(-?\d{1,15}(?:\.\d{1,10})?)\s*=\s*(-?\d{1,15}(?:\.\d{1,10})?)[.]?$/i);
    if (!found) return null;
    const [,left,op,right,answer] = found;
    const decimal = s => [BigInt(s.replace(".","")),10n**BigInt((s.split(".")[1]||"").length)];
    const [a,x]=decimal(left), [b,y]=decimal(right), [c,z]=decimal(answer);
    let num, den;
    switch(op.toLowerCase()){
      case "+": num=a*y+b*x;den=x*y;break;
      case "-": case "−": num=a*y-b*x;den=x*y;break;
      case "/": case "÷":
        if (!b) return {status:"Undefined calculation",reason:"The divisor is zero."};
        num=a*y;den=x*b;break;
      default: num=a*b;den=x*y*(op.toLowerCase()==="% of"?100n:1n);
    }
    const correct=num*z===c*den;
    return {status:correct?"Calculation checks out":"Calculation disagrees",reason:"Exact arithmetic gives "+(num % den===0n ? String(num/den) : String(num)+"/"+String(den))+" for the left side."};
  }
  function assess(claim,sources) {
    const math=calculation(claim);
    if (math) return {...math,claim,evidence:[]};
    for (const packet of Object.values(cases)) {
      const source=sources.find(s=>s.id===packet.source.id);
      const known=packet.claims.find(([s])=>normalized(s)===normalized(claim));
      if (source && known) return {claim,status:known[1],reason:known[2],evidence:known[1]==="Evidence needed"?[]:[source.id]};
    }
    const matches=sources.filter(s=>(s.passages||splitClaims(s.text)).some(p=>normalized(p)===normalized(claim)));
    const numberPattern = /\d+(?:[.,]\d+)*/g;
    const numericFrame = text => normalized(text).replace(numberPattern,"#");
    const numbers = normalized(claim).match(numberPattern);
    if (numbers?.length===1) {
      const differing = sources.filter(s=>(s.passages||splitClaims(s.text)).some(p=>
        numericFrame(p)===numericFrame(claim) && normalized(p).match(numberPattern)?.[0]!==numbers[0]));
      if (differing.length) return {claim,status:matches.length?"Sources disagree":"Number differs in passage",reason:"The same wording has a different number in the attached evidence. Check the date, units and which document applies.",evidence:[...new Set([...matches,...differing].map(s=>s.id))]};
    }
    if (matches.length) return {claim,status:"Wording found",reason:"This sentence appears in the attached text. Check its speaker, context, date and source before drawing a conclusion.",evidence:matches.map(s=>s.id)};
    return {claim,status:"Evidence needed",reason:sources.length?"Compare the attached passages. A reviewer must decide whether they establish this claim.":"Attach the relevant passage or record to assess this claim.",evidence:[]};
  }
  function relevantPassages(claim,sources) {
    const common=new Set("a an the this that those these it they is was are were be been have has had may can do does did of for from in on to at as by with and or but your my their".split(" "));
    const words=s=>new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!common.has(w)));
    const wanted=words(claim);
    const candidates=[];
    for(const s of sources)for(const line of s.passages||splitClaims(s.text)){
      const tokens=words(line),shared=[...tokens].filter(w=>wanted.has(w)).length;
      if(shared>=2)candidates.push({source:s.id,passage:line,rank:shared/Math.sqrt(wanted.size*tokens.size)});
    }
    return candidates.sort((a,b)=>b.rank-a.rank).slice(0,2).map(({source,passage})=>({source,passage}));
  }
  return {cases,splitClaims,assess,relevantPassages};
})();
if (typeof module !== "undefined") module.exports=BlackoutAnswers;

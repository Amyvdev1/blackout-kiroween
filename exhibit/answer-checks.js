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
  // This equivalence is limited to affirmative count statements in the Mars exercise.
  // A quote, qualification or extra clause must remain a separate claim.
  const countWords = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve"];
  function comparisonText(sentence) {
    const text=normalized(sentence);
    if (text===cases.mars.source.passages[0]) return "Mars has 2 moons.";
    const count=/^Mars has (\d+|[a-z]+) (?:moons?|natural satellites?)\.?$/i.exec(text);
    if (!count) return text;
    const number=/^\d+$/.test(count[1]) ? count[1] : countWords.indexOf(count[1].toLowerCase());
    return number===-1 ? text : "Mars has "+number+" moons.";
  }
  function assess(claim,sources) {
    const math=calculation(claim);
    if (math) return {...math,claim,evidence:[]};
    const target=comparisonText(claim);
    const numberPattern=/\d+(?:[.,]\d+)*/g;
    const oneNumber=target.match(numberPattern)?.length===1;
    const frame=target.replace(numberPattern,"#");
    const matches=[], differing=[];
    for (const source of sources) {
      const lines=(source.passages||splitClaims(source.text)).map(comparisonText);
      if (lines.includes(target)) matches.push(source.id);
      if (oneNumber && lines.some(line=>line!==target && line.replace(numberPattern,"#")===frame)) differing.push(source.id);
    }
    if (differing.length) {
      return {claim,status:matches.length?"Sources disagree":"Number differs in passage",reason:"The attached evidence gives a different number for this claim. Compare the sources, their dates and their scope before deciding.",evidence:[...new Set([...matches,...differing])]};
    }
    for (const packet of Object.values(cases)) {
      const source=sources.find(s=>s.id===packet.source.id && s.text===packet.source.text);
      const known=packet.claims.find(([s])=>comparisonText(s)===target);
      if (!source || !known) continue;
      if (known[1]==="Contradicted by source" && matches.length) {
        return {claim,status:"Sources disagree",reason:"The worked example contradicts this claim, while another attached passage contains its wording. Review both in context.",evidence:[...new Set([source.id,...matches])]};
      }
      const other=sources.filter(s=>s!==source && !matches.includes(s.id));
      const related=other.filter(s=>relevantPassages(claim,[s]).length);
      if (related.length) {
        return {claim,status:"Review sources",reason:"An additional passage discusses this claim. Compare its meaning with the worked example before recording your finding.",evidence:[...new Set([source.id,...matches,...related.map(s=>s.id)])]};
      }
      if (known[1]!=="Evidence needed" || !matches.length) {
        return {claim,status:known[1],reason:known[2],evidence:known[1]==="Evidence needed"?[]:[...new Set([source.id,...matches])]};
      }
    }
    if (matches.length) return {claim,status:"Wording found",reason:"The attached text contains this wording or a matching moon count. Check its speaker, context, date and source before drawing a conclusion.",evidence:matches};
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

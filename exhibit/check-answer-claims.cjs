"use strict";
const assert=require("node:assert/strict");
const {cases,splitClaims,assess,relevantPassages}=require("./answer-checks.js");
const attached=(id,text)=>({id,text});
const claim="The warranty lasts 24 months.";
const correct=attached("a",claim),other=attached("b","The warranty lasts 12 months.");
for(const example of Object.values(cases))for(const [text,status] of example.claims){
  assert.equal(assess(text,[example.source]).status,status);
  assert.equal(assess(text,[]).status,"Evidence needed");
}
for(const [text,status] of [
  ["0.1 + 0.2 = 0.3","Calculation checks out"],["12% of 50 = 7","Calculation disagrees"],
  ["7 / 0 = 0","Undefined calculation"],["6 ÷ -2 = -3","Calculation checks out"],
  ["The dose is 2 + 2 = 4.","Evidence needed"],["2 × 3 = 6 and the bill was paid.","Evidence needed"]
])assert.equal(assess(text,[]).status,status,text);
assert.deepEqual(assess(claim,[correct,other]).evidence,["a","b"]);
assert.equal(assess(claim,[correct,other]).status,"Sources disagree");
assert.equal(assess(claim,[other]).status,"Number differs in passage");
assert.equal(assess(claim,[correct]).status,"Wording found");
assert.equal(assess(claim,[attached("q","It is false that the warranty lasts 24 months.")]).status,"Evidence needed");
assert.deepEqual(splitClaims("0.1 + 0.2 = 0.3\nMy pass is booked."),["0.1 + 0.2 = 0.3","My pass is booked."]);
assert.equal(relevantPassages("How long does the warranty on parts last?",[attached("c","The parts warranty runs for six months.")])[0].source,"c");
console.log("Worked cases, missing sources, exact decimals, division by zero, scoped numbers, conflicting passages, unrelated wording and claim boundaries passed.");

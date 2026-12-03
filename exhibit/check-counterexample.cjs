"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const V = require("./verify-case.js");
const {find} = require("./verify-counterexample.js");
const initSql = require("./vendor/sql-asm.js");

async function main() {
  const SQL = await initSql();
  const service = V.Receiver.create(SQL);
  const base = {caseId: V.CASE_ID, application: V.APPLICATION, asOf: "2025-03-12",
    claimed: "2025-04-07", packet: "full", county: "Wake", wording: "approved"};
  const records = {};
  for (const receiver of V.OPTIONS.receiver) {
    records[receiver] = (await V.assess({...base, receiver}, {SQL})).record;
  }
  for (const [start, end] of [["draft", "match"], ["match", "draft"], ["other", "match"]]) {
    const witness = await find(records[start], {SQL});
    assert.equal(witness.status, "witness");
    const {original, candidate, assessment, reason} = witness;
    assert.deepEqual(original, records[start]);
    assert.deepEqual(candidate, records[end]);
    assert.equal(assessment.record, candidate);
    assert.deepEqual(original.applicant, candidate.applicant);
    assert.deepEqual({...original.inputs, receiver: end}, candidate.inputs);
    assert.deepEqual(original.verdicts.deadline, candidate.verdicts.deadline);
    assert.deepEqual(original.verdicts.approval, candidate.verdicts.approval);
    assert.notEqual(original.verdicts.intake.status, candidate.verdicts.intake.status);
    assert.notEqual(original.observed.artifact.sha256, candidate.observed.artifact.sha256);
    assert.ok(reason.includes(records.match.receipt.receipt_ref));
    if (start === "other") assert.ok(reason.includes(V.OTHER_APPLICATION));
    for (const saved of [original, candidate]) {
      assert.equal((await V.replay(JSON.parse(JSON.stringify(saved)), {SQL})).ok, true);
    }
  }
  for (const [name, interruption] of [["match", "after-commit"], ["draft", "before-commit"]]) {
    const {image} = service.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption});
    assert.equal(crypto.createHash("sha256").update(image).digest("hex"), records[name].observed.artifact.sha256);
  }
  assert.equal((await find(records.draft)).status, "unavailable");
  assert.equal((await find(records.unavailable, {SQL})).status, "unavailable");
  assert.equal((await find(records.draft, {SQL, states: ["draft", "other"]})).status, "no-witness");
  const edited = JSON.parse(JSON.stringify(records.match));
  edited.observed.matching_rows = 2;
  // A valid checksum over a false assertion must still fail database replay.
  const {engine, checksum, ...body} = edited;
  edited.checksum = V.Hash.sha256(V.Hash.canonical(body));
  assert.equal((await find(edited, {SQL})).status, "invalid");
  console.log("COUNTEREXAMPLE PASS: three starting states, two fresh artifact digests, fixed public facts, wrong applicant, bounded no-witness, unavailable database and rehashed tampering.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });

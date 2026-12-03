"use strict";

const BlackoutCounterexample = (() => {
  const V = typeof module !== "undefined" ? require("./verify-case.js") : BlackoutVerify;
  const equal = (a, b) => V.Hash.canonical(a) === V.Hash.canonical(b);
  const readableStates = ["draft", "match", "other"];

  function fixedFacts(record) {
    const {receiver, ...inputs} = record.inputs;
    return [inputs, record.applicant, record.case, record.snapshot, record.packet_sha256,
      record.verdicts.deadline, record.verdicts.approval];
  }

  async function find(record, {SQL, states = readableStates} = {}) {
    if (!SQL || typeof SQL.Database !== "function") {
      return {status: "unavailable", reason: "The local SQLite engine must be running to compare two receiver records."};
    }
    let saved;
    try {
      saved = JSON.parse(JSON.stringify(record));
    } catch {
      return {status: "invalid", reason: "The starting record could not be read as replay JSON."};
    }
    const replay = await V.replay(saved, {SQL});
    if (!replay.ok) return {status: "invalid", reason: "The starting record did not match a fresh replay."};
    const original = replay.recomputed;
    if (!original.observed.artifact) {
      return {status: "unavailable", reason: "The starting run has no readable receiver database to compare. Run a case with a readable receiver first."};
    }
    for (const receiver of readableStates) {
      if (receiver === original.inputs.receiver || !states.includes(receiver)) continue;
      const assessment = await V.assess({...original.inputs, receiver}, {SQL});
      const candidate = assessment.record;
      if (candidate.verdicts.intake.status === original.verdicts.intake.status ||
          !candidate.observed.artifact || !equal(fixedFacts(original), fixedFacts(candidate))) continue;
      const check = await V.replay(JSON.parse(JSON.stringify(candidate)), {SQL});
      if (!check.ok) return {status: "invalid", reason: "The alternative receiver database could not be reproduced."};
      const withReceipt = candidate.receipt || original.receipt;
      const withoutReceipt = candidate.receipt ? original : candidate;
      if (!withReceipt || withoutReceipt.observed.matching_rows !== 0 ||
          candidate.observed.artifact.sha256 === original.observed.artifact.sha256) continue;
      const other = withoutReceipt.observed.other_applications;
      const reason = "Both runs show the same timeout. " + (candidate.receipt ? "The alternative" : "The starting run") +
        " contains receipt " + withReceipt.receipt_ref + " for " + withReceipt.application_id +
        ". The other database has no matching intake row" + (other.length ? " (it contains " + other.join(", ") + ")" : "") +
        ". The deadline and award findings stay the same.";
      return {status: "witness", original, candidate, assessment, reason};
    }
    return {status: "no-witness", reason: "None of the selected readable receiver states reversed this intake finding while preserving the visible facts."};
  }

  return {find};
})();
if (typeof module !== "undefined") module.exports = BlackoutCounterexample;

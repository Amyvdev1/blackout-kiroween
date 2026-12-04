"use strict";
/*
 * Verify an AI answer: ties the independent deadline resolver and the SQLite
 * receiver into one replayable case. The two verdicts never read each other's inputs.
 */
const BlackoutVerify = (() => {
  const node = typeof module !== "undefined";
  const Hash = node ? require("./verify-hash.js") : BlackoutVerifyHash;
  const Deadline = node ? require("./verify-deadline.js") : BlackoutVerifyDeadline;
  const Receiver = node ? require("./verify-receiver.js") : BlackoutVerifyReceiver;

  const FORMAT = "blackout-verify-replay-1";
  const CASE_ID = "CASE-HELENE-NC-DEMO";
  const CASE_LABEL = "North Carolina Helene · Individual Assistance · fictional applicant";
  const APPLICATION = "DEMO-017";
  const OTHER_APPLICATION = "DEMO-018";
  const DISASTER = "Tropical Storm Helene · North Carolina";
  // The county is deliberately NOT part of the draft, so a notice control can never change the receipt.
  const DRAFT = Object.freeze({application: APPLICATION, household: "Fictional household", program: "individual", disaster: DISASTER});
  const OTHER_DRAFT = Object.freeze({application: OTHER_APPLICATION, household: "Another fictional household", program: "individual", disaster: DISASTER});
  const OPTIONS = {...Deadline.OPTIONS, receiver: ["draft", "match", "other", "unavailable"], wording: ["received", "approved"]};
  const INTERRUPTION = {draft: "before-commit", match: "after-commit"};
  const SCOPE = "Historical exercise. Fictional applicant. Browser-local SQLite simulation, not a real application system.";

  function validate(inputs) {
    if (!inputs || typeof inputs !== "object") throw new RangeError("Inputs must be an object");
    for (const key of Object.keys(OPTIONS)) {
      if (!OPTIONS[key].includes(inputs[key])) throw new RangeError("Unsupported " + key + ": " + String(inputs[key]));
    }
    if (inputs.application !== APPLICATION || inputs.caseId !== CASE_ID) throw new RangeError("Unsupported case or application");
    return Object.fromEntries([...Object.keys(OPTIONS), "application", "caseId"].map(key => [key, inputs[key]]));
  }

  function buildReceiver(receiver, state) {
    if (state === "unavailable") return {image: null, applicant: Receiver.TIMEOUT};
    if (state === "other") {
      // Another fictional applicant's submission committed; this applicant's attempt did not.
      const neighbour = receiver.submit({caseId: CASE_ID, application: OTHER_APPLICATION, draft: OTHER_DRAFT, interruption: "after-commit"});
      return receiver.submit({caseId: CASE_ID, application: APPLICATION, draft: DRAFT, interruption: "before-commit", image: neighbour.image});
    }
    return receiver.submit({caseId: CASE_ID, application: APPLICATION, draft: DRAFT, interruption: INTERRUPTION[state]});
  }

  function intakeVerdict(observation, draftSha256) {
    const unconfirmed = "Submission unconfirmed";
    if (!observation.available) {
      return {status: "unconfirmed", code: "receiver-unavailable", title: unconfirmed,
        reason: "The simulated receiver could not be read, so intake cannot be confirmed. An unavailable receiver is not a denial. Use the official status route."};
    }
    const row = observation.matching[0];
    if (row && row.draft_sha256 === draftSha256) {
      return {status: "received", code: "matching-row", title: "Received in this simulation",
        reason: "The simulated receiver holds a committed row for this application. This establishes intake only."};
    }
    if (row) {
      return {status: "unconfirmed", code: "draft-mismatch", title: unconfirmed,
        reason: "The receiver row for this application carries a different draft fingerprint, so it cannot confirm this submission."};
    }
    if (observation.otherApplications.length) {
      return {status: "unconfirmed", code: "other-application", title: unconfirmed,
        reason: "The receipt belongs to a different application (" + observation.otherApplications.join(", ") + "). This application’s status is still unknown."};
    }
    return {status: "unconfirmed", code: "no-row", title: unconfirmed,
      reason: "The local draft records what was saved on the applicant’s side. No committed receiver row exists for this application."};
  }

  function approvalVerdict(observation, wording) {
    const subject = observation.application ? "application " + observation.application : "this application";
    const missing = ["a decision on " + subject + " from the program that decides awards"];
    if (wording !== "approved") {
      return {status: "not-claimed", title: "Approval not claimed", reason: "This wording says the application was received, which says nothing about a decision.", missing: []};
    }
    if (!observation.available) {
      return {status: "unconfirmed", title: "Approval unconfirmed", reason: "The receiver could not be read, so no decision can be shown.", missing};
    }
    const decision = observation.decisions[0];
    if (!decision) {
      return {status: "unconfirmed", title: "Approval unconfirmed",
        reason: "The receiver holds no decision on this application. Receiving an application is not the same as approving it.", missing};
    }
    if (decision.outcome === "approved") {
      return {status: "supported", title: "Approval recorded in this simulation",
        reason: "The approval is recorded for this application. The decision does not identify which draft was approved.", missing: []};
    }
    return {status: "different", title: "A different decision is recorded", reason: "The receiver records the decision “" + decision.outcome + "” for this application.", missing: []};
  }

  function correction(deadline, intake, approval, observation) {
    const when = Deadline.fullDate(deadline.asOf), lines = [];
    if (deadline.status === "none") {
      lines.push({text: "As of " + when + ", the supplied sources do not establish this household’s Individual Assistance deadline.",
        evidence: deadline.sources.length ? deadline.sources.map(n => ({label: n.title + " (not applicable)", url: n.url})) : [{label: "Notices supplied in this packet", anchor: "#notices"}]});
    } else if (deadline.status === "coverage-unverified") {
      const program = "As of " + when + ", the published Individual Assistance program deadline was " + Deadline.fullDate(deadline.programDate.date) + ", but the notice ";
      lines.push({text: program + (deadline.coverage === "unlisted"
        ? "does not list " + deadline.county + " County, so this household’s deadline is unconfirmed."
        : "does not list counties, so this household’s deadline in " + deadline.county + " County is unconfirmed."),
        evidence: [{label: deadline.current.title, url: deadline.current.url}]});
    } else {
      lines.push({text: "As of " + when + ", the published Individual Assistance deadline for this case was " + Deadline.fullDate(deadline.current.deadline) + ".",
        evidence: [{label: deadline.current.title, url: deadline.current.url}]});
    }
    lines.push(intake.status === "received"
      ? {text: "The simulated receiver recorded application " + APPLICATION + " (receipt " + observation.matching[0].receipt_ref + ").",
        evidence: [{label: "Receiver row read from the reopened database", anchor: "#records"}]}
      : {text: "The simulated receiver has no confirmed intake for application " + APPLICATION + ".",
        evidence: [{label: "Receiver rows read from the reopened database", anchor: "#records"}]});
    lines.push({text: ["supported", "different"].includes(approval.status)
      ? approval.reason
      : "The available record does not establish approval. That would require a decision on this application.",
      evidence: [{label: "Decision rows read: " + (observation.available ? observation.decisions.length : "receiver unavailable"), anchor: "#records"}]});
    return lines;
  }

  function buildRecord(inputs, deadline, intake, approval, observation, applicant, retry, lines) {
    const row = observation.available && observation.matching[0] || null;
    const body = {
      format: FORMAT, snapshot: Deadline.SNAPSHOT, packet_sha256: Deadline.packetFingerprint(),
      case: {id: CASE_ID, label: CASE_LABEL, scope: SCOPE}, inputs,
      applicant,
      receipt: row ? {case_id: row.case_id, application_id: row.application_id, draft_sha256: row.draft_sha256, receipt_ref: row.receipt_ref} : null,
      observed: observation.available
        ? {receiver_available: true, total_rows: observation.total, matching_rows: observation.matching.length,
          other_applications: observation.otherApplications, decision_rows: observation.decisions.length,
          artifact: observation.artifact, retry}
        : {receiver_available: false, reason: observation.reason},
      verdicts: {
        deadline: {status: deadline.status, title: deadline.title, reason: deadline.reason, missing: deadline.missing,
          coverage: deadline.coverage,
          program_date: deadline.programDate ? {date: deadline.programDate.date, notice: deadline.programDate.notice, published: deadline.programDate.published} : null,
          sources: deadline.sources.map(n => n.id + ":" + n.role)},
        intake: {status: intake.status, code: intake.code, title: intake.title, reason: intake.reason},
        approval: {status: approval.status, title: approval.title, reason: approval.reason, missing: approval.missing},
      },
      correction: lines,
    };
    return {...body, engine: {sqlite: observation.sqlite || null}, checksum: Hash.sha256(Hash.canonical(body))};
  }

  /* SQL is an initialized sql.js module, or null when the engine could not start (receiver unavailable). */
  async function assess(rawInputs, {SQL = null} = {}) {
    const inputs = validate(rawInputs);
    const deadline = Deadline.resolve(inputs);                       // sees no receiver state
    const draftSha256 = Receiver.draftFingerprint(DRAFT);
    let observation = {available: false, application: inputs.application, reason: "engine-unavailable"}, applicant = Receiver.TIMEOUT, retry = null;
    if (SQL) {
      const receiver = Receiver.create(SQL);
      const built = buildReceiver(receiver, inputs.receiver);
      applicant = built.applicant;
      observation = receiver.inspect(built.image, {caseId: CASE_ID, application: APPLICATION});   // fresh reopen + query
      if (observation.available && observation.matching.length) {
        // Resubmit the same application to the stored database: it must not add a second row.
        const again = receiver.submit({caseId: CASE_ID, application: APPLICATION, draft: DRAFT, interruption: "none", image: built.image});
        const after = receiver.inspect(again.image, {caseId: CASE_ID, application: APPLICATION});
        retry = {created: again.created, rows_before: observation.total, rows_after: after.total, matching_after: after.matching.length};
      }
    }
    const intake = intakeVerdict(observation, draftSha256);          // sees no notices
    const approval = approvalVerdict(observation, inputs.wording);
    const lines = correction(deadline, intake, approval, observation);
    const record = buildRecord(inputs, deadline, intake, approval, observation, applicant, retry, lines);
    return {inputs, deadline, intake, approval, observation, applicant, retry, correction: lines, record};
  }

  /* Recompute a saved record from a fresh database and report every difference. */
  async function replay(saved, {SQL = null} = {}) {
    const differences = [];
    const note = (field, savedValue, recomputed) => differences.push({field, saved: savedValue, recomputed});
    if (!saved || typeof saved !== "object" || saved.format !== FORMAT) {
      note("format", saved && saved.format, FORMAT);
      return {ok: false, differences, recomputed: null};
    }
    const {checksum, engine, ...body} = saved;
    const actualChecksum = Hash.sha256(Hash.canonical(body));
    if (checksum !== actualChecksum) note("checksum", checksum, actualChecksum);
    let fresh;
    try {
      fresh = (await assess(saved.inputs, {SQL})).record;
    } catch (error) {
      note("inputs", saved.inputs, error.message);
      return {ok: false, differences, recomputed: null};
    }
    for (const field of ["snapshot", "packet_sha256", "case", "inputs", "applicant", "receipt", "observed", "verdicts", "correction"]) {
      if (Hash.canonical(saved[field]) !== Hash.canonical(fresh[field])) note(field, saved[field], fresh[field]);
    }
    return {ok: differences.length === 0, differences, recomputed: fresh};
  }

  /* Only the most recently started run may render. Any control change invalidates everything in flight. */
  function createRunGate() {
    let current = 0;
    return {begin: () => ++current, isCurrent: token => token === current, invalidate: () => { current += 1; }};
  }

  return {FORMAT, CASE_ID, CASE_LABEL, APPLICATION, OTHER_APPLICATION, DRAFT, OTHER_DRAFT, OPTIONS, SCOPE,
    assess, replay, createRunGate, intakeVerdict, approvalVerdict, Deadline, Receiver, Hash};
})();
if (typeof module !== "undefined") module.exports = BlackoutVerify;

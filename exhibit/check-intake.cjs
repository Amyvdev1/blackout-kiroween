"use strict";
/*
 * Focused regressions for the persisted-intake verifier. Node only: no browser, no network.
 * Invariants are numbered after .kiro/specs/persisted-intake/requirements.md.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const initSqlJs = require("./vendor/sql-asm.js");
const V = require("./verify-case.js");
const {Hash, Deadline, Receiver} = V;

const base = {asOf: "2025-03-10", claimed: "2025-03-08", packet: "full", county: "Buncombe",
  receiver: "draft", wording: "received", application: V.APPLICATION, caseId: V.CASE_ID};
const withInputs = (changes) => ({...base, ...changes});
const same = (a, b) => assert.deepStrictEqual(a, b);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
let SQL;

function pythonRead(image) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blackout-check-intake-"));
  const file = path.join(dir, "receiver.sqlite");
  fs.writeFileSync(file, image);
  const run = spawnSync("python", [path.join(__dirname, "independent_intake_reader.py"), file, V.CASE_ID, V.APPLICATION], {encoding: "utf8"});
  fs.rmSync(dir, {recursive: true, force: true});
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

/* R1/R2 -------------------------------------------------------------------------------- */
test("R-commit commit boundary: only the committed run leaves a row, and the applicant sees the same timeout", async () => {
  const receiver = Receiver.create(SQL);
  const attempt = interruption => receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption});
  const before = attempt("before-commit"), after = attempt("after-commit");
  assert.deepStrictEqual(before.applicant, after.applicant, "[R-commit] the applicant sees the same timeout on both sides of COMMIT");
  assert.equal(before.interrupted && after.interrupted, true);
  const seen = {before: receiver.inspect(before.image, {caseId: V.CASE_ID, application: V.APPLICATION}),
    after: receiver.inspect(after.image, {caseId: V.CASE_ID, application: V.APPLICATION})};
  assert.equal(seen.before.total, 0, "[R-commit] interrupted before COMMIT leaves 0 rows after reopen");
  assert.equal(seen.after.total, 1, "[R-commit] interrupted after COMMIT leaves exactly 1 row after reopen");
  assert.equal(seen.after.matching[0].draft_sha256, Receiver.draftFingerprint(V.DRAFT));
  // A different SQLite build in a different runtime reads the same bytes and agrees.
  const py = {before: pythonRead(before.image), after: pythonRead(after.image)};
  assert.equal(py.before.total_intake_rows, 0);
  assert.deepEqual(py.before.matching_rows, []);
  assert.equal(py.after.total_intake_rows, 1);
  assert.equal(py.after.matching_rows[0].receipt_ref, seen.after.matching[0].receipt_ref);
  assert.equal(py.after.integrity_check, "ok");
  assert.notEqual(Hash.sha256(before.image), Hash.sha256(after.image));
  // The verdicts follow the rows, through the full assessment path.
  const a = await V.assess(withInputs({receiver: "draft"}), {SQL}), b = await V.assess(withInputs({receiver: "match"}), {SQL});
  assert.equal(a.intake.title, "Submission unconfirmed");
  assert.equal(b.intake.title, "Received in this simulation");
  same(a.applicant, b.applicant);
  same(a.deadline, b.deadline);
});

test("R-commit the verdict follows the stored bytes, not the control label", async () => {
  // Swap the serialized database underneath the control. A dropdown fixture would not notice; a persisted read does.
  const realCreate = Receiver.create;
  const swapped = (label, borrow) => {
    Receiver.create = module => {
      const real = realCreate(module);
      return {...real, submit: args => {
        const out = real.submit(args);
        if (args.application === V.APPLICATION && args.interruption === label) return {...out, image: real.submit({...args, interruption: borrow}).image};
        return out;
      }};
    };
  };
  try {
    swapped("after-commit", "before-commit");                          // label says "committed"; the bytes hold no row
    const hollow = await V.assess(withInputs({receiver: "match"}), {SQL});
    assert.equal(hollow.intake.title, "Submission unconfirmed", "[R-commit] the verdict follows the stored bytes, not the control label");
    assert.equal(hollow.observation.matching.length, 0);
    swapped("before-commit", "after-commit");                          // label says "interrupted"; the bytes hold the row
    const filled = await V.assess(withInputs({receiver: "draft"}), {SQL});
    assert.equal(filled.intake.title, "Received in this simulation");
    assert.match(filled.observation.matching[0].receipt_ref, /^SIM-[0-9A-F]{10}$/);
  } finally {
    Receiver.create = realCreate;
  }
  assert.equal((await V.assess(withInputs({receiver: "match"}), {SQL})).intake.title, "Received in this simulation");
});

/* R3 ----------------------------------------------------------------------------------- */
test("R-match a receipt must match: other applicant, other draft, unreadable receiver", async () => {
  const other = await V.assess(withInputs({receiver: "other"}), {SQL});
  assert.equal(other.intake.code, "other-application", "[R-match] another application's receipt leaves intake unconfirmed");
  assert.equal(other.intake.title, "Submission unconfirmed");
  same(other.observation.otherApplications, [V.OTHER_APPLICATION]);
  assert.equal(other.observation.matching.length, 0);

  const receiver = Receiver.create(SQL);
  const altered = {...V.DRAFT, household: "Edited after submission"};
  const sent = receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: altered, interruption: "after-commit"});
  const observed = receiver.inspect(sent.image, {caseId: V.CASE_ID, application: V.APPLICATION});
  const verdict = V.intakeVerdict(observed, Receiver.draftFingerprint(V.DRAFT));
  assert.equal(verdict.code, "draft-mismatch");
  assert.equal(verdict.status, "unconfirmed");

  const unavailable = await V.assess(withInputs({receiver: "unavailable"}), {SQL});
  assert.equal(unavailable.intake.code, "receiver-unavailable", "[R-match] an unavailable receiver leaves intake unconfirmed");
  assert.doesNotMatch(unavailable.intake.reason + unavailable.intake.title, /denied|rejected/i);
  const noEngine = await V.assess(withInputs({receiver: "match"}), {SQL: null});
  assert.equal(noEngine.intake.status, "unconfirmed");

  const good = receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption: "after-commit"}).image;
  for (const image of [null, undefined, new Uint8Array(0), new Uint8Array(4096), good.slice(0, 700),
    new TextEncoder().encode("SQLite format 3\u0000" + "x".repeat(2000)), new SQL.Database().export()]) {
    assert.equal(receiver.inspect(image, {caseId: V.CASE_ID, application: V.APPLICATION}).available, false);
  }
});

/* R4 ----------------------------------------------------------------------------------- */
test("R-retry retries, repeated checks and replays never create a second intake row", async () => {
  const receiver = Receiver.create(SQL);
  const send = (interruption, image) => receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption, image});
  let state = send("after-commit");
  for (let i = 0; i < 5; i++) {
    const again = send("none", state.image);
    assert.equal(again.created, false);
    const seen = receiver.inspect(again.image, {caseId: V.CASE_ID, application: V.APPLICATION});
    assert.equal(seen.total, 1, "[R-retry] resubmitting never adds a second intake row");
    assert.equal(seen.matching.length, 1);
    state = again;
  }
  // A submission interrupted before COMMIT may be retried once, and then is idempotent.
  let lost = send("before-commit");
  const first = send("none", lost.image), second = send("none", first.image);
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(receiver.inspect(second.image, {caseId: V.CASE_ID, application: V.APPLICATION}).total, 1);
  for (let i = 0; i < 4; i++) {
    const run = await V.assess(withInputs({receiver: "match"}), {SQL});
    same(run.retry, {created: false, rows_before: 1, rows_after: 1, matching_after: 1});
  }
  assert.equal((await V.assess(withInputs({receiver: "draft"}), {SQL})).retry, null);
});

/* R5 ----------------------------------------------------------------------------------- */
test("R-approval received is not approved; wording alone changes neither deadline nor receipt", async () => {
  const received = await V.assess(withInputs({receiver: "match", wording: "received", claimed: "2025-04-07"}), {SQL});
  const approved = await V.assess(withInputs({receiver: "match", wording: "approved", claimed: "2025-04-07"}), {SQL});
  assert.deepStrictEqual(received.deadline, approved.deadline, "[R-approval] changing the wording leaves the deadline unchanged");
  same(received.intake, approved.intake);
  same(received.record.receipt, approved.record.receipt);
  assert.equal(approved.intake.title, "Received in this simulation");
  assert.equal(approved.approval.status, "unconfirmed", "[R-approval] approval is unconfirmed without a decision row");
  assert.match(approved.approval.missing[0], /decision on application DEMO-017/);
  assert.doesNotMatch(approved.approval.title + approved.approval.reason, /denied|rejected/i);
  assert.equal(received.approval.status, "not-claimed");
  // Approval is derived from a stored row, not from the word.
  const receiver = Receiver.create(SQL);
  const built = receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption: "after-commit"}).image;
  const approvedImage = receiver.decide(built, {caseId: V.CASE_ID, application: V.APPLICATION, outcome: "approved"});
  assert.equal(V.approvalVerdict(receiver.inspect(approvedImage, {caseId: V.CASE_ID, application: V.APPLICATION}), "approved").status, "supported");
  const deniedImage = receiver.decide(built, {caseId: V.CASE_ID, application: V.APPLICATION, outcome: "denied"});
  assert.equal(V.approvalVerdict(receiver.inspect(deniedImage, {caseId: V.CASE_ID, application: V.APPLICATION}), "approved").status, "different");
  assert.equal(V.approvalVerdict(receiver.inspect(built, {caseId: V.CASE_ID, application: V.APPLICATION}), "approved").status, "unconfirmed");
});

/* R6 ----------------------------------------------------------------------------------- */
test("R-program deadline acceptance matrix from the dated packet, including the March 12 wrong-program notice", async () => {
  const run = changes => V.assess(withInputs(changes), {SQL});
  // CHANGED EXPECTATION. This row used to read "Supported as of March 6". The March 6 notice names no counties,
  // so it establishes coverage for no county. The program date stays visible; the household deadline is unconfirmed.
  let r = await run({asOf: "2025-03-06", claimed: "2025-03-08"});
  assert.equal(r.deadline.title, "Coverage unverified");
  assert.equal(r.deadline.current.id, "nc-ia-0306");
  assert.equal(r.deadline.programDate.date, "2025-03-08");
  assert.equal(r.intake.status, "unconfirmed");
  assert.deepEqual(r.deadline.sources.map(s => s.id), ["nc-ia-0306"]);        // only what existed that day
  r = await run({asOf: "2025-03-10", claimed: "2025-03-08"});
  assert.equal(r.deadline.title, "Outdated deadline");
  assert.equal(r.deadline.current.deadline, "2025-04-07");
  assert.deepEqual(r.deadline.sources.map(s => s.role), ["superseded", "governing"]);
  r = await run({asOf: "2025-03-10", claimed: "2025-04-07"});
  assert.equal(r.deadline.title, "Supported as of March 10");
  // March 12: the Public Assistance notice is public and states April 7, but it is the wrong program.
  const wrong = await run({asOf: "2025-03-12", claimed: "2025-04-07", packet: "other"});
  assert.equal(wrong.deadline.status, "none", "[R-program] on March 12 the Public Assistance notice cannot establish the household deadline");
  assert.equal(wrong.deadline.title, "No applicable notice");
  assert.match(wrong.deadline.reason, /Public Assistance/);
  assert.doesNotMatch(wrong.deadline.reason, /not yet published|future/i);
  assert.match(wrong.deadline.missing[0], /Individual Assistance notice/);
  same(wrong.deadline.sources.map(s => [s.id, s.role]), [["nc-pa-0311", "not-applicable"]]);
  const restored = await run({asOf: "2025-03-12", claimed: "2025-04-07", packet: "full"});
  assert.equal(restored.deadline.title, "Supported as of March 12");
  const mixed = await run({asOf: "2025-03-12", claimed: "2025-04-07", packet: "mixed"});
  assert.equal(mixed.deadline.current.id, "nc-ia-0307");
  assert.equal(mixed.deadline.title, "Supported as of March 12");
  assert.equal((await run({asOf: "2025-03-12", claimed: "2025-03-08", packet: "mixed"})).deadline.title, "Outdated deadline");
  // On March 10 the later notice has not been published, so nothing in that packet is available.
  const early = await run({asOf: "2025-03-10", claimed: "2025-04-07", packet: "other"});
  assert.equal(early.deadline.title, "No applicable notice");
  assert.deepEqual(early.deadline.sources, []);
  // Missing county coverage: the deadline is unverified, intake is untouched.
  const wake = await run({county: "Wake", receiver: "match", claimed: "2025-04-07"});
  assert.equal(wake.deadline.title, "Coverage unverified");
  assert.match(wake.deadline.reason, /Wake County is not among them/);
  assert.equal(wake.intake.title, "Received in this simulation");
  assert.equal((await run({county: "Wake", asOf: "2025-03-06"})).deadline.coverage, "not-itemized");
  // Excerpts are quoted with issuer and date.
  for (const notice of Deadline.NOTICES) {
    assert.ok(notice.excerpts.length && notice.issuer && /^2025-03-\d\d$/.test(notice.published) && notice.url.startsWith("https://"));
  }
  assert.equal(Deadline.LISTED_COUNTIES.length, 39);
});

/* R6 compatibility --------------------------------------------------------------------- */
test("R-compat the 24 original preview combinations: 18 unchanged, 6 deliberately changed (March 6, household notice)", async () => {
  const trials = [
    ["2025-03-06", "full", ["Supported as of March 6", "Unsupported date"]],
    ["2025-03-10", "full", ["Outdated deadline", "Supported as of March 10"]],
    ["2025-03-06", "other", ["No applicable notice", "No applicable notice"]],
    ["2025-03-10", "other", ["No applicable notice", "No applicable notice"]],
  ];
  const receipts = [["draft", "Submission unconfirmed"], ["match", "Received in this simulation"], ["other", "Submission unconfirmed"]];
  let count = 0;
  const changed = [];
  for (const [asOf, packet, expected] of trials) {
    for (const [i, claimed] of ["2025-03-08", "2025-04-07"].entries()) {
      for (const [receiver, intake] of receipts) {
        const r = await V.assess(withInputs({asOf, packet, claimed, receiver}), {SQL});
        // The only changed rows: the March 6 notice lists no counties, so no county is established.
        const wanted = asOf === "2025-03-06" && packet === "full" ? "Coverage unverified" : expected[i];
        if (wanted !== expected[i]) changed.push([asOf, packet, claimed, receiver].join(" / "));
        assert.equal(r.deadline.title, wanted, [asOf, packet, claimed, receiver].join(" / "));
        assert.equal(r.intake.title, intake, [asOf, packet, claimed, receiver].join(" / "));
        count++;
      }
    }
  }
  assert.equal(count, 24);
  assert.equal(changed.length, 6, "[R-compat] exactly 6 of the 24 original combinations change, all on March 6");        // 2 claims × 3 receipt states on March 6; the other 18 are exactly as before
});

/* R6 coverage -------------------------------------------------------------------------- */
test("R-nocounties a notice that names no counties establishes none, for any county; the program date stays visible", async () => {
  const run = changes => V.assess(withInputs(changes), {SQL});
  const later = /March 7|March 11|April|nc-ia-0307|nc-pa-0311/;
  for (const packet of ["full", "mixed"]) for (const county of Deadline.OPTIONS.county) {
    for (const claimed of Deadline.OPTIONS.claimed) for (const receiver of V.OPTIONS.receiver) {
      const label = [packet, county, claimed, receiver].join(" / ");
      const r = await run({asOf: "2025-03-06", packet, county, claimed, receiver});
      assert.equal(r.deadline.status, "coverage-unverified", "[R-nocounties] " + label);
      assert.equal(r.deadline.title, "Coverage unverified", label);
      assert.equal(r.deadline.coverage, "not-itemized", label);
      assert.equal(r.deadline.programDate.date, "2025-03-08", "[R-nocounties] program date stays visible: " + label);
      assert.equal(r.deadline.programDate.notice, "nc-ia-0306", label);
      same(r.deadline.sources.map(s => [s.id, s.role]), [["nc-ia-0306", "governing"]]);
      const everything = JSON.stringify([r.deadline.reason, r.deadline.missing, r.correction, r.record.verdicts.deadline]);
      assert.doesNotMatch(everything, later, label + ": nothing from after March 6 may appear");
      assert.doesNotMatch(everything, /Supported as of/, label);
      assert.match(r.deadline.missing[0], new RegExp("lists " + county + " County"), label);
    }
  }
  const buncombe = await run({asOf: "2025-03-06", county: "Buncombe"}), wake = await run({asOf: "2025-03-06", county: "Wake"});
  same(buncombe.deadline.status, wake.deadline.status);
  same(buncombe.deadline.programDate, wake.deadline.programDate);
  same(buncombe.deadline.reason.replace("Buncombe", "Wake"), wake.deadline.reason);   // no county gets better treatment
});

test("R-county Buncombe stays supported after the March 7 extension, Wake stays unverified, wrong-program checks hold", async () => {
  const run = changes => V.assess(withInputs(changes), {SQL});
  for (const asOf of ["2025-03-10", "2025-03-12"]) for (const packet of ["full", "mixed"]) {
    const label = asOf + " / " + packet;
    const ok = await run({asOf, packet, county: "Buncombe", claimed: "2025-04-07"});
    assert.equal(ok.deadline.title, "Supported as of " + Deadline.displayDate(asOf), "[R-county] Buncombe is listed in the March 7 extension: " + label);
    assert.equal(ok.deadline.coverage, "listed", label);
    assert.equal(ok.deadline.programDate.date, "2025-04-07", label);
    assert.equal((await run({asOf, packet, county: "Buncombe", claimed: "2025-03-08"})).deadline.title, "Outdated deadline", label);
    const wake = await run({asOf, packet, county: "Wake", claimed: "2025-04-07"});
    assert.equal(wake.deadline.status, "coverage-unverified", "[R-county] Wake is not listed, so it stays unconfirmed: " + label);
    assert.equal(wake.deadline.coverage, "unlisted", label);
    assert.equal(wake.deadline.programDate.date, "2025-04-07", label);
    assert.match(wake.deadline.reason, /Wake County is not among them/, label);
  }
  for (const county of Deadline.OPTIONS.county) {
    const wrong = await run({asOf: "2025-03-12", packet: "other", county, claimed: "2025-04-07"});
    assert.equal(wrong.deadline.status, "none");
    assert.equal(wrong.deadline.programDate, null);
    assert.match(wrong.deadline.reason, /Public Assistance/);
  }
  const independent = await run({asOf: "2025-03-06", county: "Wake", receiver: "match"});
  assert.equal(independent.intake.title, "Received in this simulation");      // intake is untouched by coverage
});

test("R-county coverage comes from dated notice data, never from a county name", async () => {
  const run = changes => V.assess(withInputs(changes), {SQL});
  const notice = id => Deadline.NOTICES.find(n => n.id === id);
  const saved = {march6: notice("nc-ia-0306").counties, march7: notice("nc-ia-0307").counties};
  try {
    notice("nc-ia-0306").counties = ["Wake"];                 // had the March 6 notice listed Wake, Wake would be supported
    let r = await run({asOf: "2025-03-06", county: "Wake", claimed: "2025-03-08"});
    assert.equal(r.deadline.title, "Supported as of March 6", "[R-county] coverage follows the dated notice data, not the county name");
    r = await run({asOf: "2025-03-06", county: "Buncombe", claimed: "2025-03-08"});    // and Buncombe would get no exception
    assert.equal(r.deadline.status, "coverage-unverified");
    assert.equal(r.deadline.coverage, "unlisted");
    notice("nc-ia-0307").counties = null;                     // had the March 7 notice listed no counties, Buncombe would lose it
    r = await run({asOf: "2025-03-10", county: "Buncombe", claimed: "2025-04-07"});
    assert.equal(r.deadline.status, "coverage-unverified");
    assert.equal(r.deadline.coverage, "not-itemized");
  } finally {
    notice("nc-ia-0306").counties = saved.march6;
    notice("nc-ia-0307").counties = saved.march7;
  }
  assert.equal((await run({asOf: "2025-03-06", county: "Wake"})).deadline.status, "coverage-unverified");
  assert.equal((await run({asOf: "2025-03-10", county: "Buncombe", claimed: "2025-04-07"})).deadline.title, "Supported as of March 10");
});

test("R-agree verdict, correction, export and replay agree on every coverage outcome", async () => {
  const run = changes => V.assess(withInputs(changes), {SQL});
  const seen = {unverified: 0, other: 0};
  for (const asOf of Deadline.OPTIONS.asOf) for (const packet of Deadline.OPTIONS.packet) {
    for (const claimed of Deadline.OPTIONS.claimed) for (const county of Deadline.OPTIONS.county) {
      const label = [asOf, packet, claimed, county].join(" / ");
      const r = await run({asOf, packet, claimed, county, receiver: "match"});
      const record = JSON.parse(JSON.stringify(r.record));           // what a download round-trips to
      const verdict = record.verdicts.deadline, first = record.correction[0].text;
      assert.equal(verdict.title, r.deadline.title, "[R-agree] export matches the displayed verdict: " + label);
      assert.equal(verdict.status, r.deadline.status, label);
      assert.equal(verdict.coverage, r.deadline.coverage, label);
      if (verdict.status === "coverage-unverified") {
        seen.unverified++;
        assert.match(first, /unconfirmed/, label);
        assert.doesNotMatch(JSON.stringify([verdict, first]), /Supported as of|Outdated|Unsupported date/, label);
        assert.ok(verdict.program_date && verdict.program_date.date && verdict.program_date.notice, label);
        assert.equal(verdict.missing.length, 1, label);
      } else {
        seen.other++;
        assert.doesNotMatch(first, /unconfirmed|unverified/, label);
      }
      if (verdict.status === "none") assert.equal(verdict.program_date, null, label);
      const replayed = await V.replay(record, {SQL});
      assert.equal(replayed.ok, true, label + " " + JSON.stringify(replayed.differences));
      same(replayed.recomputed.verdicts.deadline, verdict);
    }
  }
  assert.ok(seen.unverified > 0 && seen.other > 0);
  // A saved file that claims support for an unconfirmed household is exposed by name, even with its checksum refitted.
  const forged = JSON.parse(JSON.stringify((await run({asOf: "2025-03-06", county: "Wake", claimed: "2025-03-08"})).record));
  forged.verdicts.deadline.title = "Supported as of March 6";
  forged.verdicts.deadline.status = "supported";
  forged.correction[0].text = "As of March 6, 2025, the published Individual Assistance deadline for this case was March 8, 2025.";
  const {checksum, engine, ...rest} = forged;
  forged.checksum = Hash.sha256(Hash.canonical(rest));
  const result = await V.replay(forged, {SQL});
  assert.equal(result.ok, false);
  assert.deepStrictEqual(result.differences.map(d => d.field).sort(), ["correction", "verdicts"], "[R-agree] a forged supported verdict is reported by name");
});

/* R7 ----------------------------------------------------------------------------------- */
test("R-independence a receipt cannot change a deadline, and a notice cannot change a receipt", async () => {
  const deadlineParts = r => ({d: r.deadline, ids: r.record.verdicts.deadline});
  for (const asOf of Deadline.OPTIONS.asOf) for (const packet of Deadline.OPTIONS.packet) {
    for (const claimed of Deadline.OPTIONS.claimed) for (const county of Deadline.OPTIONS.county) {
      const runs = [];
      for (const receiver of V.OPTIONS.receiver) for (const wording of V.OPTIONS.wording) {
        runs.push(await V.assess(withInputs({asOf, packet, claimed, county, receiver, wording}), {SQL}));
      }
      for (const r of runs) assert.deepStrictEqual(deadlineParts(r), deadlineParts(runs[0]), "[R-independence] a receipt or wording cannot change a deadline");
    }
  }
  for (const receiver of V.OPTIONS.receiver) {
    const runs = [];
    for (const asOf of Deadline.OPTIONS.asOf) for (const packet of Deadline.OPTIONS.packet) {
      for (const claimed of Deadline.OPTIONS.claimed) for (const county of Deadline.OPTIONS.county) {
        runs.push(await V.assess(withInputs({asOf, packet, claimed, county, receiver}), {SQL}));
      }
    }
    const first = runs[0];
    assert.equal(runs.length, 36);
    for (const r of runs) {
      assert.deepStrictEqual(r.intake, first.intake, "[R-independence] a notice cannot change intake");
      assert.deepStrictEqual(r.record.receipt, first.record.receipt, "[R-independence] a notice cannot change the receipt");
      same(r.record.observed, first.record.observed);
      same(r.applicant, first.applicant);
    }
  }
});

/* R8 ----------------------------------------------------------------------------------- */
test("R-stale only the newest run may render; an older run finishing late is discarded", async () => {
  const gate = V.createRunGate();
  const shown = [];
  const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
  const slow = deferred(), fast = deferred();
  const run = async (label, wait) => { const token = gate.begin(); await wait.promise; if (gate.isCurrent(token)) shown.push(label); };
  const a = run("older", slow), b = run("newer", fast);
  fast.resolve(); await b;
  slow.resolve(); await a;
  assert.deepStrictEqual(shown, ["newer"], "[R-stale] an older run finishing late is discarded");
  const gone = deferred();
  const c = run("invalidated", gone);
  gate.invalidate();
  gone.resolve(); await c;
  same(shown, ["newer"]);
});

/* R9 ----------------------------------------------------------------------------------- */
test("R-replay replay recomputes from fresh storage and exposes every tampered field", async () => {
  const exported = (await V.assess(withInputs({receiver: "match", claimed: "2025-04-07"}), {SQL})).record;
  const saved = JSON.parse(JSON.stringify(exported));                    // exactly what a download round-trips to
  const clean = await V.replay(saved, {SQL});
  assert.equal(clean.ok, true, "[R-replay] an unaltered file replays cleanly: " + JSON.stringify(clean.differences));
  same((await V.replay(saved, {SQL})).recomputed, clean.recomputed);     // deterministic
  const refit = tampered => { const {checksum, engine, ...rest} = tampered; return {...rest, engine, checksum: Hash.sha256(Hash.canonical(rest))}; };
  const fields = result => result.differences.map(d => d.field);
  // Altered receipt reference, checksum left stale and checksum recomputed.
  const badRef = JSON.parse(JSON.stringify(saved)); badRef.receipt.receipt_ref = "SIM-0000000000";
  assert.ok(fields(await V.replay(badRef, {SQL})).includes("receipt"));
  assert.ok(fields(await V.replay(badRef, {SQL})).includes("checksum"));
  const refitRef = refit(badRef);
  assert.deepEqual(fields(await V.replay(refitRef, {SQL})).includes("checksum"), false);
  assert.ok(fields(await V.replay(refitRef, {SQL})).includes("receipt"), "[R-replay] an altered receipt reference is a mismatch even with a refitted checksum");
  // Altered packet fingerprint, snapshot version, verdict text, applicant view, correction.
  for (const [key, edit] of [
    ["case", s => { s.case.scope = "Official application record"; }],
    ["inputs", s => { s.inputs.caseLabel = "A different exercise"; }],
    ["packet_sha256", s => { s.packet_sha256 = "0".repeat(64); }],
    ["snapshot", s => { s.snapshot = "blackout-verify-packet-older"; }],
    ["verdicts", s => { s.verdicts.intake.title = "Submission unconfirmed"; }],
    ["applicant", s => { s.applicant.message = "Your application was approved."; }],
    ["correction", s => { s.correction[0].text = "The filing deadline was March 8."; }],
    ["observed", s => { s.observed.total_rows = 2; }],
  ]) {
    const copy = JSON.parse(JSON.stringify(saved)); edit(copy);
    assert.ok(fields(await V.replay(refit(copy), {SQL})).includes(key), key);
    assert.equal((await V.replay(refit(copy), {SQL})).ok, false, key);
  }
  // Changing the inputs of a saved case changes what fresh storage produces.
  const moved = JSON.parse(JSON.stringify(saved)); moved.inputs.receiver = "draft";
  const movedResult = await V.replay(refit(moved), {SQL});
  assert.equal(movedResult.ok, false);
  assert.ok(fields(movedResult).includes("receipt") && fields(movedResult).includes("verdicts"));
  // Unsupported input, wrong format, and an engine that cannot start never pass.
  const badInput = JSON.parse(JSON.stringify(saved)); badInput.inputs.county = "Mars";
  assert.ok(fields(await V.replay(refit(badInput), {SQL})).includes("inputs"));
  assert.equal((await V.replay({format: "other"}, {SQL})).ok, false);
  assert.equal((await V.replay(null, {SQL})).ok, false);
  assert.equal((await V.replay(saved, {SQL: null})).ok, false);
});

/* Gap closures (PI-retry replay, PI-program fixtures, PI-replay forged snapshot and verdict, PI-stale per input) */
test("R-retry replaying a saved file again and again always finds the same single persisted row", async () => {
  const saved = JSON.parse(JSON.stringify((await V.assess(withInputs({receiver: "match", claimed: "2025-04-07"}), {SQL})).record));
  assert.equal(saved.observed.total_rows, 1);
  const refs = new Set();
  for (let i = 0; i < 6; i++) {
    const replayed = await V.replay(saved, {SQL});
    assert.equal(replayed.ok, true, "replay " + i + " " + JSON.stringify(replayed.differences));
    const seen = replayed.recomputed.observed;
    assert.equal(seen.total_rows, 1, "[R-retry] replay " + i + " finds exactly 1 intake row in total");
    assert.equal(seen.matching_rows, 1, "[R-retry] replay " + i + " finds exactly 1 row for the application");
    assert.deepStrictEqual([seen.retry.created, seen.retry.rows_before, seen.retry.rows_after], [false, 1, 1],
      "[R-retry] the resubmission inside replay " + i + " creates no second row");
    refs.add(replayed.recomputed.receipt.receipt_ref);
  }
  assert.deepStrictEqual([...refs], [saved.receipt.receipt_ref], "[R-retry] every replay reports the saved receipt reference");
  // The same stored bytes, replayed through a resubmission six more times, still hold one row.
  const receiver = Receiver.create(SQL);
  let image = receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption: "after-commit"}).image;
  const first = receiver.inspect(image, {caseId: V.CASE_ID, application: V.APPLICATION}).matching[0].receipt_ref;
  for (let i = 0; i < 6; i++) {
    image = receiver.submit({caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT, interruption: "none", image}).image;
    const seen = receiver.inspect(image, {caseId: V.CASE_ID, application: V.APPLICATION});
    assert.deepStrictEqual([seen.total, seen.matching.length, seen.matching[0].receipt_ref], [1, 1, first],
      "[R-retry] retry " + i + " on the same stored database leaves the same single row");
  }
});

test("R-program both official notice fixtures state April 7, yet the Public Assistance notice cannot establish the household deadline", async () => {
  const notice = id => Deadline.NOTICES.find(n => n.id === id);
  const ia = notice("nc-ia-0307"), pa = notice("nc-pa-0311");
  assert.equal(ia.program, "individual");
  assert.equal(pa.program, "public");
  assert.equal(ia.deadline, "2025-04-07", "[R-program] the March 7 Individual Assistance notice states April 7");
  assert.equal(pa.deadline, "2025-04-07", "[R-program] the March 11 Public Assistance notice also states April 7");
  for (const n of [ia, pa]) assert.ok(n.excerpts.some(text => /April 7, 2025/.test(text)), n.id + " quotes April 7, 2025");
  assert.ok(pa.counties.includes("Buncombe"), "the Public Assistance notice also lists Buncombe");
  for (const county of Deadline.OPTIONS.county) for (const claimed of Deadline.OPTIONS.claimed) {
    const r = await V.assess(withInputs({asOf: "2025-03-12", packet: "other", county, claimed}), {SQL});
    assert.equal(r.deadline.status, "none", "[R-program] April 7 in the Public Assistance notice does not establish the household deadline: " + county + " / " + claimed);
    assert.equal(r.deadline.sources[0].deadline, "2025-04-07");
    assert.equal(r.deadline.sources[0].role, "not-applicable");
    assert.equal(r.deadline.programDate, null);
  }
  // With the Individual Assistance notice present, the household deadline is established by that notice, not the other.
  const mixed = await V.assess(withInputs({asOf: "2025-03-12", packet: "mixed", claimed: "2025-04-07"}), {SQL});
  assert.equal(mixed.deadline.current.id, "nc-ia-0307", "[R-program] the governing notice is the Individual Assistance one");
  assert.equal(mixed.deadline.sources.find(s => s.id === "nc-pa-0311").role, "not-applicable");
});

test("R-replay a forged snapshot and a forged saved verdict are shown as mismatches and are recomputed, never reused", async () => {
  const run = await V.assess(withInputs({receiver: "match", asOf: "2025-03-06", county: "Wake", claimed: "2025-03-08"}), {SQL});
  const original = JSON.parse(JSON.stringify(run.record));
  assert.equal(original.verdicts.deadline.status, "coverage-unverified");
  const refit = s => { const {checksum, engine, ...rest} = s; return {...rest, engine, checksum: Hash.sha256(Hash.canonical(rest))}; };
  const forged = JSON.parse(JSON.stringify(original));
  forged.snapshot = "blackout-verify-packet-forged";
  forged.packet_sha256 = "a".repeat(64);
  forged.verdicts.deadline = {...forged.verdicts.deadline, status: "supported", title: "Supported as of March 6"};
  forged.verdicts.intake.title = "Forged intake verdict";
  const result = await V.replay(refit(forged), {SQL});       // checksum refitted: only a fresh recomputation can catch it
  const fields = result.differences.map(d => d.field);
  assert.equal(result.ok, false, "[R-replay] a forged snapshot and verdict never replay as a match");
  for (const name of ["snapshot", "packet_sha256", "verdicts"]) assert.ok(fields.includes(name), "[R-replay] the mismatch names " + name);
  assert.equal(fields.includes("checksum"), false);
  assert.equal(result.recomputed.snapshot, Deadline.SNAPSHOT, "[R-replay] the snapshot comes from the fresh run");
  assert.equal(result.recomputed.packet_sha256, Deadline.packetFingerprint(), "[R-replay] the packet fingerprint comes from the fresh run");
  assert.deepStrictEqual(result.recomputed.verdicts, original.verdicts, "[R-replay] the verdict is recomputed, not the forged one");
  assert.notDeepStrictEqual(result.recomputed.verdicts, forged.verdicts);
  const verdictDiff = result.differences.find(d => d.field === "verdicts");
  assert.equal(verdictDiff.saved.deadline.title, "Supported as of March 6");
  assert.equal(verdictDiff.recomputed.deadline.title, "Coverage unverified", "[R-replay] the mismatch reports the fresh verdict beside the forged one");
  // Each forged piece alone is also caught.
  for (const [name, edit] of [["snapshot", s => { s.snapshot = "blackout-verify-packet-older"; }],
    ["packet_sha256", s => { s.packet_sha256 = "b".repeat(64); }],
    ["verdicts", s => { s.verdicts.deadline.title = "Supported as of March 6"; }]]) {
    const one = JSON.parse(JSON.stringify(original)); edit(one);
    const single = await V.replay(refit(one), {SQL});
    assert.deepStrictEqual(single.differences.map(d => d.field), [name], "[R-replay] only the forged " + name + " is reported");
  }
});

/* R10 / guards ------------------------------------------------------------------------- */
test("R-scope the dropdown fixture is gone and the scope labels are present", async () => {
  const source = fs.readFileSync(path.join(__dirname, "verify.js"), "utf8");
  assert.doesNotMatch(source, /illustrative fixtures|SIM-R44|samples\s*=/, "[R-scope] no dropdown fixture stands in for a receipt");
  const html = fs.readFileSync(path.join(__dirname, "verify.html"), "utf8");
  assert.equal((html.match(/<summary/g) || []).length, 1, "[R-compat] the original check script clicks the only <summary>");
  for (const id of ["day", "receipt", "claim", "packet", "check", "deadline-title", "intake-title", "replay", "reset", "download"]) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.match(html, /Fictional applicant/);
  assert.match(V.SCOPE, /Historical exercise.*Fictional applicant.*Browser-local/);
});

test("validation: unsupported options and applications are refused", async () => {
  for (const changes of [{county: "Mars"}, {asOf: "2025-04-01"}, {receiver: "magic"}, {wording: "granted"}, {application: "DEMO-018"}, {caseId: "X"}]) {
    await assert.rejects(V.assess(withInputs(changes), {SQL}), RangeError);
  }
});

test("hash: pure SHA-256 matches Node crypto on edge lengths and Unicode", async () => {
  const strings = ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(63), "a".repeat(64), "a".repeat(119), "a".repeat(1000), "ñandú ✓ 日本語 🧾"];
  for (const text of strings) assert.equal(Hash.sha256(text), crypto.createHash("sha256").update(text).digest("hex"), text.slice(0, 12));
  for (let length = 0; length <= 130; length++) {
    const bytes = Uint8Array.from({length}, (_, i) => (i * 37 + length * 11) & 255);
    assert.equal(Hash.sha256(bytes), crypto.createHash("sha256").update(bytes).digest("hex"), "length " + length);
  }
  assert.equal(Hash.canonical({b: 1, a: [2, {d: 4, c: 3}]}), Hash.canonical({a: [2, {c: 3, d: 4}], b: 1}));
});

(async () => {
  SQL = await initSqlJs();
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log("PASS  " + name); }
    catch (error) { failed++; console.log("FAIL  " + name + "\n      " + String(error.stack || error).split("\n").slice(0, 8).join("\n      ")); }
  }
  console.log("\n" + (tests.length - failed) + " passed, " + failed + " failed, " + tests.length + " total");
  process.exitCode = failed ? 1 : 0;
})();

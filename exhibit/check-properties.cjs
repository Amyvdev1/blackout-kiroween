"use strict";
/*
 * Property-based checks of the core invariants, from .kiro/specs/invariant-properties/requirements.md
 * (PBT-independence, PBT-retry, PBT-replay, PBT-approval). Node only, no dependency beyond the vendored sql.js.
 *
 *   node exhibit/check-properties.cjs [--seed N] [--cases N] [--only PBT-retry]
 *
 * Every case comes from a seeded generator, so a failure reproduces with the printed seed. On a failure the case is
 * shrunk (one input reset to its first supported value, or one operation deleted, at a time) and printed.
 */
const assert = require("node:assert/strict");
const initSqlJs = require("./vendor/sql-asm.js");
const V = require("./verify-case.js");
const {Hash, Receiver} = V;

const DEFAULT_SEED = 20261203;
const DEFAULT_CASES = 300;
const MAX_SHRINK_STEPS = 200;

function option(name) {
  const at = process.argv.indexOf("--" + name);
  return at < 0 ? null : process.argv[at + 1];
}
function number(name, fallback) {
  const raw = option(name);
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || (name === "cases" && value < 1)) {
    console.error("--" + name + " needs a " + (name === "cases" ? "positive" : "non-negative") + " integer");
    process.exit(2);
  }
  return value;
}
const SEED = number("seed", DEFAULT_SEED);
const CASES = number("cases", DEFAULT_CASES);
const ONLY = option("only");

// 32-bit seeded generator (mulberry32).
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

const KEYS = ["asOf", "claimed", "packet", "county", "receiver", "wording"];
const BASE = Object.fromEntries(KEYS.map(key => [key, V.OPTIONS[key][0]]));
const full = inputs => ({...inputs, application: V.APPLICATION, caseId: V.CASE_ID});
const randomInputs = rng => Object.fromEntries(KEYS.map(key => [key, pick(rng, V.OPTIONS[key])]));
const NOTICE_KEYS = ["asOf", "packet", "county", "claimed"];
const copy = value => JSON.parse(JSON.stringify(value));
const refit = saved => {
  const {checksum, engine, ...rest} = saved;
  return {...rest, engine, checksum: Hash.sha256(Hash.canonical(rest))};
};

// Candidates that reset one input of the named case members to its first supported value.
function resetCandidates(c, members) {
  const out = [];
  for (const member of members) for (const key of KEYS) {
    if (c[member][key] !== BASE[key]) out.push({...c, [member]: {...c[member], [key]: BASE[key]}});
  }
  return out;
}

const PROPERTIES = [
  {
    id: "PBT-independence",
    generate: rng => ({a: randomInputs(rng), b: randomInputs(rng)}),
    candidates: c => resetCandidates(c, ["a", "b"]),
    async check(SQL, {a, b}) {
      const base = await V.assess(full(a), {SQL});
      const otherReceiver = await V.assess(full({...a, receiver: b.receiver}), {SQL});
      assert.deepStrictEqual(otherReceiver.deadline, base.deadline,
        "[PBT-independence] a different receipt or interruption point changed the deadline verdict");
      assert.deepStrictEqual(otherReceiver.record.verdicts.deadline, base.record.verdicts.deadline,
        "[PBT-independence] a different receipt or interruption point changed the exported deadline verdict");
      const otherNotice = await V.assess(full({...a, ...Object.fromEntries(NOTICE_KEYS.map(key => [key, b[key]]))}), {SQL});
      assert.deepStrictEqual(otherNotice.intake, base.intake,
        "[PBT-independence] different notice inputs changed the intake verdict");
      assert.deepStrictEqual(otherNotice.record.receipt, base.record.receipt,
        "[PBT-independence] different notice inputs changed the receipt");
    },
  },
  {
    id: "PBT-retry",
    generate(rng) {
      const length = 1 + Math.floor(rng() * 20);
      const ops = [];
      for (let i = 0; i < length; i++) {
        ops.push(rng() < 0.25 ? {op: "replay"} : {op: "submit", interruption: pick(rng, ["none", "before-commit", "after-commit"])});
      }
      return {ops};
    },
    candidates: c => c.ops.length < 2 ? [] : c.ops.map((_, at) => ({ops: c.ops.filter((__, i) => i !== at)})),
    async check(SQL, {ops}) {
      const receiver = Receiver.create(SQL);
      const where = {caseId: V.CASE_ID, application: V.APPLICATION};
      const expected = Receiver.receiptRef(V.CASE_ID, V.APPLICATION, Receiver.draftFingerprint(V.DRAFT));
      const saved = copy((await V.assess(full({...BASE, receiver: "match"}), {SQL})).record);
      let image = null, ref = null;
      const seeRef = (row, label) => {
        if (ref === null) ref = row.receipt_ref;
        assert.equal(row.receipt_ref, ref, "[PBT-retry] the receipt reference changed " + label);
        assert.equal(row.receipt_ref, expected, "[PBT-retry] the receipt reference is not the one derived from the case and draft " + label);
      };
      for (const [index, step] of ops.entries()) {
        const label = "after operation " + (index + 1) + " (" + step.op + (step.interruption ? ", " + step.interruption : "") + ")";
        if (step.op === "submit") {
          image = receiver.submit({...where, draft: V.DRAFT, interruption: step.interruption, image}).image;
        } else {
          const replayed = await V.replay(saved, {SQL});
          assert.equal(replayed.ok, true, "[PBT-retry] a replay of an unaltered record failed " + label);
          const seen = replayed.recomputed.observed;
          assert.ok(seen.total_rows <= 1 && seen.matching_rows <= 1, "[PBT-retry] a replay's fresh database held more than one row " + label);
          assert.ok(seen.retry.rows_after <= 1 && seen.retry.matching_after <= 1, "[PBT-retry] a replay's resubmission created a second row " + label);
          seeRef(replayed.recomputed.receipt, "inside a replay " + label);
        }
        if (image) {
          const seen = receiver.inspect(image, where);
          assert.ok(seen.available, "[PBT-retry] the stored database could not be read " + label);
          assert.ok(seen.total <= 1, "[PBT-retry] the receiver holds " + seen.total + " intake rows " + label);
          assert.ok(seen.matching.length <= 1, "[PBT-retry] the receiver holds " + seen.matching.length + " rows for the application " + label);
          if (seen.matching.length) seeRef(seen.matching[0], label);
        }
      }
    },
  },
  {
    id: "PBT-replay",
    FIELDS: ["snapshot", "packet_sha256", "receipt", "observed", "verdicts", "correction"],
    generate(rng) { return {inputs: randomInputs(rng), field: pick(rng, this.FIELDS)}; },
    candidates: c => resetCandidates(c, ["inputs"]),
    async check(SQL, {inputs, field}) {
      const original = copy((await V.assess(full(inputs), {SQL})).record);
      const clean = await V.replay(original, {SQL});
      assert.equal(clean.ok, true, "[PBT-replay] an unaltered record did not replay cleanly");
      const forged = copy(original);
      if (field === "snapshot") forged.snapshot = original.snapshot + "-forged";
      else if (field === "packet_sha256") forged.packet_sha256 = original.packet_sha256[0] === "f" ? "0".repeat(64) : "f".repeat(64);
      else if (field === "receipt") {
        forged.receipt = original.receipt
          ? {...original.receipt, receipt_ref: original.receipt.receipt_ref === "SIM-0000000000" ? "SIM-FFFFFFFFFF" : "SIM-0000000000"}
          : {case_id: V.CASE_ID, application_id: V.APPLICATION, draft_sha256: "0".repeat(64), receipt_ref: "SIM-0000000000"};
      } else if (field === "observed") forged.observed = {...original.observed, forged: true};
      else if (field === "verdicts") forged.verdicts.deadline.title = original.verdicts.deadline.title + " (forged)";
      else if (field === "correction") forged.correction[0].text = original.correction[0].text + " (forged)";
      assert.notDeepStrictEqual(Hash.canonical(forged[field]), Hash.canonical(original[field]), "[PBT-replay] the generator did not change " + field);
      const result = await V.replay(refit(forged), {SQL});
      assert.equal(result.ok, false, "[PBT-replay] an edited " + field + " replayed as a match");
      assert.deepStrictEqual(result.differences.map(d => d.field), [field],
        "[PBT-replay] the mismatch does not name exactly the edited field " + field);
      assert.deepStrictEqual(result.recomputed.verdicts, original.verdicts,
        "[PBT-replay] the replay did not return the freshly recomputed verdicts after editing " + field);
      if (field === "verdicts") {
        assert.deepStrictEqual(result.differences[0].recomputed, original.verdicts,
          "[PBT-replay] the verdicts difference does not show the fresh verdict");
        assert.deepStrictEqual(result.differences[0].saved, forged.verdicts,
          "[PBT-replay] the verdicts difference does not show the forged verdict beside the fresh one");
      }
    },
  },
  {
    id: "PBT-approval",
    generate: rng => ({inputs: randomInputs(rng)}),
    candidates: c => resetCandidates(c, ["inputs"]),
    async check(SQL, {inputs}) {
      const received = await V.assess(full({...inputs, wording: "received"}), {SQL});
      const approved = await V.assess(full({...inputs, wording: "approved"}), {SQL});
      assert.deepStrictEqual(approved.deadline, received.deadline, "[PBT-approval] the wording changed the deadline verdict");
      assert.deepStrictEqual(approved.intake, received.intake, "[PBT-approval] the wording changed the intake verdict");
      assert.equal(approved.approval.status, "unconfirmed", "[PBT-approval] approval was not reported as unconfirmed");
      assert.ok(approved.approval.missing.length > 0, "[PBT-approval] the missing decision was not named");
    },
  },
];

async function holds(property, SQL, c) {
  try { await property.check(SQL, c); return null; } catch (error) { return error; }
}
async function shrink(property, SQL, c) {
  for (let steps = 0; steps < MAX_SHRINK_STEPS;) {
    let smaller = null;
    for (const candidate of property.candidates(c)) {
      steps++;
      if (await holds(property, SQL, candidate)) { smaller = candidate; break; }
      if (steps >= MAX_SHRINK_STEPS) break;
    }
    if (!smaller) break;
    c = smaller;
  }
  return c;
}

(async () => {
  const SQL = await initSqlJs();
  const chosen = PROPERTIES.filter(property => !ONLY || property.id === ONLY);
  if (!chosen.length) { console.error("No property named " + ONLY + ". Known: " + PROPERTIES.map(p => p.id).join(", ")); process.exit(2); }
  let failed = 0;
  for (const property of chosen) {
    const index = PROPERTIES.indexOf(property);
    const rng = mulberry32(SEED + 7919 * (index + 1));
    let done = 0, failure = null;
    for (; done < CASES; done++) {
      const generated = property.generate(rng);
      const error = await holds(property, SQL, generated);
      if (error) { failure = {generated, error}; break; }
    }
    if (!failure) { console.log("PASS  " + property.id + ": " + CASES + " cases (seed " + SEED + ")"); continue; }
    failed++;
    const small = await shrink(property, SQL, failure.generated);
    const final = await holds(property, SQL, small);
    console.log("FAIL  " + property.id + " at case " + (done + 1) + " of " + CASES + " (seed " + SEED + ")");
    console.log("      " + String(final.message).split("\n")[0]);
    console.log("      original input: " + JSON.stringify(failure.generated));
    console.log("      shrunk input:   " + JSON.stringify(small));
    console.log("      reproduce:      node exhibit/check-properties.cjs --seed " + SEED + " --cases " + CASES + " --only " + property.id);
  }
  console.log("\n" + (failed ? "PROPERTIES FAIL: " + failed + " of " + chosen.length + " properties failed"
    : "PROPERTIES PASS: " + chosen.length + " properties, " + CASES + " cases each, seed " + SEED));
  process.exitCode = failed ? 1 : 0;
})();

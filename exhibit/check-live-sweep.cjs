// Run with Node. Use --write to refresh sweep-results.json, or --case N to replay one case.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
global.window = { initSqlJs: require("./vendor/sql-asm.js") };
require("./live-engine.js");

const total = 5000;
const seed = "blackout-sqlite-variation-v1";
const outputFile = path.join(__dirname, "sweep-results.json");
// The independent fixture contract enumerates every distinct queue/receiver combination.
const matrix = [
  ["earlier", false, "rejected", ["C", "A"]],
  ["paused",  false, "incomplete", []],
  ["later",   false, "accepted", ["A", "P"]],
  ["earlier", true,  "rejected", ["C"]],
  ["paused",  true,  "rejected", ["C"]],
  ["later",   true,  "rejected", ["C"]],
];
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
// Git may check out JavaScript with CRLF on Windows. Fingerprint the same source text on every OS.
const sourceHash = filename => sha256(fs.readFileSync(path.join(__dirname,filename),"utf8").replace(/\r\n/g,"\n"));

function inputFor(index) {
  const [plan, alreadyDelivered] = matrix[index % matrix.length];
  const round = Math.floor(index / matrix.length);
  const bytes = createHash("sha256").update(seed + ":" + index).digest();
  const hex = bytes.toString("hex");
  let id = "B_" + index.toString(36).toUpperCase() + "-" + hex.slice(0, 12);
  if (round === 0) id = "aZ9_-0"[index];
  if (round === 1) id = (id + hex).slice(0, 40);
  const boundaries = [1, 100000000, 2, 99999999];
  const amountCents = round < boundaries.length ? boundaries[round] : 1 + bytes.readUInt32BE(0) % 100000000;
  return { id, amountCents, plan, alreadyDelivered };
}

function expectedFor(input) {
  const [, , status, suffixes] = matrix.find(([plan, delivered]) =>
    plan === input.plan && delivered === input.alreadyDelivered);
  const reopened = status === "accepted";
  return {
    status, plan:input.plan, cancelledId:input.id + "-C", authorizedId:input.id + "-A", probeId:input.id + "-P",
    receipts:suffixes.map(suffix => ({id:input.id + "-" + suffix, amountCents:input.amountCents})),
    receiptCount:suffixes.length, cancelledCount:Number(suffixes.includes("C")),
    authorizedCount:Number(suffixes.includes("A")), probeCount:Number(suffixes.includes("P")),
    reopened, restartCounts:reopened ? [0, 1, 1, 1] : [],
  };
}

function verify(input, actual, sqliteVersion) {
  const expected = expectedFor(input);
  for (const [field, value] of Object.entries(expected)) assert.deepEqual(actual[field], value, field);
  assert.equal(actual.sqliteVersion, sqliteVersion, "sqliteVersion");
}

async function controls(sqliteVersion) {
  const base = {id:"CONTROL", amountCents:8765, plan:"later", alreadyDelivered:false};
  const invalid = [
    {id:""}, {id:"X".repeat(41)}, {id:"space here"}, {id:"café"}, {id:"A\n"},
    {amountCents:0}, {amountCents:100000001}, {amountCents:1.01}, {amountCents:"10"},
    {plan:"unknown"}, {alreadyDelivered:1},
  ];
  for (const change of invalid) {
    await assert.rejects(window.BlackoutLive.run({...base,...change}), undefined, JSON.stringify(change));
  }
  const sound = await window.BlackoutLive.run(base);
  verify(base, sound, sqliteVersion);
  const damaged = {
    "wrong decision": actual => {actual.status = "rejected";},
    "changed receipt ID": actual => {actual.receipts[0].id = "OTHER-A";},
    "changed amount": actual => {actual.receipts[0].amountCents++;},
    "duplicate receipt": actual => {actual.receipts.push(actual.receipts[0]);},
    "wrong count": actual => {actual.probeCount = 0;},
    "missing reopen": actual => {actual.reopened = false;},
    "retry duplicated": actual => {actual.restartCounts[3] = 2;},
  };
  for (const [name, damage] of Object.entries(damaged)) {
    const actual = structuredClone(sound);
    damage(actual);
    assert.throws(() => verify(base, actual, sqliteVersion), assert.AssertionError, name);
  }
  return {invalidInputsRejected:invalid.length, alteredObservationsDetected:Object.keys(damaged)};
}

async function main(args) {
  const sql = await window.initSqlJs();
  const versionDb = new sql.Database();
  let sqliteVersion;
  try { sqliteVersion = versionDb.exec("SELECT sqlite_version()")[0].values[0][0]; }
  finally { versionDb.close(); }
  const single = args.length === 2 && args[0] === "--case" && /^\d{1,4}$/.test(args[1]) && Number(args[1]) < total;
  const write = args.length === 1 && args[0] === "--write";
  if (args.length && !single && !write) throw new Error("Usage: node exhibit/check-live-sweep.cjs [--write | --case 0..4999]");
  const first = single ? Number(args[1]) : 0;
  const end = single ? first + 1 : total;
  const checks = single ? null : await controls(sqliteVersion);
  const fingerprint = createHash("sha256");
  const inputsSeen = new Set();
  const counts = matrix.map(([plan,alreadyDelivered,status]) => ({plan,alreadyDelivered,status,runs:0}));
  for (let index = first; index < end; index++) {
    const input = inputFor(index);
    let actual;
    try {
      const signature = JSON.stringify(input);
      assert.ok(!inputsSeen.has(signature), "duplicate input");
      inputsSeen.add(signature);
      actual = await window.BlackoutLive.run(input);
      verify(input, actual, sqliteVersion);
    } catch (error) {
      console.error(JSON.stringify({index, seed, input, expected:expectedFor(input), actual, error:error.message}, null, 2));
      throw new Error("Reproduce with node exhibit/check-live-sweep.cjs --case " + index);
    }
    if (single) { console.log(JSON.stringify({index, input, actual}, null, 2)); return; }
    counts[index % matrix.length].runs++;
    fingerprint.update(JSON.stringify([index,input,actual]) + "\n");
  }
  const summary = {
    format:"blackout-browser-engine-sweep-v1", seed, validRuns:total, distinctInputs:inputsSeen.size,
    sqliteVersion, sourceSHA256:sourceHash("live-engine.js"), sqliteBundleSHA256:sourceHash("vendor/sql-asm.js"),
    counts, controls:checks, observedSHA256:fingerprint.digest("hex"),
    scope:"Fresh in-memory SQLite databases in the release browser engine, executed under Node. Six synthetic plan and receiver combinations.",
  };
  const text = JSON.stringify(summary, null, 2) + "\n";
  if (write) fs.writeFileSync(outputFile, text);
  else assert.deepEqual(summary, JSON.parse(fs.readFileSync(outputFile, "utf8")), "checked-in sweep results differ");
  console.log(text.trimEnd());
}

main(process.argv.slice(2)).catch(error => {console.error(error.message); process.exitCode = 1;});

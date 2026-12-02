"use strict";
/*
 * First-day experiment. Same synthetic application ID, same local draft, same
 * visible timeout. The only variable is where the receiver is interrupted:
 * immediately before or immediately after the SQLite COMMIT.
 *
 * Each run is serialized, closed, reopened, and then read twice independently:
 * once through a fresh sql.js connection and once through CPython's sqlite3.
 * Nothing here consults a dropdown, a fixture object or the verifier UI.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const initSqlJs = require("./vendor/sql-asm.js");

const CASE_ID = "CASE-NC-HELENE-BUNCOMBE-0310";
const APPLICATION_ID = "DEMO-017";
const DRAFT = {application: APPLICATION_ID, household: "Fictional household", county: "Buncombe", program: "individual"};
const DRAFT_SHA256 = crypto.createHash("sha256").update(JSON.stringify(DRAFT)).digest("hex");
const SCHEMA = `CREATE TABLE intake (
  case_id TEXT NOT NULL, application_id TEXT NOT NULL, draft_sha256 TEXT NOT NULL,
  PRIMARY KEY (case_id, application_id))`;

class Interrupted extends Error {}

// What the applicant can see. It must not depend on which side of COMMIT failed.
function visibleTimeout() {
  return {draft: "Draft saved", message: "The request timed out. We could not confirm that your application arrived."};
}

function submit(SQL, point) {
  const db = new SQL.Database();
  db.run(SCHEMA);
  let inFlightRows = null;
  let visible = null;
  try {
    db.run("BEGIN");
    db.run("INSERT INTO intake VALUES (?,?,?)", [CASE_ID, APPLICATION_ID, DRAFT_SHA256]);
    inFlightRows = db.exec("SELECT COUNT(*) FROM intake")[0].values[0][0];
    if (point === "before-commit") throw new Interrupted("interrupted before COMMIT");
    db.run("COMMIT");
    if (point === "after-commit") throw new Interrupted("acknowledgment lost after COMMIT");
  } catch (error) {
    if (!(error instanceof Interrupted)) throw error;
    visible = visibleTimeout(error); // no ROLLBACK is issued: a crashed receiver cannot issue one
  }
  const image = db.export(); // closes the connection, then returns the database file bytes
  db.close();
  return {image, inFlightRows, visible};
}

function reopenAndRead(SQL, image) {
  const db = new SQL.Database(image);
  try {
    const match = db.exec("SELECT case_id, application_id, draft_sha256 FROM intake WHERE case_id=? AND application_id=?",
      [CASE_ID, APPLICATION_ID]);
    const total = db.exec("SELECT COUNT(*) FROM intake")[0].values[0][0];
    return {
      total,
      matching: match.length ? match[0].values.map(([case_id, application_id, draft_sha256]) => ({case_id, application_id, draft_sha256})) : [],
      sqlite: db.exec("SELECT sqlite_version()")[0].values[0][0],
    };
  } finally {
    db.close();
  }
}

function pythonRead(file) {
  const run = spawnSync("python", [path.join(__dirname, "independent_intake_reader.py"), file, CASE_ID, APPLICATION_ID],
    {encoding: "utf8"});
  if (run.status !== 0) throw new Error("independent reader failed: " + run.stderr);
  return JSON.parse(run.stdout);
}

(async () => {
  const SQL = await initSqlJs();
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "blackout-intake-experiment-"));
  const expected = {case_id: CASE_ID, application_id: APPLICATION_ID, draft_sha256: DRAFT_SHA256};
  const results = {};
  for (const point of ["before-commit", "after-commit"]) {
    const run = submit(SQL, point);
    const file = path.join(workdir, point + ".sqlite");
    fs.writeFileSync(file, run.image);
    results[point] = {
      applicantSees: run.visible,
      rowsInsideOpenTransaction: run.inFlightRows,
      imageSha256: crypto.createHash("sha256").update(run.image).digest("hex"),
      reopenedSqlJs: reopenAndRead(SQL, run.image),
      independentPython: pythonRead(file),
      file,
    };
  }
  const before = results["before-commit"], after = results["after-commit"];

  console.log("command: node exhibit/experiment-intake-boundary.cjs");
  console.log("case_id:", CASE_ID, " application_id:", APPLICATION_ID);
  console.log("draft_sha256:", DRAFT_SHA256);
  for (const point of ["before-commit", "after-commit"]) {
    const r = results[point];
    console.log("\n== interruption " + point + " ==");
    console.log("applicant sees          :", JSON.stringify(r.applicantSees));
    console.log("rows inside open txn    :", r.rowsInsideOpenTransaction);
    console.log("sql.js reopened  total  :", r.reopenedSqlJs.total, " matching:", JSON.stringify(r.reopenedSqlJs.matching));
    console.log("python reader    total  :", r.independentPython.total_intake_rows, " matching:", JSON.stringify(r.independentPython.matching_rows));
    console.log("python integrity/header :", r.independentPython.integrity_check, "/", r.independentPython.file_header_ok, "/", r.independentPython.reader);
    console.log("serialized image sha256 :", r.imageSha256);
  }

  // Compare by value, not by key order: the two readers serialize keys differently.
  const same = (a, b) => { try { assert.deepStrictEqual(a, b); return true; } catch { return false; } };
  const checks = {
    "applicant-visible outcome identical in both runs": JSON.stringify(before.applicantSees) === JSON.stringify(after.applicantSees),
    "row existed inside the transaction before the interruption": before.rowsInsideOpenTransaction === 1 && after.rowsInsideOpenTransaction === 1,
    "before COMMIT: no matching row after close/reopen (sql.js)": before.reopenedSqlJs.matching.length === 0 && before.reopenedSqlJs.total === 0,
    "before COMMIT: no matching row (independent python reader)": before.independentPython.matching_rows.length === 0 && before.independentPython.total_intake_rows === 0,
    "after COMMIT: exactly the expected row after close/reopen (sql.js)": same(after.reopenedSqlJs.matching, [expected]) && after.reopenedSqlJs.total === 1,
    "after COMMIT: exactly the expected row (independent python reader)": same(after.independentPython.matching_rows, [expected]) && after.independentPython.total_intake_rows === 1,
    "both serialized files pass python integrity_check": before.independentPython.integrity_check === "ok" && after.independentPython.integrity_check === "ok",
    "the two serialized databases genuinely differ": before.imageSha256 !== after.imageSha256,
  };
  console.log("");
  let failed = 0;
  for (const [name, ok] of Object.entries(checks)) {
    console.log((ok ? "PASS  " : "FAIL  ") + name);
    if (!ok) failed++;
  }
  console.log("\nartifacts kept in:", workdir);
  console.log(failed === 0 ? "EXPERIMENT PASS" : "EXPERIMENT FAIL (" + failed + " checks)");
  process.exitCode = failed === 0 ? 0 : 1;
})().catch(error => { console.error("EXPERIMENT COULD NOT RUN:", error); process.exitCode = 2; });

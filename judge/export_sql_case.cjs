"use strict";

// Produce the same receiver image and replay format used by the browser.
// The independent reader and the database assertions live in sql_baseline.py.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const V = require("../exhibit/verify-case.js");
const initSql = require("../exhibit/vendor/sql-asm.js");

async function main(directory) {
  const SQL = await initSql();
  const receiver = V.Receiver.create(SQL);
  const submission = { caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT };
  fs.writeFileSync(path.join(directory, "draft.json"), JSON.stringify(V.DRAFT));

  for (const [name, state] of [["before-commit", "draft"], ["after-commit", "match"]]) {
    const built = receiver.submit({ ...submission, interruption: name });
    const inputs = { caseId: V.CASE_ID, application: V.APPLICATION, asOf: "2025-03-10",
      claimed: "2025-04-07", packet: "full", county: "Wake", receiver: state, wording: "approved" };
    const { record } = await V.assess(inputs, { SQL });
    assert.deepEqual(built.applicant, record.applicant);
    fs.writeFileSync(path.join(directory, name + ".sqlite"), built.image);
    const replayPath = path.join(directory, name + ".json");
    fs.writeFileSync(replayPath, JSON.stringify(record, null, 2));
    const replay = await V.replay(JSON.parse(fs.readFileSync(replayPath, "utf8")), { SQL });
    assert.equal(replay.ok, true, JSON.stringify(replay.differences));
  }
}

main(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });

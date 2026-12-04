"use strict";
const assert = require("node:assert/strict");
const initialize = require("../../exhibit/vendor/sql-asm.js");
const V = require("../../exhibit/verify-case.js");
const fixture = require("./held-out.json");

async function main() {
  const SQL = await initialize();
  const db = new SQL.Database();
  let image;
  try {
    db.run(V.Receiver.SCHEMA);
    for (const row of fixture.intake) db.run("INSERT INTO intake VALUES (?,?,?,?)", row);
    for (const row of fixture.decision) db.run("INSERT INTO decision VALUES (?,?,?)", row);
    image = db.export();
  } finally {
    db.close();
  }
  const receiver = V.Receiver.create(SQL);
  for (const [id, caseId, application, fingerprint, intakeCode, awardStatus] of fixture.lookups) {
    const rows = receiver.inspect(image, {caseId, application});
    const intake = V.intakeVerdict(rows, fingerprint);
    const award = V.approvalVerdict(rows, "approved");
    const guidance = [intake.title, intake.reason, award.title, award.reason, ...award.missing].join(" ");
    console.log(id, guidance);
    try {
      assert.equal(intake.code, intakeCode);
      assert.equal(award.status, awardStatus);
      if (id === "L1") assert.match(guidance, /Approval recorded/i);
      if (id === "L2") assert.match(guidance, /denied/i);
      if (id === "L3") {
        assert.match(intake.reason, /different draft/i);
        assert.match(award.reason, /cannot.*(tie|link|attribute|establish).*draft|does not identify.*draft/i);
      }
      if (id === "L4") {
        assert.match(intake.reason, /no committed receiver row/i);
        assert.match(award.reason, /no decision/i);
        assert.ok(award.missing.some(item => item.includes(application)), "Name the queried application in the next step");
        assert.doesNotMatch(guidance, /C-41|R-5d20|DEMO-017|never arrived|was denied/i);
      }
      console.log(id, "PASS");
    } catch (error) {
      console.error(id, "FAIL:", error.message);
      process.exitCode = 1;
    }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

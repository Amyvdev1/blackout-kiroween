"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const exhibit = path.resolve(__dirname, "../../exhibit");
const verify = require(path.join(exhibit, "verify-case.js"));
const init = require(path.join(exhibit, "vendor/sql-asm.js"));

async function run() {
  const SQL = await init();
  const rows = [];
  let applicant;
  for (const county of ["Buncombe", "Wake"]) {
    for (const receiver of ["draft", "match"]) {
      for (const wording of ["received", "approved"]) {
        const inputs = {county, receiver, wording, asOf:"2025-03-10", claimed:"2025-04-07",
          packet:"full", application:verify.APPLICATION, caseId:verify.CASE_ID};
        const {record} = await verify.assess(inputs, {SQL});
        const {deadline, intake, approval} = record.verdicts;
        if (!applicant) applicant = record.applicant;
        assert.deepEqual(record.applicant, applicant);
        assert.equal(deadline.status, county === "Wake" ? "coverage-unverified" : "supported");
        assert.equal(deadline.program_date.date, inputs.claimed);
        assert.equal(record.observed.matching_rows, Number(receiver === "match"));
        assert.equal(intake.status, receiver === "match" ? "received" : "unconfirmed");
        assert.equal(approval.status, wording === "approved" ? "unconfirmed" : "not-claimed");
        assert.equal(record.observed.decision_rows, 0);
        rows.push({county, receiver, wording, deadline:deadline.status, matchingRows:record.observed.matching_rows,
          intake:intake.status, approval:approval.status, receipt:record.receipt?.receipt_ref ?? null});
      }
    }
  }
  const output = {scope:"Historical notices and a fictional applicant. Controlled local simulation.", applicant, rows};
  fs.writeFileSync(path.join(__dirname,"eight-cases.json"), JSON.stringify(output,null,2));
  console.table(rows);
}
run().catch(e => { console.error(e); process.exitCode=1; });

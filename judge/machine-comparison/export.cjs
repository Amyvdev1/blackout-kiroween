"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const V = require("../../exhibit/verify-case.js");
const initSql = require("../../exhibit/vendor/sql-asm.js");

function exportMatrix(directory, receiver, target) {
  const dir = path.join(directory, "matrix");
  fs.mkdirSync(dir);
  const seed = receiver.submit({ ...target, application: V.OTHER_APPLICATION, draft: V.OTHER_DRAFT });
  const decisions = [
    ["none", null, null], ["other-approved", V.OTHER_APPLICATION, "approved"],
    ["other-denied", V.OTHER_APPLICATION, "denied"], ["self-approved", V.APPLICATION, "approved"],
    ["self-denied", V.APPLICATION, "denied"],
  ];
  const runs = [];
  for (const timing of ["before-commit", "after-commit"]) {
    const attempt = receiver.submit({ ...target, draft: V.DRAFT, interruption: timing, image: seed.image });
    for (const [decision, application, outcome] of decisions) {
      // An award cannot legitimately precede this application's only intake in this exercise.
      if (application === target.application && timing === "before-commit") continue;
      const image = outcome ? receiver.decide(attempt.image, { ...target, application, outcome }) : attempt.image;
      const name = timing + "-" + decision + ".sqlite";
      fs.writeFileSync(path.join(dir, name), image);
      const observation = receiver.inspect(image, target);
      assert.equal(observation.available, true);
      for (const county of ["Buncombe", "Wake"]) {
        for (const wording of ["received", "approved"]) {
          const inputs = { ...target, asOf: "2025-03-10", claimed: "2025-04-07", packet: "full", county, wording };
          const deadline = V.Deadline.resolve(inputs);
          const intake = V.intakeVerdict(observation, V.Receiver.draftFingerprint(V.DRAFT));
          const approval = V.approvalVerdict(observation, wording);
          runs.push({ county, wording, timing, decision, name, hash: observation.artifact.sha256,
            deadline: deadline.status, programDate: deadline.programDate.date, intake: intake.status, award: approval.status });
        }
      }
    }
  }
  fs.writeFileSync(path.join(dir, "runs.json"), JSON.stringify({ ...target, other: V.OTHER_APPLICATION, runs }, null, 2));
}

async function exportCases(directory) {
  const SQL = await initSql();
  const receiver = V.Receiver.create(SQL);
  const target = { caseId: V.CASE_ID, application: V.APPLICATION };
  const cases = [
    { name: "base", county: "Buncombe", receiver: "match" },
    { name: "county", county: "Wake", receiver: "match" },
    { name: "timing", county: "Buncombe", receiver: "draft" },
    ...[
      [ "other", V.OTHER_APPLICATION, "approved" ],
      [ "approved", V.APPLICATION, "approved" ],
      [ "denied", V.APPLICATION, "denied" ],
    ].map(([name, application, outcome]) => ({
      name, county: "Buncombe", receiver: "match", decision: { ...target, application, outcome },
    })),
  ];
  const output = [];
  for (const example of cases) {
    const inputs = { ...target, county: example.county, receiver: example.receiver,
      asOf: "2025-03-10", claimed: "2025-04-07", packet: "full", wording: "approved" };
    const { record } = await V.assess(inputs, { SQL });
    assert.equal((await V.replay(record, { SQL })).ok, true);
    const built = receiver.submit({ ...target, draft: V.DRAFT,
      interruption: example.receiver === "match" ? "after-commit" : "before-commit" });
    assert.deepEqual(built.applicant, record.applicant);
    assert.equal(V.Hash.sha256(built.image), record.observed.artifact.sha256);
    const image = example.decision ? receiver.decide(built.image, example.decision) : built.image;
    const observation = receiver.inspect(image, target);
    assert.equal(observation.available, true);
    const intake = V.intakeVerdict(observation, V.Receiver.draftFingerprint(V.DRAFT));
    const approval = V.approvalVerdict(observation, inputs.wording);
    if (!example.decision) {
      assert.equal(intake.status, record.verdicts.intake.status);
      assert.equal(approval.status, record.verdicts.approval.status);
      fs.writeFileSync(path.join(directory, example.name + ".replay.json"), JSON.stringify(record, null, 2));
    }
    fs.writeFileSync(path.join(directory, example.name + ".sqlite"), image);
    output.push({ name: example.name, inputs, applicant: built.applicant,
      hash: observation.artifact.sha256, deadline: record.verdicts.deadline,
      intake: intake.status, approval });
  }
  fs.writeFileSync(path.join(directory, "results.json"), JSON.stringify({ draft: V.DRAFT, cases: output }));
  exportMatrix(directory, receiver, target);
}

exportCases(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });

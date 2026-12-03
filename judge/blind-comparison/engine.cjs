"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../../release/blackout-kiro-intake/exhibit");
const V = require(path.join(root, "verify-case.js"));
const initSql = require(path.join(root, "vendor/sql-asm.js"));

// Fixed, neutral identifiers. Only the facilitator sees the construction settings.
const cases = [
  ["K17", "2025-03-10", "Wake", "full", "match"],
  ["T42", "2025-03-12", "Buncombe", "other", "match"],
  ["M63", "2025-03-10", "Buncombe", "full", "draft"],
  ["F28", "2025-03-06", "Buncombe", "full", "match"],
  ["P54", "2025-03-12", "Buncombe", "mixed", "other"],
  ["J36", "2025-03-10", "Buncombe", "full", "match"],
  ["D81", "2025-03-10", "Wake", "full", "unavailable"],
  ["R95", "2025-03-12", "Buncombe", "mixed", "match"],
];

async function main(mode, folder) {
  assert.ok(["prepare", "assess"].includes(mode));
  const SQL = await initSql();
  const writer = V.Receiver.create(SQL);
  const target = { caseId: V.CASE_ID, application: V.APPLICATION, draft: V.DRAFT };
  const manifest = [];
  for (const [id, asOf, county, packet, receiver] of cases) {
    const file = path.join(folder, id + ".sqlite");
    const inputs = { caseId: V.CASE_ID, application: V.APPLICATION, claimed: "2025-04-07",
      wording: "approved", asOf, county, packet, receiver };
    if (mode === "assess") {
      const { record } = await V.assess(inputs, { SQL });
      const { observed } = record;
      assert.equal(observed.receiver_available, fs.existsSync(file));
      if (observed.receiver_available) {
        const sha = require("node:crypto").createHash("sha256").update(fs.readFileSync(file)).digest("hex");
        assert.equal(observed.artifact.sha256, sha, id + ": receiver image differs");
      }
      assert.equal((await V.replay(record, { SQL })).ok, true, id + ": replay mismatch");
      manifest.push({ id, record });
      continue;
    }
    if (receiver !== "unavailable") {
      const neighbour = receiver === "other" ? writer.submit({ caseId: V.CASE_ID,
        application: V.OTHER_APPLICATION, draft: V.OTHER_DRAFT, interruption: "after-commit" }).image : undefined;
      const run = writer.submit({ ...target, image: neighbour,
        interruption: receiver === "match" ? "after-commit" : "before-commit" });
      assert.deepEqual(run.applicant, V.Receiver.TIMEOUT);
      fs.writeFileSync(file, run.image, { flag: "wx" });
    }
    manifest.push({ id, asOf, county, caseId: V.CASE_ID, application: V.APPLICATION,
      fingerprint: V.Receiver.draftFingerprint(V.DRAFT), message: V.Receiver.TIMEOUT.message,
      notices: V.Deadline.PACKETS[packet].ids.filter(key => V.Deadline.NOTICES.find(n => n.id === key).published <= asOf) });
  }
  process.stdout.write(JSON.stringify(manifest));
}
main(process.argv[2], process.argv[3]).catch(e => { console.error(e); process.exitCode = 1; });


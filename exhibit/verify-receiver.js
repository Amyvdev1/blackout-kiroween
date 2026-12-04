"use strict";
/*
 * Synthetic application receiver backed by a real SQLite database (sql.js).
 * It never sees the notices. Every verdict starts from inspect(): the image is
 * serialized, closed, reopened as a new database and queried for the exact case.
 */
const BlackoutVerifyReceiver = (() => {
  const Hash = typeof module !== "undefined" ? require("./verify-hash.js") : BlackoutVerifyHash;
  const SCHEMA = `
    CREATE TABLE intake (case_id TEXT NOT NULL, application_id TEXT NOT NULL, draft_sha256 TEXT NOT NULL,
      receipt_ref TEXT NOT NULL, PRIMARY KEY (case_id, application_id));
    CREATE TABLE decision (case_id TEXT NOT NULL, application_id TEXT NOT NULL, outcome TEXT NOT NULL,
      PRIMARY KEY (case_id, application_id));`;
  const MAGIC = "SQLite format 3\u0000";
  // The applicant sees the same text whichever side of COMMIT failed.
  const TIMEOUT = Object.freeze({draft:"Draft saved", message:"The request timed out. We could not confirm that your application arrived."});
  const ACKNOWLEDGED = Object.freeze({draft:"Draft saved", message:"The receiver acknowledged the submission."});

  class Interrupted extends Error {}

  const draftFingerprint = draft => Hash.sha256(Hash.canonical(draft));
  const receiptRef = (caseId, application, draftSha256) =>
    "SIM-" + Hash.sha256([caseId, application, draftSha256].join("|")).slice(0, 10).toUpperCase();

  function create(SQL) {
    /* One submission attempt. interruption: "none" | "before-commit" | "after-commit". */
    function submit({caseId, application, draft, interruption = "none", image = null}) {
      if (!["none", "before-commit", "after-commit"].includes(interruption)) throw new RangeError("Unsupported interruption");
      const db = image ? new SQL.Database(image) : new SQL.Database();
      let interrupted = false, created = false;
      try {
        if (!image) db.run(SCHEMA);
        const sha = draftFingerprint(draft);
        db.run("BEGIN");
        db.run("INSERT INTO intake (case_id, application_id, draft_sha256, receipt_ref) VALUES (?,?,?,?) " +
          "ON CONFLICT(case_id, application_id) DO NOTHING", [caseId, application, sha, receiptRef(caseId, application, sha)]);
        created = db.getRowsModified() === 1;
        // A crashed receiver cannot issue ROLLBACK. Closing the connection discards the open transaction.
        if (interruption === "before-commit") throw new Interrupted();
        db.run("COMMIT");
        if (interruption === "after-commit") throw new Interrupted();
      } catch (error) {
        if (!(error instanceof Interrupted)) { db.close(); throw error; }
        interrupted = true;
      }
      const bytes = db.export();   // closes the live connection first, then returns the file bytes
      db.close();
      return {image: bytes, created: interrupted ? null : created, applicant: interrupted ? TIMEOUT : ACKNOWLEDGED, interrupted};
    }

    /* Fresh read. Never reuses the connection that wrote the data. */
    function inspect(image, {caseId, application}) {
      if (!(image instanceof Uint8Array) || image.length < 512) return {available:false, application, reason:"no-database"};
      if (new TextDecoder("latin1").decode(image.subarray(0, 16)) !== MAGIC) return {available:false, application, reason:"not-a-database"};
      let db;
      try {
        db = new SQL.Database(image);
        const rows = sql => { const r = db.exec(sql[0], sql[1]); return r.length ? r[0].values : []; };
        const matching = rows(["SELECT case_id, application_id, draft_sha256, receipt_ref FROM intake WHERE case_id=? AND application_id=?", [caseId, application]])
          .map(([case_id, application_id, draft_sha256, receipt_ref]) => ({case_id, application_id, draft_sha256, receipt_ref}));
        const others = rows(["SELECT application_id FROM intake WHERE case_id=? AND application_id<>? ORDER BY application_id", [caseId, application]]).map(r => r[0]);
        const decisions = rows(["SELECT application_id, outcome FROM decision WHERE case_id=? AND application_id=?", [caseId, application]])
          .map(([application_id, outcome]) => ({application_id, outcome}));
        const total = rows(["SELECT COUNT(*) FROM intake"])[0][0];
        return {available:true, application, total, matching, otherApplications:others, decisions,
          artifact:{bytes:image.length, sha256:Hash.sha256(image)}, sqlite:rows(["SELECT sqlite_version()"])[0][0]};
      } catch (error) {
        return {available:false, application, reason:"unreadable"};
      } finally {
        db?.close();
      }
    }

    /* Simulated program decision. Used by tests to show approval comes from a stored row, never from wording. */
    function decide(image, {caseId, application, outcome}) {
      const db = new SQL.Database(image);
      try {
        db.run("BEGIN");
        db.run("INSERT INTO decision (case_id, application_id, outcome) VALUES (?,?,?)", [caseId, application, outcome]);
        db.run("COMMIT");
        return db.export();
      } finally {
        db.close();
      }
    }

    return {submit, inspect, decide};
  }

  return {SCHEMA, TIMEOUT, ACKNOWLEDGED, draftFingerprint, receiptRef, create};
})();
if (typeof module !== "undefined") module.exports = BlackoutVerifyReceiver;

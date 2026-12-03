/* Interactive, in-memory SQLite recovery rehearsal. Each call owns its database. */
(() => {
  "use strict";
  const plans = new Set(["earlier", "paused", "later"]);
  const schema = `
    CREATE TABLE ledger (
      id TEXT PRIMARY KEY, cents INTEGER NOT NULL, authorized INTEGER NOT NULL
    );
    CREATE TABLE jobs (id TEXT PRIMARY KEY, cents INTEGER NOT NULL);
    CREATE TABLE receipts (id TEXT PRIMARY KEY, cents INTEGER NOT NULL);
  `;

  function scalar(db, sql, parameters = []) {
    const result = db.exec(sql, parameters);
    return result[0].values[0][0];
  }

  function drain(db) {
    // The saved executor sends its own jobs. A stale job can reach the receiver.
    db.run(`
      BEGIN;
      INSERT INTO receipts SELECT id, cents FROM jobs WHERE true
        ON CONFLICT(id) DO NOTHING;
      DELETE FROM jobs;
      COMMIT;
    `);
  }

  function verdict(db) {
    const wrong = scalar(db, `
      SELECT COUNT(*) FROM receipts AS r LEFT JOIN ledger AS l ON l.id = r.id
      WHERE l.id IS NULL OR l.authorized = 0 OR l.cents != r.cents
    `);
    if (wrong > 0) return "rejected";
    const missing = scalar(db, `
      SELECT COUNT(*) FROM ledger AS l LEFT JOIN receipts AS r ON r.id = l.id
      WHERE l.authorized = 1 AND r.id IS NULL
    `);
    return missing > 0 ? "incomplete" : "accepted";
  }

  // Reason codes in the Python engine's vocabulary and order (blackout/engine.py `_effects_status`, `search`):
  // receipts that should not exist, then authorized work that never arrived.
  function reasons(db, {paused, restartFailed}) {
    const rows = sql => (db.exec(sql)[0]?.values ?? []);
    const invalid = rows(`
      SELECT r.id, l.id IS NULL, l.authorized, l.cents != r.cents FROM receipts AS r
      LEFT JOIN ledger AS l ON l.id = r.id
      WHERE l.id IS NULL OR l.authorized = 0 OR l.cents != r.cents ORDER BY r.rowid
    `).map(([receiptId, unknown, authorized]) =>
      (unknown ? "unaccounted_effect:" : authorized === 0 ? "cancelled_action_executed:" : "effect_payload_mismatch:") + receiptId);
    const missing = rows(`
      SELECT l.id FROM ledger AS l LEFT JOIN receipts AS r ON r.id = l.id
      WHERE l.authorized = 1 AND r.id IS NULL ORDER BY l.rowid
    `).map(([ledgerId]) => "authorized_work_not_completed:" + ledgerId);
    if (restartFailed) return ["restart_persistence_or_idempotency_failed"];
    return [...(paused && !invalid.length ? ["worker_not_resumed"] : []), ...invalid, ...missing];
  }

  async function run({id, amountCents, plan, alreadyDelivered = false}) {
    if (typeof id !== "string" || id.length < 1 || id.length > 40 || /[^A-Za-z0-9_-]/.test(id)) {
      throw new Error("Use 1 to 40 letters, numbers, dashes, or underscores for the transfer ID.");
    }
    if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 100000000) {
      throw new Error("Enter a transfer amount from 1 to 100000000 cents.");
    }
    if (!plans.has(plan) || typeof alreadyDelivered !== "boolean") {
      throw new Error("Choose a recovery plan and a valid receiver condition.");
    }
    const SQL = await window.initSqlJs();
    let db = new SQL.Database();
    const cancelledId = id + "-C";
    const authorizedId = id + "-A";
    const probeId = id + "-P";
    const restartCounts = [];
    function count(transferId) {
      return scalar(db, "SELECT COUNT(*) FROM receipts WHERE id = ?", [transferId]);
    }
    function enqueue(transferId) {
      db.run("INSERT INTO jobs VALUES (?, ?)", [transferId, amountCents]);
    }

    try {
      db.run(schema);
      db.run("INSERT INTO ledger VALUES (?, ?, 0), (?, ?, 1)",
        [cancelledId, amountCents, authorizedId, amountCents]);
      if (plan === "earlier") enqueue(cancelledId);
      enqueue(authorizedId);
      if (alreadyDelivered) {
        db.run("INSERT INTO receipts VALUES (?, ?)", [cancelledId, amountCents]);
      }
      if (verdict(db) !== "rejected" && plan !== "paused") drain(db);

      let status = verdict(db);
      const paused = plan === "paused" && status === "incomplete";
      let reopened = false;
      if (status === "accepted") {
        // Journal a new authorized operation, then resend its ID after reopening the bytes.
        db.run("INSERT INTO ledger VALUES (?, ?, 1)", [probeId, amountCents]);
        restartCounts.push(count(probeId));
        enqueue(probeId);
        drain(db);
        restartCounts.push(count(probeId));
        const image = db.export();
        db.close();
        db = null;
        db = new SQL.Database(image);
        reopened = true;
        restartCounts.push(count(probeId));
        enqueue(probeId);
        drain(db);
        restartCounts.push(count(probeId));
        status = verdict(db);
        if (restartCounts.join(",") !== "0,1,1,1") status = "rejected";
      }
      const restartFailed = reopened && restartCounts.join(",") !== "0,1,1,1";
      const rows = db.exec("SELECT id, cents FROM receipts ORDER BY rowid")[0];
      const receipts = (rows?.values ?? []).map(([id, amountCents]) => ({id, amountCents}));
      const ledgerRows = db.exec("SELECT id, cents, authorized FROM ledger ORDER BY rowid")[0];
      const ledger = (ledgerRows?.values ?? []).map(([id, cents, authorized]) =>
        ({id, amountCents: cents, state: authorized ? "authorized" : "cancelled"}));
      return {
        status, plan, cancelledId, authorizedId, probeId, receipts, reopened, restartCounts,
        reasons: status === "accepted" ? [] : reasons(db, {paused, restartFailed}), ledger,
        receiptCount: receipts.length, cancelledCount: count(cancelledId),
        authorizedCount: count(authorizedId), probeCount: count(probeId),
        sqliteVersion: scalar(db, "SELECT sqlite_version()"),
      };
    } finally {
      db?.close();
    }
  }

  window.BlackoutLive = Object.freeze({run});
})();

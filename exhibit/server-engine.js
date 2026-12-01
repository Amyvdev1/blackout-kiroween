/* Rehearse restores against disposable SQLite images. No network service is controlled here. */
(() => {
  "use strict";

  // Approved business record, independent of the backup rows below.
  const contract = Object.freeze({id: "T-47", cents: 9317, payee: "Harbor Studio"});
  const probe = Object.freeze({id: "ACK-47", cents: 125, payee: "Elm Press"});
  const names = new Set(["current", "wrong-payee", "older"]);
  const references = Object.freeze({checkSuite: "server-restore-v1", contractId: "T-47-v1"});

  function settings(input) {
    const {backup, appVersion, minimumPoint} = input;
    const version = String(appVersion), point = String(minimumPoint);
    if (!names.has(backup) || !["1", "2"].includes(version) || !["95", "100"].includes(point)) {
      throw new Error("Choose a listed backup, application version and recovery point.");
    }
    return {backup, appVersion: Number(version), minimumPoint: Number(point)};
  }

  function makeBackup(SQL, name) {
    const db = new SQL.Database();
    try {
      db.run("CREATE TABLE metadata (version INTEGER, checkpoint INTEGER)");
      db.run("INSERT INTO metadata VALUES (2, ?)", [name === "older" ? 90 : 100]);
      db.run("CREATE TABLE transfers (id TEXT PRIMARY KEY, cents INTEGER NOT NULL, payee TEXT NOT NULL)");
      db.run("INSERT INTO transfers VALUES ('T-12', 1800, 'Elm Press')");
      if (name !== "older") {
        db.run("INSERT INTO transfers VALUES ('T-47', 9317, ?)",
          [name === "current" ? "Harbor Studio" : "Harbor Supply"]);
      }
      return db.export();
    } finally { db.close(); }
  }

  async function digest(bytes) {
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  function readTransfer(db, id) {
    return db.exec("SELECT cents, payee FROM transfers WHERE id = ?", [id])[0]?.values[0];
  }

  function trace(db, config) {
    const [[version, point]] = db.exec("SELECT version, checkpoint FROM metadata")[0].values;
    const restored = readTransfer(db, contract.id);
    const checks = [];
    function check(label, expected, observed, pass) {
      checks.push({label, expected: String(expected), observed: String(observed), pass});
    }
    const integrity = db.exec("PRAGMA integrity_check")[0].values[0][0];
    check("Database integrity", "ok", integrity, integrity === "ok");
    check("Application version", config.appVersion, version, config.appVersion === version);
    check("Recovery checkpoint", "At least " + config.minimumPoint, point, point >= config.minimumPoint);
    check("Authorized transfer ID", contract.id, restored ? contract.id : "Missing", Boolean(restored));
    check("Transfer amount (cents)", contract.cents, restored?.[0] ?? "Missing", restored?.[0] === contract.cents);
    check("Payee", contract.payee, restored?.[1] ?? "Missing", restored?.[1] === contract.payee);
    return checks;
  }

  async function create() {
    const SQL = await window.initSqlJs();
    const backups = new Map();
    let generation = 0;
    let active = null;
    function invalidate() {
      generation++;
      active?.db.close();
      active = null;
    }
    function current(runId, requireAcceptance = false) {
      if (!active || active.result.runId !== runId || (requireAcceptance && !active.accepted)) {
        throw new Error("Restore and verify the current configuration before continuing.");
      }
      return active;
    }
    async function check(input) {
      const config = settings(input);
      invalidate();
      const epoch = generation;
      if (!backups.has(config.backup)) backups.set(config.backup, makeBackup(SQL, config.backup));
      const bytes = backups.get(config.backup);
      const fingerprint = await digest(bytes);
      if (epoch !== generation) throw new Error("Configuration changed during verification.");
      const db = new SQL.Database(bytes);
      try {
        const checks = trace(db, config);
        const result = {runId: crypto.randomUUID(), ...config, ...references, digest: fingerprint, checks,
          eligible: checks.every(row => row.pass)};
        active = {result, db, accepted: false, timedOut: false, inspected: false};
        return structuredClone(result);
      } catch (error) { db.close(); throw error; }
    }
    async function accept(runId, input) {
      const state = current(runId);
      const config = settings(input);
      const result = state.result;
      if (config.backup !== result.backup || config.appVersion !== result.appVersion ||
          config.minimumPoint !== result.minimumPoint) {
        invalidate();
        throw new Error("These settings differ from the verified run. Verify them again.");
      }
      if (!result.eligible) throw new Error("Required checks failed. Keep this restore offline.");
      const fingerprint = await digest(state.db.export());
      current(runId);
      if (fingerprint !== result.digest || !trace(state.db, config).every(row => row.pass)) {
        invalidate();
        throw new Error("The restored image changed after verification. Verify it again.");
      }
      state.accepted = true;
      return {runId, ...config, ...references, digest: fingerprint};
    }
    function timeout(runId) {
      const state = current(runId, true);
      if (state.timedOut) throw new Error("Inspect the outstanding operation before starting another.");
      state.db.run("INSERT INTO transfers VALUES (?, ?, ?)", [probe.id, probe.cents, probe.payee]);
      state.timedOut = true;
      return {outcome: "unknown"};
    }
    function inspect(runId, available) {
      const state = current(runId, true);
      if (!state.timedOut) throw new Error("Run the lost-confirmation exercise first.");
      state.inspected = false;
      if (available !== true) return {outcome: "unknown", count: null};
      const row = readTransfer(state.db, probe.id);
      if (row?.[0] !== probe.cents || row?.[1] !== probe.payee) return {outcome: "unknown", count: null};
      state.inspected = true;
      return {outcome: "committed", count: 1};
    }
    function retry(runId) {
      const state = current(runId, true);
      if (!state.inspected) throw new Error("Inspect the persisted receipt before retrying.");
      const reopened = new SQL.Database(state.db.export());
      state.db.close();
      state.db = reopened;
      const row = readTransfer(reopened, probe.id);
      if (row?.[0] !== probe.cents || row?.[1] !== probe.payee) {
        state.inspected = false;
        throw new Error("The persisted receipt changed. Outcome unknown.");
      }
      reopened.run("INSERT INTO transfers VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING",
        [probe.id, probe.cents, probe.payee]);
      const created = reopened.getRowsModified() === 1;
      const count = reopened.exec("SELECT COUNT(*) FROM transfers WHERE id = ?", [probe.id])[0].values[0][0];
      return {count, created};
    }
    return {check, accept, invalidate, timeout, inspect, retry};
  }
  window.BlackoutServer = Object.freeze({create});
})();

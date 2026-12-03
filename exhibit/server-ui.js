"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const backup = byId("server-backup");
  const requestedBackup = new URLSearchParams(location.search).get("backup");
  if (Array.from(backup.options).some(option=>option.value===requestedBackup)) backup.value=requestedBackup;
  const version = byId("server-version");
  const point = byId("server-point");
  const note = byId("server-note");
  const checkButton = byId("server-check");
  const acceptButton = byId("server-accept");
  const status = byId("server-status");
  const available = byId("server-available");
  const probeState = byId("server-probe-state");
  const inspectButton = byId("server-inspect");
  const retryButton = byId("server-retry");
  let engine, current, sequence = 0, tail = Promise.resolve(), phase = "ready";
  const config = () => ({backup:backup.value, appVersion:Number(version.value), minimumPoint:Number(point.value)});
  const sameConfig = (a,b) => a.backup === b.backup && a.appVersion === b.appVersion && a.minimumPoint === b.minimumPoint;
  let settings = config();

  // Serialize access so a superseded restore cannot finish after the newer one.
  function queue(task) {
    tail = tail.then(task).catch(() => {});
  }
  function describeHistory(entry, state) {
    entry.historyState = state;
    const run = entry.run;
    const summary = entry.line.querySelector("summary");
    const source = Array.from(backup.options).find(option => option.value === run.backup).text;
    summary.textContent = state + " · " + source + " · app " + run.appVersion + " · minimum " + run.minimumPoint;
    entry.line.querySelector("p").textContent = "Run " + run.runId + " · Digest " + run.digest +
      " · Check suite " + run.checkSuite + " · Contract " + run.contractId +
      (entry.note ? " · Note: " + entry.note : "");
  }
  function addHistory(run) {
    const item = document.createElement("li");
    const details = document.createElement("details");
    details.append(document.createElement("summary"),document.createElement("p"));
    const table = byId("server-trace").cloneNode(true);
    table.removeAttribute("id");
    table.setAttribute("aria-label","Historical checks for " + run.runId);
    details.append(table);
    item.append(details);
    byId("server-history").prepend(item);
    byId("history-empty").hidden = true;
    const entry = {run, line:details, note:note.value, accepted:false};
    describeHistory(entry,run.eligible ? "Verified" : "Blocked");
    return entry;
  }
  function reset(message) {
    sequence++;
    engine?.invalidate();
    if (current) describeHistory(current,"Stale · previously " + current.historyState.toLowerCase());
    current = null;
    phase = "ready";
    byId("server-evidence").hidden = true;
    byId("server-probe").hidden = true;
    acceptButton.disabled = true;
    checkButton.disabled = false;
    status.textContent = message;
  }
  function changed() {
    const next = config();
    if (sameConfig(settings,next)) return;
    settings = next;
    reset("Settings changed. Restore and verify this configuration.");
  }
  for (const field of [backup,version,point]) {
    field.addEventListener("input",changed);
    field.addEventListener("change",changed);
  }
  note.addEventListener("input",() => {
    if (current) {
      current.note = note.value;
      describeHistory(current,current.historyState);
    }
  });
  function renderTrace(run) {
    const body = byId("server-trace").tBodies[0];
    body.replaceChildren();
    for (const check of run.checks) {
      const row = body.insertRow();
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = check.label;
      row.append(label);
      for (const value of [check.expected,check.observed,check.pass ? "Pass" : "Fail"]) row.insertCell().textContent = value;
    }
    byId("server-run").textContent = "Run " + run.runId + " · Snapshot digest " + run.digest +
      " · Check suite " + run.checkSuite + " · Contract " + run.contractId;
    byId("server-evidence").hidden = false;
  }
  function verifyTrace(run,request) {
    const checks = ["Database integrity","Application version","Recovery checkpoint","Authorized transfer ID","Transfer amount (cents)","Payee"];
    if (!run || typeof run.runId !== "string" || !run.runId || !/^[a-f0-9]{64}$/.test(run.digest) ||
        run.checkSuite !== "server-restore-v1" || run.contractId !== "T-47-v1" ||
        !sameConfig(run,request) || !Array.isArray(run.checks) || run.checks.length !== checks.length ||
        checks.some(label => !run.checks.some(row => row.label === label)) ||
        run.checks.some(check => typeof check.pass !== "boolean" ||
          typeof check.expected !== "string" || typeof check.observed !== "string") ||
        run.eligible !== run.checks.every(check => check.pass)) throw new Error("Incomplete restore evidence");
  }
  byId("server-form").addEventListener("submit",event => {
    event.preventDefault();
    changed();
    reset("Restoring the backup and verifying its contents…");
    const request = config();
    const token = sequence;
    checkButton.disabled = true;
    queue(async () => {
      try {
        if (token !== sequence) return;
        engine ??= await window.BlackoutServer.create();
        if (token !== sequence) return;
        const run = structuredClone(await engine.check({...request}));
        if (token !== sequence) return;
        changed();
        if (token !== sequence) return;
        verifyTrace(run,request);
        renderTrace(run);
        current = addHistory(run);
        acceptButton.disabled = !run.eligible;
        status.textContent = run.eligible ? "Verified. This recovery is eligible for acceptance." : "Blocked. Keep this recovery offline.";
      } catch {
        if (token === sequence) reset("Not verified. The restore did not return complete evidence.");
      } finally {
        if (token === sequence) checkButton.disabled = false;
      }
    });
  });
  acceptButton.addEventListener("click",() => {
    changed();
    if (!current?.run.eligible || current.accepted || acceptButton.disabled) return;
    const token = sequence;
    const run = current.run;
    const request = config();
    acceptButton.disabled = true;
    status.textContent = "Checking this snapshot again before acceptance…";
    queue(async () => {
      try {
        if (token !== sequence) return;
        const accepted = await engine.accept(run.runId,{...request});
        if (token !== sequence) return;
        changed();
        if (token !== sequence) return;
        if (!accepted || accepted.runId !== run.runId || accepted.digest !== run.digest ||
            accepted.checkSuite !== run.checkSuite || accepted.contractId !== run.contractId || !sameConfig(accepted,request)) {
          throw new Error("Acceptance does not match the checked backup");
        }
        current.accepted = true;
        describeHistory(current,"Accepted");
        status.textContent = "Accepted. This run matches the checked backup, digest and settings.";
        available.checked = true;
        phase = "ready";
        byId("server-timeout").disabled = false;
        inspectButton.disabled = true;
        retryButton.disabled = true;
        probeState.textContent = "The timeout test is ready.";
        byId("server-probe").hidden = false;
      } catch {
        if (token === sequence) reset("Not verified. Acceptance did not match the checked recovery.");
      }
    });
  });
  function probeAllowed() {
    changed();
    return current?.accepted === true;
  }
  function probeFailed() {
    reset("Not verified. The timeout evidence could not be bound to this accepted run.");
  }
  byId("server-timeout").addEventListener("click",() => {
    if (!probeAllowed() || phase !== "ready") return;
    try {
      if (engine.timeout(current.run.runId).outcome !== "unknown") throw new Error();
      phase = "unknown";
      byId("server-timeout").disabled = true;
      inspectButton.disabled = false;
      probeState.textContent = "Unknown. The client timed out. Inspect the receiver before retrying.";
    } catch { probeFailed(); }
  });
  available.addEventListener("change",() => {
    if (!probeAllowed() || phase !== "inspected") return;
    phase = "unknown";
    retryButton.disabled = true;
    probeState.textContent = "Unknown. Inspect again using the current evidence setting.";
  });
  inspectButton.addEventListener("click",() => {
    if (!probeAllowed() || !["unknown","inspected"].includes(phase)) return;
    try {
      const observation = engine.inspect(current.run.runId,available.checked);
      if (observation.outcome === "unknown") {
        phase = "unknown";
        retryButton.disabled = true;
        probeState.textContent = "Unknown. No receipt count is available. Keep the retry on hold.";
      } else if (available.checked && observation.outcome === "committed" && observation.count === 1) {
        phase = "inspected";
        retryButton.disabled = false;
        probeState.textContent = "Committed. The database contains 1 receipt. You can now retry the same ID.";
      } else throw new Error();
    } catch { probeFailed(); }
  });
  retryButton.addEventListener("click",() => {
    if (!probeAllowed() || phase !== "inspected" || !available.checked) return;
    try {
      const result = engine.retry(current.run.runId);
      if (result.created !== false || result.count !== 1) throw new Error();
      phase = "retried";
      retryButton.disabled = true;
      inspectButton.disabled = true;
      probeState.textContent = "Retry complete. After reopening SQLite and repeating the request, the receiver still has 1 receipt. The retry created 0 additional receipts.";
    } catch { probeFailed(); }
  });
})();

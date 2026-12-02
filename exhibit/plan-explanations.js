"use strict";
/*
 * Plan explanations (.kiro/specs/first-visit-clarity, FV-1 to FV-3).
 * Turns an engine's reason codes plus the rows it read into: which record disagrees (store, operation ID, expected
 * value, observed value), why it matters, and what to check or correct before reopening.
 * It never decides a verdict. Both engines use one vocabulary:
 *   blackout/engine.py (Python, recorded plans) and exhibit/live-engine.js (browser SQLite, fresh runs).
 */
const BlackoutPlanExplain = (() => {
  const usd = cents => new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"}).format(cents / 100);
  const money = row => row ? usd(row.amountCents) + (row.payee ? " to " + row.payee : "") : "";

  // Every code either engine can emit. `check-plan-explanations.cjs` fails if an engine emits a code missing here.
  const CODES = {
    cancelled_action_executed: {
      store: "Receiver",
      expected: op => "No payment. The ledger marks " + op.id + " canceled.",
      observed: (op, receipt) => receipt ? "A receipt for " + money(receipt) : "A receipt",
      why: () => "The customer canceled this payment, but the receiver recorded it, so money moved that should not have.",
      fix: (op, context) => context.preexisting.includes(op.id)
        ? "This receipt was already there before the recovery started, so no queue choice can undo it. Reverse or reconcile " + op.id + " with the receiver first, and keep the system offline until that is confirmed."
        : "Keep the system offline. Restore a queue snapshot taken after the cancellation, so " + op.id + " is marked canceled there, then reverse or reconcile this payment with the receiver.",
    },
    authorized_work_not_completed: {
      store: "Receiver",
      expected: op => "One receipt for " + money(op) + ". The ledger marks " + op.id + " approved.",
      observed: () => "No receipt",
      why: () => "The customer approved this payment, but it never arrived, so they are still owed it.",
      fix: (op, context) => context.codes.includes("worker_not_resumed")
        ? "Resume the worker on a queue snapshot taken after the cancellation, then confirm that exactly one receipt for " + op.id + " arrives."
        : "Check that the restored queue still holds the job for " + op.id + ", resume the worker, and confirm exactly one receipt arrives.",
    },
    worker_not_resumed: {
      store: "Worker",
      expected: () => "Worker running on a queue that matches the ledger",
      observed: () => "Worker kept off, so the pending jobs were not processed",
      why: () => "Pausing the queue stops the canceled payment, but it also stops the approved one.",
      fix: () => "Confirm the restored queue matches the ledger, then resume the worker.",
    },
    effect_payload_mismatch: {
      store: "Receiver",
      expected: op => money(op) + " (from the ledger)",
      observed: (op, receipt) => receipt ? money(receipt) : "A different receipt",
      why: () => "The receiver recorded a payment that differs from what the customer approved.",
      fix: op => "Compare the queue job for " + op.id + " with the ledger, restore a snapshot whose job matches, and reconcile the recorded amount with the receiver.",
    },
    unaccounted_effect: {
      store: "Receiver",
      expected: op => "No receipt. " + op.id + " is not in the ledger.",
      observed: (op, receipt) => receipt ? "A receipt for " + money(receipt) : "A receipt",
      why: () => "A payment arrived that no ledger instruction explains.",
      fix: op => "Trace where " + op.id + " came from before reopening. Do not reopen while an unexplained payment exists.",
    },
    duplicate_effect_ids: {
      store: "Receiver",
      expected: () => "At most one receipt per payment",
      observed: () => "The same payment ID recorded more than once",
      why: () => "One approved payment was recorded twice.",
      fix: () => "Find the duplicated receipt, reconcile it with the receiver, and check that retries reuse the payment ID.",
    },
    missing_operation: {
      store: "Ledger",
      expected: op => op.id + " present in the restored ledger",
      observed: () => "Missing from the restored ledger",
      why: () => "Without this instruction the recovery cannot tell whether the payment should happen.",
      fix: op => "Restore a ledger snapshot that still contains " + op.id + ".",
    },
    operation_mismatch: {
      store: "Ledger",
      expected: op => op.id + " as published in the contract",
      observed: () => "The restored ledger row differs from the contract",
      why: () => "The restored instruction is not the one the customer gave.",
      fix: op => "Restore a ledger snapshot whose row for " + op.id + " matches the contract.",
    },
    duplicate_operation_ids: {
      store: "Ledger",
      expected: () => "One ledger row per payment ID",
      observed: () => "The same payment ID appears more than once",
      why: () => "Duplicate instructions make it impossible to know which one is current.",
      fix: () => "Restore a ledger snapshot with unique payment IDs.",
    },
    schema_or_integrity: {
      store: "Database file",
      expected: () => "A readable database with the expected tables",
      observed: (op, receipt, detail) => detail ? "Unreadable or incompatible: " + detail : "Unreadable or incompatible",
      why: () => "The engine cannot read the records, so nothing about this plan is established.",
      fix: () => "Restore a backup that passes SQLite's integrity check and has the expected schema.",
    },
    restart_persistence_or_idempotency_failed: {
      store: "Receiver after restart",
      expected: () => "Exactly one receipt for the test payment after a restart and a retry",
      observed: (op, receipt, detail, context) => context.restartCounts && context.restartCounts.length
        ? "Receipt counts " + context.restartCounts.join(" → ") : "The restart and retry test did not produce one receipt",
      why: () => "If a retry can create a second payment, reopening could pay someone twice.",
      fix: () => "Check that the receiver ignores a repeated payment ID, then rerun the restart test.",
    },
    engine_error: {
      store: "Engine",
      expected: () => "A completed check",
      observed: (op, receipt, detail) => "The check stopped" + (detail ? ": " + detail : ""),
      why: () => "The check did not finish, so the plan is not established.",
      fix: () => "Rerun the recovery. If it stops again, inspect the engine error before reopening.",
    },
  };

  /* "cancelled_action_executed:T-1" → {code, operationId}. Python exceptions ("ValueError:…") become engine_error. */
  function parse(reason) {
    const text = String(reason);
    const at = text.indexOf(":");
    const head = at === -1 ? text : text.slice(0, at);
    const tail = at === -1 ? "" : text.slice(at + 1);
    if (/^[A-Z]\w*$/.test(head)) return {code: "engine_error", operationId: null, detail: head};
    if (head === "schema_or_integrity") return {code: head, operationId: null, detail: tail.slice(0, 120)};
    return {code: head, operationId: tail || null, detail: null};
  }
  const covers = code => Object.prototype.hasOwnProperty.call(CODES, code);

  /*
   * reasons:    engine reason codes, in engine order
   * operations: ledger or contract rows read  [{id, state:"cancelled"|"authorized", amountCents, payee?}]
   * receipts:   receiver rows read            [{id, amountCents, payee?}]
   * context:    {preexisting:[ids already in the receiver before recovery], restartCounts:[…]}
   */
  function explain({reasons = [], operations = [], receipts = [], context = {}}) {
    const parsed = reasons.map(parse);
    const full = {preexisting: context.preexisting || [], restartCounts: context.restartCounts || [], codes: parsed.map(p => p.code)};
    return parsed.map((item, index) => {
      const rule = CODES[item.code];
      if (!rule) return {code: item.code, reason: reasons[index], mapped: false, store: "Unknown", operationId: item.operationId,
        expected: "", observed: "", why: "This engine reason has no explanation yet.", fix: "Treat the plan as not established."};
      const op = operations.find(row => row.id === item.operationId) || {id: item.operationId || "—", amountCents: 0};
      const receipt = receipts.find(row => row.id === item.operationId) || null;
      return {code: item.code, reason: reasons[index], mapped: true, store: rule.store, operationId: item.operationId,
        expected: rule.expected(op, full), observed: rule.observed(op, receipt, item.detail, full),
        why: rule.why(op, full), fix: rule.fix(op, full)};
    });
  }

  /* Browser only: one block per explanation, inserted under a rejected or incomplete plan. */
  function render(items, {heading = "Why this plan cannot reopen"} = {}) {
    const box = document.createElement("div");
    box.className = "plan-explanation";
    const title = document.createElement("h3");
    title.textContent = heading;
    box.append(title);
    const table = document.createElement("table");
    table.className = "explanation-records";
    table.setAttribute("aria-label", "Records that disagree");
    const head = table.createTHead().insertRow();
    for (const label of ["Store", "Operation", "Expected", "Observed"]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      head.append(cell);
    }
    const body = table.createTBody();
    for (const item of items) {
      const row = body.insertRow();
      row.dataset.code = item.code;
      for (const value of [item.store, item.operationId || "—", item.expected, item.observed]) row.insertCell().textContent = value;
    }
    box.append(table);
    const notes = document.createElement("ul");
    notes.className = "explanation-notes";
    for (const item of items) {
      const line = document.createElement("li");
      line.dataset.code = item.code;
      const why = document.createElement("p");
      why.className = "explanation-why";
      why.textContent = item.why;
      const fix = document.createElement("p");
      fix.className = "explanation-fix";
      fix.textContent = "Before reopening: " + item.fix;
      line.append(why, fix);
      notes.append(line);
    }
    box.append(notes);
    return box;
  }

  /* Normalizers for the two engines' row shapes. */
  const fromRecorded = rows => rows.map(row => ({id: row.id, state: row.state, amountCents: row.amount_cents, payee: row.payee}));
  const fromRecordedReceipts = rows => rows.map(row => ({id: row.id, amountCents: row.amount_cents, payee: row.payee}));

  return {CODES, parse, covers, explain, render, fromRecorded, fromRecordedReceipts};
})();
if (typeof module !== "undefined") module.exports = BlackoutPlanExplain;

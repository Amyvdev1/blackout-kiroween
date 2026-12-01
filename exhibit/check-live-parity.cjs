// Compare the browser rehearsal with the independently regenerated Python evidence.
const assert = require("node:assert/strict");
const evidence = require("./evidence.json");
global.window = { initSqlJs: require("./vendor/sql-asm.js") };
require("./live-engine.js");

async function check() {
  const id = "PARITY";
  const canceled = evidence.operations.find(op => op.state === "cancelled");
  const authorized = evidence.operations.find(op => op.state === "authorized");
  const ids = new Map([[canceled.id, id + "-C"], [authorized.id, id + "-A"]]);
  for (const sample of evidence.cases) {
    const plan = sample.policy === "off" ? "paused" : sample.executor === "executor-stale" ? "earlier" : "later";
    const input = { id, amountCents: authorized.amount_cents, plan };
    const result = await window.BlackoutLive.run(input);
    assert.equal(result.status, sample.status === "acceptable" ? "accepted" : sample.status);
    const payments = result.receipts.filter(row => row.id !== id + "-P");
    assert.deepEqual(payments, sample.receipts.map(row => ({ id: ids.get(row.id), amountCents: row.amount_cents })));
    assert.deepEqual(result.restartCounts, sample.restart?.stages.map(stage => stage.receiver_rows) ?? []);

    const starting = evidence.already_delivered;
    const recorded = starting.plans.find(row => row.executor === sample.executor && row.policy === sample.policy);
    const seeded = await window.BlackoutLive.run({ ...input, alreadyDelivered: true });
    assert.equal(seeded.status, recorded.status);
    assert.equal(seeded.cancelledCount, recorded.cancelled_receipts);
    assert.deepEqual(seeded.receipts, [{ id: ids.get(starting.starting_receipt.id), amountCents: starting.starting_receipt.amount_cents }]);
  }
  console.log("Verified three plans with clean and preseeded receivers against the Python fixtures.");
}

check().catch(error => { console.error(error); process.exitCode = 1; });

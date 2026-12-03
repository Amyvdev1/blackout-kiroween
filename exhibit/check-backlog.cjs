const assert = require("node:assert/strict");
global.window = {initSqlJs:require("./vendor/sql-asm.js")};
require("./server-engine.js");
require("./incident-engine.js");
require("./backlog.js");

async function check() {
  const {evaluate,example} = window.BlackoutBacklog;
  const {orders,receipts} = await example();
  const replay = evaluate(orders,receipts,"queue");
  assert.deepEqual(replay.map(row => row.excess),[2,3,null,null]);
  assert.deepEqual(replay.map(row => row.state),["release","closed","hold","hold"]);
  const frozen = evaluate(orders,receipts,"freeze");
  assert.deepEqual(frozen.map(row => row.delayed),[1,0,null,null]);
  const evidence = evaluate(orders,receipts,"evidence");
  assert.deepEqual(evidence.map(row => row.proposed),[1,0,0,0]);
  const receipt = receipts.split("\n")[1];
  assert.deepEqual(evaluate(orders,receipts + "\n" + receipt,"evidence"),evidence);
  assert.throws(() => evaluate(orders,receipts + "\n" + receipt.replace(/,\d+$/,",5"),"queue"),/Conflicting/);
  assert.throws(() => evaluate(orders,receipts + "\nNEW,ABSENT,1","queue"),/matching order/);
  assert.throws(() => evaluate(orders + "\n" + orders.split("\n")[1],receipts,"freeze"),/Repeated order/);
  const header = orders.split("\n")[0], empty = receipts.split("\n")[0];
  const trial = fields => evaluate(header + "\nA," + fields,empty,"evidence")[0];
  assert.equal(trial("6,1,5,verified,complete").due,5);
  for (const fields of ["6,1,5,unknown,complete","6,1,5,verified,incomplete","6,1,2,verified,complete","6,7,5,verified,complete"]) {
    assert.equal(trial(fields).state,"hold");
  }
  assert.throws(() => trial("6,-1,5,verified,complete"),/Quantities/);
  console.log("Verified backlog rules, SQLite examples, custom rows, missing evidence and duplicate receipt handling.");
}
check().catch(error => { console.error(error); process.exitCode = 1; });

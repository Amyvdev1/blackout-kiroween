const assert = require("node:assert/strict");
global.window = {initSqlJs: require("./vendor/sql-asm.js")};
require("./server-engine.js");

async function verify() {
  const lab = await window.BlackoutServer.create();
  const good = {backup: "current", appVersion: 2, minimumPoint: 100};
  for (const backup of ["current", "wrong-payee", "older"]) {
    for (const appVersion of [1, 2]) {
      for (const minimumPoint of [95, 100]) {
        const config = {backup, appVersion, minimumPoint};
        const report = await lab.check(config);
        const eligible = backup === "current" && appVersion === 2;
        assert.equal(report.eligible, eligible);
        assert.equal(report.checks.length, 6);
        assert.match(report.digest, /^[a-f0-9]{64}$/);
        if (backup === "wrong-payee" && appVersion === 2) {
          assert.deepEqual(report.checks.filter(row => !row.pass), [
            {label: "Payee", expected: "Harbor Studio", observed: "Harbor Supply", pass: false}
          ]);
        }
        if (!eligible) {
          // Editing the returned display object cannot authorize an invalid run.
          report.eligible = true;
          await assert.rejects(lab.accept(report.runId, config));
        }
      }
    }
  }
  const first = await lab.check(good);
  await assert.rejects(lab.accept(first.runId, {...good, minimumPoint: 95}));
  await assert.rejects(lab.accept(first.runId, good));
  const second = await lab.check(good);
  assert.notEqual(second.runId, first.runId);
  assert.equal(second.digest, first.digest);
  const interrupted = lab.accept(second.runId, good);
  lab.invalidate();
  await assert.rejects(interrupted);
  const checking = lab.check(good);
  lab.invalidate();
  await assert.rejects(checking);
  const fresh = await lab.check(good);
  assert.throws(() => lab.timeout(fresh.runId));
  const accepted = await lab.accept(fresh.runId, good);
  assert.equal(accepted.digest, fresh.digest);
  assert.equal(accepted.checkSuite, fresh.checkSuite);
  assert.deepEqual(lab.timeout(fresh.runId), {outcome:"unknown"});
  assert.throws(() => lab.retry(fresh.runId));
  assert.deepEqual(lab.inspect(fresh.runId, false), {outcome:"unknown", count:null});
  assert.deepEqual(lab.inspect(fresh.runId, true), {outcome:"committed", count:1});
  assert.deepEqual(lab.retry(fresh.runId), {created:false, count:1});
  assert.deepEqual(lab.retry(fresh.runId), {created:false, count:1});
  lab.invalidate();
  assert.throws(() => lab.inspect(fresh.runId, true));
  console.log("Verified 12 server restore configurations, stale acceptance races and the lost-confirmation rehearsal.");
}

verify().catch(error => { console.error(error); process.exitCode = 1; });

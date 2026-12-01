const assert = require("node:assert/strict");
global.window = {initSqlJs: require("./vendor/sql-asm.js")};
require("./server-engine.js");
require("./incident-engine.js");
require("./incident-replay.js");

async function check() {
  for (const scenario of ["partial", "cancelled", "unavailable", "payee"]) {
    const incident = await window.BlackoutIncident.create({seed:"NIGHT-17", scenario});
    try {
      // Deliberately try dispatch before any evidence, then complete the checks and retry.
      const decisions = ["dispatch", "lookup", "inspect-shipping", "inspect-payment", "dispatch", "retry"];
      for (const action of decisions) incident.act(action);
      const report = incident.report();
      assert.match(report.server.digest, /^[0-9a-f]{64}$/);
      assert.deepEqual(report.events.map(entry => entry.action), decisions);
      const expectedUnits = scenario === "partial" ? 1 : scenario === "unavailable" ? null : 0;
      if (expectedUnits === null) assert.equal(report.shipping.remainingUnits, null);
      else assert.equal(report.shipping.newUnits, expectedUnits);
      const url = new URL(await window.BlackoutReplay.link(report, "https://example.test/incident.html?old=1"));
      assert.equal(url.search, "");
      const replay = await window.BlackoutReplay.open(url.hash);
      try {
        assert.deepEqual(replay.report, report);
        replay.incident.act("lookup");
        assert.deepEqual(incident.report(), report, "replaying must use a fresh database");
      } finally { replay.incident.close(); }
      for (const field of ["case", "scenario", "steps", "proof"]) {
        const changed = new URLSearchParams(url.hash.slice(1));
        const replacements = {case:"OTHER", scenario:scenario === "payee" ? "partial" : "payee",
          steps:"ld", proof:"0".repeat(64)};
        changed.set(field, replacements[field]);
        await assert.rejects(window.BlackoutReplay.open("#" + changed), /different evidence/);
      }
      await assert.rejects(window.BlackoutReplay.open(url.hash + "&case=EXTRA"), /Invalid/);
      await assert.rejects(window.BlackoutReplay.open(url.hash.replace("v1", "v0")), /Invalid/);
    } finally { incident.close(); }
  }
  console.log("Verified four independent incident replays, held dispatches, one-unit recovery and changed links.");
}
check().catch(error => { console.error(error); process.exitCode = 1; });

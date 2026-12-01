/* A second shift reconstructs a synthetic incident using decisions, not imported receipts. */
(() => {
  "use strict";
  const codes = new Map([
    ["lookup", "l"], ["inspect-payment", "p"], ["inspect-shipping", "s"],
    ["dispatch", "d"], ["retry", "r"]
  ]);
  const actions = new Map(Array.from(codes, ([action, code]) => [code, action]));
  const scenarios = new Set(["partial", "cancelled", "unavailable", "payee"]);
  const maxSteps = 128;

  async function fingerprint(report) {
    const data = new TextEncoder().encode(JSON.stringify(report));
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }
  async function link(report, base) {
    if (report.events.length > maxSteps) throw new Error("A replay link supports up to 128 decisions.");
    const steps = report.events.map(event => {
      if (!codes.has(event.action)) throw new Error("Unrecognized incident decision.");
      return codes.get(event.action);
    }).join("");
    const url = new URL(base);
    url.search = "";
    url.hash = new URLSearchParams({replay:"v1", case:report.seed, scenario:report.scenario,
      steps, proof:await fingerprint(report)}).toString();
    return url.href;
  }
  async function open(hash) {
    if (typeof hash !== "string" || hash.length > 512) throw new Error("Invalid replay link.");
    const fields = new URLSearchParams(hash.replace(/^#/, ""));
    const seed = fields.get("case"), scenario = fields.get("scenario");
    const steps = fields.get("steps"), proof = fields.get("proof");
    if (fields.size !== 5 || fields.get("replay") !== "v1" || seed === null ||
        !/^[A-Za-z0-9_-]{1,32}$/.test(seed) || !scenarios.has(scenario) ||
        steps === null || steps.length > maxSteps || !/^[lpsdr]*$/.test(steps) ||
        proof === null || !/^[0-9a-f]{64}$/.test(proof)) throw new Error("Invalid replay link.");
    const incident = await window.BlackoutIncident.create({seed, scenario});
    try {
      for (const code of steps) incident.act(actions.get(code));
      const report = incident.report();
      if (await fingerprint(report) !== proof) {
        throw new Error("The replay produced different evidence. Start a fresh incident.");
      }
      return {incident, report};
    } catch (error) {
      incident.close();
      throw error;
    }
  }
  window.BlackoutReplay = Object.freeze({link, open});
})();

"use strict";
(() => {
  const el = id => document.getElementById("incident-" + id);
  const scenario = new URLSearchParams(location.search).get("scenario");
  if (!location.hash.startsWith("#replay=") && Array.from(el("scenario").options).some(option=>option.value===scenario)) el("scenario").value=scenario;
  const actionNames = {
    lookup:"Open read-only lookup", "inspect-payment":"Inspect payment", "inspect-shipping":"Inspect warehouse",
    dispatch:"Request dispatch", retry:"Retry dispatch ID",
  };
  const usd = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
  let incident = null;
  let revision = 0;
  let linkVersion = 0;
  let source = "";

  function retireDownloads() {
    linkVersion++;
    const download = el("download");
    if (download.hasAttribute("href")) URL.revokeObjectURL(download.href);
    for (const link of [download,el("replay-link")]) {
      link.hidden = true;
      link.removeAttribute("href");
    }
  }
  function discard(message) {
    revision++;
    retireDownloads();
    incident?.close();
    incident = null;
    el("work").hidden = true;
    el("status").textContent = message;
    el("replay-status").textContent = "";
    el("start").disabled = false;
  }
  function clearFragment() {
    if (location.hash.startsWith("#replay=")) history.replaceState(null,"",location.href.split("#")[0]);
  }
  function inputs() {
    return {seed:el("seed").value,scenario:el("scenario").value};
  }
  function editing() {
    const key = JSON.stringify(inputs());
    if (key === source) return;
    source = key;
    discard("Case settings changed. Open a fresh case to inspect its evidence.");
    clearFragment();
  }
  for (const input of [el("seed"),el("scenario")]) {
    input.addEventListener("input",editing);
    input.addEventListener("change",editing);
  }
  function fields(parent,list) {
    parent.replaceChildren();
    for (const [id,label,value] of list) {
      const wrapper = document.createElement("div");
      const term = document.createElement("dt");
      const definition = document.createElement("dd");
      term.textContent = label;
      definition.id = "incident-" + id;
      definition.textContent = String(value);
      wrapper.append(term,definition);
      parent.append(wrapper);
    }
  }
  function snapshots(report) {
    const {services,server,order,payment,shipping,receipts} = report;
    const count = value => value === null ? "Unknown" : String(value);
    const storedReceipts = shipping.available === true ?
      (receipts.map(row => row.id + " · " + row.units + (row.units === 1 ? " unit" : " units")).join(", ") || "No receipt rows") :
      shipping.checked ? "Unavailable" : "Not inspected";
    return {
      states:[
        ["lookup-state","Order lookup",services.lookup],
        ["payments-state","Payment verification",services.payments],
        ["shipping-state","Warehouse dispatch",services.shipping],
      ],
      observed:[
        ["backup","Restored server backup",server.backup],
        ["integrity","SQLite integrity check",server.integrity],
        ["checkpoint","Restored checkpoint",server.checkpoint],
        ["digest","Snapshot SHA-256",server.digest],
        ["order-id","Order",order.id],
        ["ordered","Units ordered",order.ordered],
        ["cancelled","Units canceled",order.cancelled],
        ["queued","Units in restored queue",order.queued],
        ["payment-id","Payment",payment.id + " · " + usd.format(payment.amountCents / 100)],
        ["expected-payee","Authorized recipient",payment.expectedPayee],
        ["observed-payee","Observed payment recipient",payment.observedPayee ?? "Not inspected"],
        ["warehouse-receipts","Warehouse receipt rows",storedReceipts],
        ["confirmed-units","Confirmed shipped units",count(shipping.confirmedUnits)],
        ["remaining-units","Remaining units",count(shipping.remainingUnits)],
        ["new-units","Units added in this run",count(shipping.newUnits)],
      ],
    };
  }
  function decisionText(event) {
    return actionNames[event.action] + " · " + event.outcome + ". " + event.detail;
  }
  function nextStep(report) {
    if (report.nextAction) return actionNames[report.nextAction] + ".";
    return report.services.shipping === "complete" ? "Dispatch is complete. Retain the receipt evidence." :
      "Keep restricted services on hold and hand off the recorded evidence.";
  }
  function prepareDownloads(report, states, observed) {
    const lines = ["# Incident handoff", "", "Case `" + report.seed + "` · " + report.scenario,
      "", "## Service decisions", "", ...states.map(([,label,value]) => "- " + label + " — " + value),
      "", "## Observed evidence", "", ...observed.map(([,label,value]) => "- " + label + " — " + value),
      "", "## Decision timeline", "", ...report.events.map(event => event.step + ". " + decisionText(event)),
      "", "Next step · " + nextStep(report), ""];
    const download = el("download");
    function setMarkdown(content) {
      if (download.hasAttribute("href")) URL.revokeObjectURL(download.href);
      download.href = URL.createObjectURL(new Blob([content],{type:"text/markdown;charset=utf-8"}));
    }
    const markdown = lines.join("\n");
    setMarkdown(markdown);
    download.download = "blackout-" + report.seed + "-incident.md";
    download.hidden = false;
    const version = linkVersion;
    Promise.resolve().then(() => window.BlackoutReplay.link(report,location.href)).then(url => {
      if (version !== linkVersion) return;
      el("replay-link").href = url;
      el("replay-link").hidden = false;
      if (location.protocol === "https:" || location.protocol === "http:") {
        setMarkdown(markdown + "\n[Re-execute and verify this incident](" + url + ")\n");
      }
    }).catch(() => {
      if (version === linkVersion) el("replay-status").textContent = "The replay link is unavailable. The local handoff is ready.";
    });
  }
  function render(report) {
    const request = inputs();
    if (report.seed !== request.seed || report.scenario !== request.scenario) throw new Error("Case mismatch");
    retireDownloads();
    const {states,observed} = snapshots(report);
    fields(el("services"),states);
    fields(el("evidence"),observed);
    const timeline = el("timeline");
    timeline.replaceChildren();
    for (const event of report.events) {
      const row = document.createElement("li");
      row.dataset.action = event.action;
      row.dataset.outcome = event.outcome;
      row.textContent = decisionText(event);
      timeline.append(row);
    }
    el("next").textContent = "Next step · " + nextStep(report);
    el("idle").hidden = report.events.length > 0;
    if (report.events.length) prepareDownloads(report,states,observed);
    el("work").hidden = false;
  }
  async function openCase(replay) {
    discard(replay ? "Re-executing the shared case…" : "Opening a fresh local database…");
    const token = revision;
    const request = inputs();
    el("start").disabled = true;
    try {
      let report, opened;
      if (replay) ({incident:opened,report} = await window.BlackoutReplay.open(location.hash));
      else {
        opened = await window.BlackoutIncident.create(request);
      }
      if (token !== revision) {
        opened.close();
        return;
      }
      incident = opened;
      if (replay) {
        el("seed").value = report.seed;
        el("scenario").value = report.scenario;
        el("replay-status").textContent = "Verified replay. A new execution reproduced the shared decisions and evidence.";
      } else report = opened.report();
      source = JSON.stringify(inputs());
      render(report);
      el("status").textContent = "Case " + report.seed + " is open.";
    } catch {
      if (token === revision) {
        discard(replay ? "Replay not verified. Open a fresh case to continue." : "Case could not be verified. Open a fresh case to try again.");
        if (replay) el("replay-status").textContent = "Replay not verified. No shared evidence was accepted.";
      }
    } finally {
      if (token === revision) el("start").disabled = false;
    }
  }
  el("form").addEventListener("submit",event => {
    event.preventDefault();
    clearFragment();
    openCase(false);
  });
  document.querySelectorAll("[data-action]").forEach(button => button.addEventListener("click",() => {
    if (!incident) return;
    try {
      if (source !== JSON.stringify(inputs())) { editing(); return; }
      const report = incident.act(button.dataset.action);
      clearFragment();
      el("replay-status").textContent = "";
      render(report);
      el("status").textContent = decisionText(report.events.at(-1));
    } catch {
      discard("Decision could not be verified. Open a fresh case to continue.");
    }
  }));
  source = JSON.stringify(inputs());
  window.addEventListener("hashchange",() => {
    if (location.hash.startsWith("#replay=")) openCase(true);
  });
  if (location.hash.startsWith("#replay=")) openCase(true);
})();

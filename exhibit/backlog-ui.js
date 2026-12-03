"use strict";
(() => {
  const el = id => document.getElementById(id);
  let version = 0;
  function invalidate() {
    version++;
    el("results").replaceChildren();
    el("status").textContent = "";
    const link = el("download");
    if (link.hasAttribute("href")) URL.revokeObjectURL(link.href);
    link.removeAttribute("href");
    link.hidden = true;
  }
  for (const id of ["orders","receipts","rule"]) el(id).addEventListener("input",invalidate);
  el("rule").addEventListener("change",invalidate);
  function line(parent, tag, value, style) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (style) node.className = style;
    parent.append(node);
  }
  function compare() {
    invalidate();
    try {
      const orders = el("orders").value, receipts = el("receipts").value, rule = el("rule").value;
      const results = window.BlackoutBacklog.evaluate(orders,receipts,rule);
      let excess = 0, delayed = 0, unsupported = 0;
      for (const row of results) {
        excess += row.excess ?? 0;
        delayed += row.delayed ?? 0;
        if (row.state === "hold" && row.proposed > 0) unsupported++;
        const card = document.createElement("article");
        const decision = row.state === "hold" ? "Hold for review" : row.due ? "Release " + row.due : "Already accounted for";
        line(card,"h3",row.key + " · " + decision);
        line(card,"p","Rule would send " + row.proposed + " units. " + row.reason);
        if (row.excess) line(card,"p",row.excess + " excess units under this rule.");
        if (row.delayed) line(card,"p",row.delayed + " verified units held back.");
        if (row.receiptIds.length) line(card,"p","Warehouse receipts: " + row.receiptIds.join(", "),"reason");
        el("results").append(card);
      }
      el("status").textContent = "Known excess units: " + excess + " · Verified units delayed: " + delayed +
        " · Orders this rule would ship without clearance: " + unsupported;
      const payload = JSON.stringify({format:"blackout-shift-v1",rule,orders,receipts,results},null,2);
      el("download").href = URL.createObjectURL(new Blob([payload],{type:"application/json"}));
      el("download").hidden = false;
    } catch (error) { el("status").textContent = error.message; }
  }
  el("run").addEventListener("click",compare);
  el("sample").addEventListener("click",async () => {
    invalidate();
    const current = version;
    el("sample").disabled = true;
    el("status").textContent = "Reading four fresh SQLite incidents…";
    try {
      const data = await window.BlackoutBacklog.example();
      if (current !== version) return;
      el("orders").value = data.orders;
      el("receipts").value = data.receipts;
      compare();
    } catch { if (current === version) el("status").textContent = "The sample could not be loaded. You can still enter records."; }
    finally { el("sample").disabled = false; }
  });
})();

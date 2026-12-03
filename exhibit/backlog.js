"use strict";
(() => {
  const orderHeader = "order_id,ordered,canceled,queued,payment,warehouse_feed";
  const receiptHeader = "receipt_id,order_id,shipped";
  function rows(text, header) {
    if (text.length > 200000) throw Error("Use at most 200,000 characters per export.");
    const [first, ...lines] = text.trim().split(/\r?\n/);
    if (first?.trim() !== header) throw Error("Expected header: " + header);
    return lines.filter(line => line.trim()).map((line, i) => {
      const cells = line.split(",").map(cell => cell.trim());
      if (cells.length !== header.split(",").length) throw Error("Wrong column count on data row " + (i + 1));
      return cells;
    });
  }
  function id(value) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw Error("Invalid or missing record ID.");
    return value;
  }
  function units(value) {
    if (!/^\d{1,7}$/.test(value)) throw Error("Quantities must be whole numbers from 0 to 9999999.");
    return Number(value);
  }
  function reconcile(order) {
    if (order.canceled > order.ordered) return {state:"hold", reason:"Order owner: verify canceled quantity against the original order."};
    if (order.payment !== "verified") return {state:"hold", reason:"Payments team: reconcile the authorization and actual recipient."};
    if (order.feed !== "complete") return {state:"hold", reason:"Warehouse: confirm receipt coverage through the order snapshot before calculating a balance."};
    const due = order.ordered - order.canceled - order.shipped;
    if (due < 0) return {state:"hold", reason:"Warehouse: receipts exceed the net order. Investigate prior fulfillment."};
    if (due > order.queued) return {state:"hold", reason:"Order owner: reconcile the queue shortfall before issuing a new dispatch intent."};
    return {state:due ? "release" : "closed", due,
      reason:order.ordered + " ordered − " + order.canceled + " canceled − " + order.shipped + " receipted = " + due + " remaining."};
  }
  function evaluate(orderText, receiptText, rule) {
    if (!["queue","freeze","evidence"].includes(rule)) throw Error("Unknown restart rule.");
    const orders = new Map(), receipts = new Map();
    for (const [key,ordered,canceled,queued,payment,feed] of rows(orderText,orderHeader)) {
      if (orders.has(id(key))) throw Error("Repeated order ID: " + key);
      if (!["verified","mismatch","unknown"].includes(payment) || !["complete","incomplete"].includes(feed)) throw Error("Unknown payment or warehouse status for " + key);
      orders.set(key,{key,ordered:units(ordered),canceled:units(canceled),queued:units(queued),payment,feed,shipped:0,receiptIds:[]});
    }
    if (!orders.size) throw Error("Add at least one order.");
    for (const [key,orderId,quantity] of rows(receiptText,receiptHeader)) {
      id(key);
      const order = orders.get(orderId), count = units(quantity);
      if (!order || !count) throw Error("Receipt " + key + " needs a matching order and a positive quantity.");
      const prior = receipts.get(key);
      if (prior) {
        if (prior.orderId !== orderId || prior.count !== count) throw Error("Conflicting copies of receipt " + key);
        continue;
      }
      receipts.set(key,{orderId,count});
      order.shipped += count;
      order.receiptIds.push(key);
    }
    const results = [];
    for (const order of orders.values()) {
      const decision = reconcile(order);
      const proposed = rule === "queue" ? order.queued : rule === "freeze" ? 0 : decision.due ?? 0;
      results.push({...order,...decision,proposed,
        excess:decision.due === undefined ? null : Math.max(0,proposed - decision.due),
        delayed:decision.due === undefined ? null : Math.max(0,decision.due - proposed)});
    }
    return results;
  }
  async function example() {
    const orders = [orderHeader], receipts = [receiptHeader];
    for (const scenario of ["partial","cancelled","unavailable","payee"]) {
      const incident = await window.BlackoutIncident.create({seed:scenario.toUpperCase(),scenario});
      try {
        incident.act("lookup");
        incident.act("inspect-payment");
        const {order,services,shipping,receipts:observed} = incident.act("inspect-shipping");
        orders.push([order.id,order.ordered,order.cancelled,order.queued,services.payments === "verified" ? "verified" : "mismatch",shipping.available ? "complete" : "incomplete"].join(","));
        for (const receipt of observed) receipts.push([receipt.id,order.id,receipt.units].join(","));
      } finally { incident.close(); }
    }
    return {orders:orders.join("\n"),receipts:receipts.join("\n")};
  }
  window.BlackoutBacklog = Object.freeze({evaluate,example});
})();

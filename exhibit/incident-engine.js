/* Reconcile a synthetic fulfillment incident in a new SQLite database for each session. */
(() => {
  "use strict";

  const scenarios = new Set(["partial", "cancelled", "unavailable", "payee"]);
  const actions = new Set(["lookup", "inspect-payment", "inspect-shipping", "dispatch", "retry"]);
  const schema = `
    CREATE TABLE orders (id TEXT PRIMARY KEY, ordered INTEGER NOT NULL);
    CREATE TABLE changes (order_id TEXT PRIMARY KEY, cancelled INTEGER NOT NULL);
    CREATE TABLE restored_queue (order_id TEXT PRIMARY KEY, queued INTEGER NOT NULL);
    CREATE TABLE authorization (id TEXT PRIMARY KEY, payee TEXT NOT NULL, cents INTEGER NOT NULL);
    CREATE TABLE restored_payment (id TEXT PRIMARY KEY, payee TEXT NOT NULL, cents INTEGER NOT NULL);
    CREATE TABLE warehouse_feed (complete INTEGER NOT NULL CHECK (complete IN (0,1)));
    CREATE TABLE receipts (id TEXT PRIMARY KEY, units INTEGER NOT NULL CHECK (units > 0));
    CREATE TABLE dispatch_intent (id TEXT PRIMARY KEY, units INTEGER NOT NULL CHECK (units > 0));
    CREATE TABLE checks (lookup INTEGER NOT NULL, payment INTEGER NOT NULL, shipping INTEGER NOT NULL);
    CREATE TABLE events (step INTEGER PRIMARY KEY, action TEXT NOT NULL, outcome TEXT NOT NULL, detail TEXT NOT NULL);
    INSERT INTO checks VALUES (0,0,0);
    INSERT INTO authorization VALUES ('T-47','Harbor Studio',9317);
  `;

  async function restorePayment(backup) {
    const lab = await window.BlackoutServer.create();
    try {
      const result = await lab.check({backup, appVersion: 2, minimumPoint: 100});
      if (result?.backup !== backup || result.appVersion !== 2 || result.minimumPoint !== 100 ||
          !/^[a-f0-9]{64}$/.test(result.digest) || !Array.isArray(result.checks)) {
        throw new Error("The server restore did not return verifiable backup evidence.");
      }
      function check(label) {
        const found = result.checks.filter(row => row?.label === label);
        if (found.length !== 1 || typeof found[0].observed !== "string" ||
            typeof found[0].pass !== "boolean") {
          throw new Error("The server restore is missing evidence for " + label + ".");
        }
        return found[0];
      }
      const integrity = check("Database integrity"), point = check("Recovery checkpoint");
      const version = check("Application version"), transfer = check("Authorized transfer ID");
      const cents = check("Transfer amount (cents)"), payee = check("Payee");
      const checkpoint = Number(point.observed), amountCents = Number(cents.observed);
      if (!/^\d+$/.test(point.observed) || !Number.isSafeInteger(checkpoint) ||
          !/^\d+$/.test(cents.observed) || !Number.isSafeInteger(amountCents) || amountCents <= 0 ||
          transfer.observed !== "T-47" || !transfer.pass || !payee.observed.trim() || payee.observed === "Missing") {
        throw new Error("The server restore returned incomplete payment or checkpoint evidence.");
      }
      return {
        server: {backup, digest: result.digest, integrity: integrity.observed, checkpoint},
        readable: integrity.pass && integrity.observed === "ok" && version.pass && version.observed === "2" &&
          point.pass && checkpoint >= 100,
        paymentId: transfer.observed, payee: payee.observed, amountCents,
      };
    } finally {
      lab.invalidate();
    }
  }

  async function create({seed, scenario}) {
    if (typeof seed !== "string" || !seed.length || seed.length > 32 || /[^A-Za-z0-9_-]/.test(seed)) {
      throw new Error("Enter a seed with 1 to 32 letters, digits, underscores or dashes.");
    }
    if (!scenarios.has(scenario)) throw new Error("Unknown incident scenario.");
    const restore = await restorePayment(scenario === "payee" ? "wrong-payee" : "current");
    const SQL = await window.initSqlJs();
    const db = new SQL.Database();
    const orderId = seed + "-ORDER", dispatchId = seed + "-S2";
    let closed = false;
    try {
      db.run(schema);
      db.run("INSERT INTO orders VALUES (?,3)", [orderId]);
      db.run("INSERT INTO changes VALUES (?,?)", [orderId, scenario === "cancelled" ? 1 : 0]);
      db.run("INSERT INTO restored_queue VALUES (?,3)", [orderId]);
      db.run("INSERT INTO restored_payment VALUES (?,?,?)", [restore.paymentId, restore.payee, restore.amountCents]);
      db.run("INSERT INTO warehouse_feed VALUES (?)", [scenario === "unavailable" ? 0 : 1]);
      db.run("INSERT INTO receipts VALUES (?,2)", [seed + "-S1"]);
    } catch (error) {
      db.close();
      throw error;
    }

    function rows(sql, args = []) {
      return db.exec(sql, args)[0]?.values ?? [];
    }

    function report() {
      if (closed) throw new Error("This incident is closed.");
      const [[lookup, paymentChecked, shippingChecked]] = rows("SELECT * FROM checks");
      const [[id, ordered, cancelled, queued]] = rows(`
        SELECT orders.id, ordered, cancelled, queued FROM orders
        JOIN changes ON changes.order_id=orders.id JOIN restored_queue ON restored_queue.order_id=orders.id`);
      const [[paymentId, expectedPayee, amountCents, observedPayee, observedCents]] = rows(`
        SELECT a.id, a.payee, a.cents, p.payee, p.cents FROM authorization a
        LEFT JOIN restored_payment p ON p.id = a.id`);
      const paymentMatches = observedPayee === expectedPayee && observedCents === amountCents;
      const payments = paymentChecked ? (paymentMatches ? "verified" : "blocked") : "unchecked";
      const available = shippingChecked ? Boolean(rows("SELECT complete FROM warehouse_feed")[0][0]) : null;
      const receipts = available ? rows("SELECT id,units FROM receipts ORDER BY id").map(
        ([id,units]) => ({id,units})) : [];
      const confirmedUnits = available ? receipts.reduce((sum,row) => sum + row.units, 0) : null;
      const remainingUnits = available ? ordered - cancelled - confirmedUnits : null;
      const newUnits = available ? (receipts.find(row => row.id === dispatchId)?.units ?? 0) : null;
      let shipping = "unchecked";
      if (shippingChecked) {
        shipping = "held";
        if (available && lookup && payments === "verified" && remainingUnits >= 0) {
          shipping = remainingUnits === 0 ? "complete" : "ready";
        }
      }
      const events = rows("SELECT step,action,outcome,detail FROM events ORDER BY step").map(
        ([step,action,outcome,detail]) => ({step,action,outcome,detail}));
      let nextAction = null;
      if (!lookup && restore.readable) nextAction = "lookup";
      else if (!paymentChecked) nextAction = "inspect-payment";
      else if (!shippingChecked) nextAction = "inspect-shipping";
      else if (shipping === "ready") nextAction = "dispatch";
      else if (newUnits > 0 && !events.some(e => e.outcome === "deduplicated")) nextAction = "retry";
      return {
        seed, scenario, server: {...restore.server},
        services: {lookup: lookup ? "read-only" : "offline", payments, shipping},
        order: {id, ordered, cancelled, queued},
        payment: {id: paymentId, expectedPayee, observedPayee: paymentChecked ? observedPayee : null,
          amountCents, checked: Boolean(paymentChecked)},
        shipping: {checked: Boolean(shippingChecked), available, confirmedUnits, remainingUnits, newUnits},
        receipts, events, nextAction,
      };
    }

    function inspect(action) {
      if (action === "lookup") {
        if (!restore.readable) {
          return ["held", "The restored database failed its integrity, application version or recovery checkpoint check."];
        }
        db.run("UPDATE checks SET lookup=1");
        return ["opened", "Order lookup is open for reading. No payment or shipment was issued."];
      }
      if (action === "inspect-payment") {
        db.run("UPDATE checks SET payment=1");
        const {services, payment} = report();
        return services.payments === "verified" ?
          ["verified", "The restored $93.17 payment to Harbor Studio matches authorization T-47."] :
          ["held", "T-47 authorized Harbor Studio. The restored receipt names " + payment.observedPayee + ". Shipping stays on hold."];
      }
      db.run("UPDATE checks SET shipping=1");
      const {shipping, order, services} = report();
      if (!shipping.available) {
        return ["held", "The warehouse feed is incomplete. The restored queue requests " + order.queued +
          " units, but the number already sent is unknown."];
      }
      const remaining = shipping.remainingUnits === 1 ? "1 unit remains authorized." :
        shipping.remainingUnits + " units remain authorized.";
      const explanation = "The restored job queues " + order.queued + " units. The customer ordered " +
        order.ordered + " and canceled " + order.cancelled + ". Warehouse receipts confirm " +
        shipping.confirmedUnits + " already sent. " + remaining;
      return [services.shipping, explanation];
    }

    function dispatch(action) {
      const {services, shipping} = report();
      if (services.lookup !== "read-only" || services.payments !== "verified" ||
          !shipping.checked || !shipping.available || shipping.remainingUnits < 0) {
        return ["held", "Dispatch requires open lookup, a matching payment and complete warehouse evidence."];
      }
      const prior = rows("SELECT units FROM dispatch_intent WHERE id=?", [dispatchId])[0];
      if (!prior) {
        if (action === "retry") return ["held", "There is no previously authorized dispatch to retry."];
        if (shipping.remainingUnits === 0) return ["held", "All authorized units are already accounted for. Nothing was sent."];
        db.run("INSERT INTO dispatch_intent VALUES (?,?)", [dispatchId, shipping.remainingUnits]);
      }
      // A retry replays the original intent payload against the receiver's durable key.
      const [[units]] = rows("SELECT units FROM dispatch_intent WHERE id=?", [dispatchId]);
      db.run("INSERT INTO receipts VALUES (?,?) ON CONFLICT(id) DO NOTHING", [dispatchId, units]);
      const inserted = db.getRowsModified();
      const [[stored]] = rows("SELECT units FROM receipts WHERE id=?", [dispatchId]);
      if (stored !== units) throw new Error("Dispatch receipt conflicts with the saved intent.");
      return inserted ? ["dispatched", "The warehouse accepted " + units + " unit under " + dispatchId + "."] :
        ["deduplicated", "The warehouse recognized " + dispatchId + ". The retry added zero units."];
    }

    function act(action) {
      if (closed) throw new Error("This incident is closed.");
      if (!actions.has(action)) throw new Error("Unknown incident action.");
      db.run("BEGIN IMMEDIATE");
      try {
        const [outcome, detail] = action === "dispatch" || action === "retry" ? dispatch(action) : inspect(action);
        db.run("INSERT INTO events(action,outcome,detail) VALUES (?,?,?)", [action, outcome, detail]);
        db.run("COMMIT");
      } catch (error) {
        db.run("ROLLBACK");
        throw error;
      }
      return report();
    }

    function close() {
      if (!closed) db.close();
      closed = true;
    }
    return Object.freeze({act, report, close});
  }

  window.BlackoutIncident = Object.freeze({create});
})();

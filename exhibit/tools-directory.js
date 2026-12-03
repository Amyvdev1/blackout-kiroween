/* Static descriptions of shipped exercises. Links enter the existing tools directly. */
const directory = document.querySelector(".tools-directory");
if (directory) {
  const workspaces = [
    {
      title: "AI answer review", art: "evidence-optics", width: 1440, height: 600,
      text: "Split an answer into claims, attach passages or a Wikipedia revision, compare numbers and check arithmetic. Record your judgment and export the review.",
      links: [["Review your own answer", "answers.html#answer-input"], ["Check conflicting rates", "answers.html?example=postage"]]
    },
    {
      title: "Historical evidence", art: "helene-paper", width: 1440, height: 960,
      text: "Move the Helene case date, compare the official deadline notices and test a fictional applicant’s receipt. Inspect each finding, download the evidence or watch the case film.",
      links: [["Open the Helene exercise", "verify.html"], ["Inspect the case evidence", "verify.html#answer"]]
    },
    {
      title: "Recovery decisions", art: "amethyst-core", width: 1440, height: 960,
      text: "Inspect the recorded transfers, predict what the receiver will see, then compare plans and decide whether to reopen the worker.",
      links: [["Inspect recorded plans", "index.html#inspect"], ["Make a prediction", "index.html#predict"], ["Compare receipts", "index.html#compare"]]
    },
    {
      title: "Fresh payment runs", art: "receipt-reader", width: 1800, height: 753,
      text: "Set a transfer ID, amount and starting receipt. Run one or three plans in browser SQLite, inspect retries, check the receipts in the evidence desk and export JSON or a shift handoff.",
      links: [["Run a payment rehearsal", "index.html#live"], ["Read the recorded worker crash", "crash-evidence.json"]]
    },
    {
      title: "Server restoration", art: "blackout-obsidian-core", width: 832, height: 1040,
      text: "Check the backup version, recovery point and actual payee. Accept a verified restore, investigate a lost confirmation and retry the same operation.",
      links: [["Choose a backup", "server.html#server-workspace"], ["Test a payee mismatch", "server.html?backup=wrong-payee#server-workspace"]]
    },
    {
      title: "Shipment incidents", art: "blackout-queue", width: 960, height: 640,
      text: "Reopen lookup, verify payment and reconcile the warehouse count before dispatch. Try partial shipment, cancellation, missing records or a wrong payee. Export the timeline and replay the handoff.",
      links: [["Open a shipment case", "incident.html#incident-form"], ["Try missing records", "incident.html?scenario=unavailable#incident-form"]]
    }
  ];
  const grid = document.createElement("div");
  grid.className = "tools-grid";
  for (const work of workspaces) {
    const item = document.createElement("article");
    const art = new Image(work.width, work.height);
    art.alt = "";
    art.loading = "lazy";
    art.src = "assets/art/" + work.art + ".webp";
    const title = document.createElement("h3");
    title.textContent = work.title;
    const text = document.createElement("p");
    text.textContent = work.text;
    const actions = document.createElement("div");
    actions.className = "tool-actions";
    for (const [label, href] of work.links) {
      const link = document.createElement("a");
      link.textContent = label;
      link.href = href;
      actions.append(link);
    }
    item.append(art, title, text, actions);
    grid.append(item);
  }
  directory.querySelector(".tools-resources").before(grid);
}

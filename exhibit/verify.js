"use strict";
(() => {
  const V = BlackoutVerify;
  const field = id => document.getElementById(id);
  const displayDate = V.Deadline.displayDate;
  const gate = V.createRunGate();          // only the newest run may render or enable a download
  const compareGate = V.createRunGate();
  const compareButtons = Array.from(document.querySelectorAll("[data-compare]"));
  const roles = {governing: "Governing notice", superseded: "Replaced by a later notice",
    "not-applicable": "Different program · cannot establish this deadline", considered: "Considered"};
  let engine = null, active = false, previous = null, lastRecord = null, replayToken = 0;

  // The receiver is a real SQLite database. If it cannot start, intake stays unconfirmed. It is never guessed.
  function sql() {
    engine ??= Promise.resolve().then(() => window.initSqlJs()).catch(() => null);
    return engine;
  }
  sql();

  const inputs = () => ({asOf: field("day").value, claimed: field("claim").value, packet: field("packet").value,
    county: field("county").value, receiver: field("receipt").value, wording: field("wording").value,
    application: V.APPLICATION, caseId: V.CASE_ID});

  function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }
  function record(label, value) {
    add(field("records"), "dt", label);
    add(field("records"), "dd", value);
  }
  // Runs synchronously on every control change, on reset and at load, never waiting for a run to finish.
  function syncSentence() {
    field("claimed-text").textContent = displayDate(field("claim").value);
    field("wording-text").textContent = field("wording").value;
    field("case-county").textContent = field("county").value + " County, NC";
  }
  function markStale() {
    field("findings-title").textContent = "What the records say.";
    clearComparison();
    field("source-lab").hidden = true;
    lastRecord = null;
    field("save-note").disabled = true;
    field("download").disabled = true;
    field("findings").dataset.state = "stale";
    field("findings").setAttribute("aria-busy", "true");
  }

  function clearComparison() {
    compareGate.invalidate();
    field("compare-output").replaceChildren();
    field("compare-status").textContent = "";
    field("same-timeout").setAttribute("aria-pressed", "false");
    for (const button of compareButtons) button.setAttribute("aria-pressed", "false");
  }

  function comparisonRows(result) {
    const {deadline, observation, approval, intake} = result;
    const coverage = {listed: "County listed", unlisted: "County absent", "not-itemized": "Counties not listed"};
    const row = observation.matching?.[0];
    let receipt = "Receiver unavailable";
    if (observation.available) {
      receipt = row ? row.receipt_ref : observation.total + " intake rows, none matching";
    }
    return [
      {title: deadline.coverage === "listed" ? V.Deadline.fullDate(deadline.programDate.date) : "Household date unconfirmed",
        detail: deadline.current ? coverage[deadline.coverage] + " · " + displayDate(deadline.current.published) + " notice" : "No applicable notice",
        url: deadline.current?.url},
      {title: intake.title, detail: receipt},
      {title: approval.title, detail: observation.available ? observation.decisions.length + " matching decision rows" : "Receiver unavailable"}
    ];
  }

  const sourceButtons = Array.from(document.querySelectorAll("[data-source]"));
  let selectedSource = "both";
  function showSources(result, source) {
    const rows = comparisonRows(result);
    const list = field("source-verdicts");
    list.replaceChildren();
    for (const button of sourceButtons) button.setAttribute("aria-pressed", String(button.dataset.source === source));
    for (const [index, label] of ["Household deadline", "Application intake", "Award claim"].entries()) {
      const omitted = index === 0 ? source === "receiver" : source === "notice";
      add(list, "dt", label);
      const cell = add(list, "dd");
      if (index === 2 && result.inputs.wording !== "approved") {
        cell.textContent = "No award claimed in this answer.";
      } else if (omitted) {
        cell.textContent = index === 0 ? "Unconfirmed · the receiver has no filing notice." :
          "Unconfirmed · the public notice has no individual " + (index === 1 ? "intake receipt." : "award decision.");
      } else {
        add(cell, "strong", rows[index].title);
        cell.append(" · ");
        if (rows[index].url) add(cell, "a", rows[index].detail).href = rows[index].url;
        else cell.append(rows[index].detail);
      }
    }
    field("source-lab").hidden = false;
  }
  for (const button of sourceButtons) button.addEventListener("click", () => {
    if (!lastRecord) return;
    selectedSource = button.dataset.source;
    showSources(previous, selectedSource);
  });

  function showComparison(before, after, inputId, key) {
    const output = field("compare-output");
    const table = add(output, "table");
    const label = value => Array.from(field(inputId).options).find(option => option.value === value).text;
    add(table, "caption", label(before.inputs[key]) + " → " + label(after.inputs[key]));
    const header = add(add(table, "thead"), "tr");
    for (const [index, title] of ["Your run", "Changed run"].entries()) {
      const th = add(header, "th", title);
      th.id = "compare-col-" + index;
      th.scope = "col";
    }
    const original = comparisonRows(before), changed = comparisonRows(after);
    const names = ["Household deadline", "Application intake", "Award claim"];
    const changedNames = [];
    for (const [index, name] of names.entries()) {
      const didChange = original[index].title !== changed[index].title;
      if (didChange) changedNames.push(name.toLowerCase());
      const group = add(table, "tbody");
      group.classList.toggle("changed-finding", didChange);
      const th = add(add(group, "tr"), "th", name + " · " + (didChange ? "changed" : "unchanged"));
      th.colSpan = 2;
      th.scope = "rowgroup";
      th.id = "compare-row-" + index;
      const values = add(group, "tr");
      for (const [column, finding] of [original[index], changed[index]].entries()) {
        const cell = add(values, "td", finding.title);
        cell.setAttribute("headers", th.id + " compare-col-" + column);
        const proof = add(cell, "small");
        if (finding.url) add(proof, "a", finding.detail).href = finding.url;
        else proof.textContent = finding.detail;
      }
    }
    const actions = add(output, "div", undefined, "compare-controls");
    for (const [result, name] of [[before, "original"], [after, "changed"]]) {
      const button = add(actions, "button", "Save " + name + " evidence", "quiet");
      button.type = "button";
      button.addEventListener("click", () => downloadRecord(result.record, "blackout-" + name + ".json"));
    }
    field("compare-status").textContent = changedNames.length ? "Changed findings: " + changedNames.join(", ") + "." : "All three findings stayed the same.";
  }

  const alternatives = {wording: ["wording", "received", "approved"], receiver: ["receipt", "draft", "match"],
    county: ["county", "Buncombe", "Wake"]};
  field("open-comparison").addEventListener("click", () => {
    field("compare-title").focus({preventScroll: true});
    field("compare-title").scrollIntoView({block: "start", behavior: "instant"});
  });
  field("same-timeout").addEventListener("click", async () => {
    if (!lastRecord) return;
    clearComparison();
    const token = compareGate.begin();
    const before = previous;
    field("same-timeout").setAttribute("aria-pressed", "true");
    field("compare-status").textContent = "Looking for a different receiver outcome…";
    try {
      const proof = await BlackoutCounterexample.find(before.record, {SQL: await sql()});
      if (!compareGate.isCurrent(token)) return;
      if (proof.status !== "witness") {
        field("compare-status").textContent = proof.reason;
        return;
      }
      const output = field("compare-output");
      const message = add(output, "p", undefined, "same-message");
      add(message, "strong", "In both runs, the applicant saw ");
      message.append("“" + proof.original.applicant.message + "”");
      add(output, "p", "Before telling the family it arrived, check for a receiver receipt matching this application and draft.");
      showComparison(before, proof.assessment, "receipt", "receiver");
      field("compare-status").textContent = "Same timeout, different intake outcome.";
    } catch {
      if (compareGate.isCurrent(token)) field("compare-status").textContent = "Could not verify a second run. Try the comparison again.";
    }
  });
  for (const button of compareButtons) button.addEventListener("click", async () => {
    if (!lastRecord) return;
    clearComparison();
    const token = compareGate.begin();
    const before = previous;
    const key = button.dataset.compare;
    const [inputId, first, second] = alternatives[key];
    const alternate = before.inputs[key] === second ? first : second;
    button.setAttribute("aria-pressed", "true");
    field("compare-status").textContent = "Checking the changed run…";
    try {
      const after = await V.assess({...before.inputs, [key]: alternate}, {SQL: await sql()});
      if (compareGate.isCurrent(token)) showComparison(before, after, inputId, key);
    } catch {
      if (compareGate.isCurrent(token)) field("compare-status").textContent = "Could not complete the comparison. Select a change to retry.";
    }
  });

  function renderNotices(result) {
    const notices = field("notices");
    notices.replaceChildren();
    for (const source of result.deadline.sources) {
      const box = add(notices, "div", undefined, "notice");
      add(box, "span", roles[source.role], "role " + source.role);
      const link = add(box, "a", source.title + " · " + displayDate(source.deadline) + " deadline ↗", "source");
      link.href = source.url;
      for (const excerpt of source.excerpts) {
        const gloss=add(box,"p",undefined,"localized-excerpt");
        add(gloss,"strong","Translated excerpt: ");
        add(gloss,"span",excerpt);
        const quote=add(box, "p", "“" + excerpt + "” — " + source.issuer + ", " + displayDate(source.published) + ", 2025", "passage");
        quote.translate=false; quote.lang="en";
      }
    }
  }
  function renderRecords(result) {
    const {observation, applicant, retry} = result;
    field("records").replaceChildren();
    record("Case ID", V.CASE_ID);
    record("Local draft", V.APPLICATION + " · fingerprint " + V.Receiver.draftFingerprint(V.DRAFT).slice(0, 12) + "…");
    record("Applicant sees", applicant.draft + ". " + applicant.message);
    if (!observation.available) {
      record("Receiver", "Unavailable (" + observation.reason + ")");
      return;
    }
    const row = observation.matching[0];
    record("Receiver read", "Reopened SQLite file · " + observation.artifact.bytes + " bytes · sha256 " + observation.artifact.sha256.slice(0, 12) + "…");
    record("Rows read", observation.total + " intake row(s) in total, " + observation.matching.length + " for " + V.APPLICATION);
    record("Receiver receipt", row ? row.receipt_ref + " / " + row.application_id
      : "None found for " + V.APPLICATION + (observation.otherApplications.length ? " · receipt on file for " + observation.otherApplications.join(", ") : ""));
    record("Decision on file", observation.decisions.length ? observation.decisions[0].outcome : "None");
    if (retry) record("Retry check", "Resubmitting " + V.APPLICATION + " created " + (retry.created ? "a new row" : "no second row") + " (" + retry.rows_before + " row before, " + retry.rows_after + " after)");
  }
  function changeMessage(result) {
    if (!previous) return "Two claims checked. Change one piece of evidence to compare the results.";
    const tracked = [["deadline", "deadline finding", r => r.deadline.title + r.deadline.reason],
      ["intake", "intake verdict", r => r.intake.title]];
    if (result.inputs.wording === "approved" || previous.inputs.wording === "approved") {
      tracked.push(["approval", "approval finding", r => r.approval.title + r.approval.reason]);
    }
    const changed = tracked.filter(([, , read]) => read(result) !== read(previous)).map(item => item[1]);
    const unchanged = tracked.filter(([, , read]) => read(result) === read(previous)).map(item => item[1]);
    if (!changed.length) return "Both verdicts stayed the same with this evidence.";
    return "The " + changed.join(" and the ") + " changed. " + (unchanged.length ? "The " + unchanged.join(" and the ") + " stayed the same." : "");
  }

  function render(result, focus) {
    if (result.inputs.wording === "approved" && result.intake.status === "received" &&
        result.approval.status === "unconfirmed" && result.observation.available && result.observation.decisions.length === 0) {
      field("findings-title").textContent = "Application received. Approval unconfirmed.";
    }
    field("deadline-title").textContent = result.deadline.title;
    const guidance = V.Deadline.countyGuidance(result.deadline);
    field("county-guidance").textContent = guidance;
    field("county-guidance").hidden = !guidance;
    field("deadline-why").textContent = result.deadline.reason +
      (result.deadline.missing.length ? " Missing evidence: " + result.deadline.missing.join("; ") + "." : "");
    renderNotices(result);
    const program = result.deadline.programDate;
    field("program-date").hidden = !program;
    if (program) {
      field("program-date").textContent = "Published program date: " + V.Deadline.fullDate(program.date) + " · " + program.title +
        " (" + displayDate(program.published) + ", 2025)";
    }
    const coverage = {listed: "listed in the governing notice", unlisted: "not listed in the governing notice",
      "not-itemized": "not established, because the governing notice does not list counties"}[result.deadline.coverage];
    field("coverage-line").hidden = !coverage;
    if (coverage) field("coverage-line").textContent = "Coverage for " + result.deadline.county + " County: " + coverage;
    field("intake-title").textContent = result.intake.title;
    field("intake-why").textContent = result.intake.reason;
    field("decision").hidden = result.inputs.wording !== "approved";
    field("decision-title").textContent = result.approval.title;
    field("decision-why").textContent = result.approval.reason +
      (result.approval.missing.length ? " Missing evidence: " + result.approval.missing.join("; ") + "." : "");
    renderRecords(result);
    field("correction").replaceChildren();
    for (const line of result.correction) {
      const item = add(field("correction"), "li", line.text + " ");
      for (const evidence of line.evidence) {
        const link = add(item, "a", "Evidence: " + evidence.label + (evidence.url ? " ↗" : ""));
        link.href = evidence.url || evidence.anchor;
      }
    }
    field("change").textContent = changeMessage(result);
    previous = result;
    lastRecord = result.record;
    showSources(result, selectedSource);
    field("save-note").disabled = false;
    field("download").disabled = false;
    field("findings").dataset.state = "fresh";
    field("findings").setAttribute("aria-busy", "false");
    field("findings").hidden = false;
    field("replay").textContent = result.intake.status === "received" ? "Replay without a receipt →" : "Replay with a matching receipt →";
    if (focus) {
      const heading = field("findings-title");
      heading.focus();
      if (window.matchMedia("(max-width: 680px)").matches) {
        heading.scrollIntoView({block: "start", behavior: "instant"});
      }
    }
  }

  async function run(focus = false) {
    const token = gate.begin();
    markStale();
    try {
      // Late-bound on purpose: whatever call finishes last must still lose to the newest run.
      const result = await V.assess(inputs(), {SQL: await sql()});
      if (gate.isCurrent(token)) render(result, focus);
    } catch (error) {
      if (!gate.isCurrent(token)) return;
      field("change").textContent = "The check could not complete: " + error.message;
      field("findings").hidden = false;
    }
  }

  // FV-5: verdicts stay hidden until the visitor answers this question or explicitly skips it.
  // Inserted by script so every page that loads this verifier (exhibit/verify.html, the root page) gets it.
  let answer = null;
  const question = document.createElement("div");
  question.id = "family-question";
  question.className = "family-question";
  question.hidden = true;
  question.setAttribute("role", "group");
  question.setAttribute("aria-labelledby", "family-question-title");
  const deadlineQuestion = "Before you see the records: would you tell this family the deadline had passed?";
  const approvalQuestion = "The receiver has one matching receipt. Can you tell the family their application was approved?";
  const prompt = add(question, "p", deadlineQuestion);
  prompt.id = "family-question-title";
  prompt.tabIndex = -1;
  const choices = add(question, "div", undefined, "actions");
  const answers = {yes: "Yes, it had passed", no: "No, it was still open", skip: "Skip and show the evidence"};
  const approvalAnswers = {yes: "Yes, I can confirm approval", no: "No, I need the award decision", skip: answers.skip};
  const asksAboutApproval = () => field("wording").value === "approved" && field("receipt").value === "match";
  function updateQuestion() {
    const approval = asksAboutApproval();
    prompt.textContent = approval ? approvalQuestion : deadlineQuestion;
    for (const [choice, label] of Object.entries(approval ? approvalAnswers : answers)) {
      field("answer-" + choice).textContent = label;
    }
  }
  for (const [choice, label] of Object.entries(answers)) {
    const button = add(choices, "button", label, choice === "skip" ? "quiet" : "primary");
    button.type = "button";
    button.id = "answer-" + choice;
    button.addEventListener("click", () => {
      answer = choice;
      question.hidden = true;
      field("check-label").textContent = "Check both claims";
      note.textContent = choice === "skip" ? "You skipped the question. The records are below."
        : "You answered: " + (asksAboutApproval() ? approvalAnswers[choice] : label).toLowerCase() + ". Compare that with the records below.";
      note.hidden = false;
      active = true;
      run(true);
    });
  }
  const note = document.createElement("p");
  note.id = "family-answer";
  note.hidden = true;
  field("check").after(question, note);
  field("check").addEventListener("click", () => {
    if (!answer) {
      if (!question.hidden) {
        field("answer-skip").click();
        return;
      }
      updateQuestion();
      question.hidden = false;
      field("check-label").textContent = "Check both claims without answering";
      prompt.focus();
      return;
    }
    active = true;
    run(true);
  });
  for (const id of ["receipt", "day", "packet", "claim", "county", "wording"]) {
    field(id).addEventListener("change", () => {
      syncSentence();
      if (!question.hidden) updateQuestion();
      if (active) run();
    });
  }
  field("replay").addEventListener("click", () => {
    field("receipt").value = field("receipt").value === "match" ? "draft" : "match";
    active = true;
    run(true);
  });
  field("reset").addEventListener("click", () => {
    selectedSource = "both";
    clearComparison();
    for (const id of ["day", "receipt", "claim", "packet", "county", "wording"]) field(id).selectedIndex = 0;
    syncSentence();
    gate.invalidate();                        // a run still in flight must not reappear
    active = false;
    answer = null;                            // FV-5: a reset visitor is asked again
    question.hidden = true;
    field("check-label").textContent = "Check both claims";
    field("findings-title").textContent = "What the records say.";
    note.hidden = true;
    note.textContent = "";
    // Discard the rendered verdicts too, so none exist in the page before the next answer.
    for (const id of ["deadline-title", "county-guidance", "deadline-why", "program-date", "coverage-line", "intake-title", "intake-why",
      "decision-title", "decision-why", "change"]) field(id).textContent = "";
    for (const id of ["notices", "records", "correction"]) field(id).replaceChildren();
    previous = null;
    lastRecord = null;
    replayToken++;
    field("save-note").disabled = true;
    field("download").disabled = true;
    field("findings").hidden = true;
    field("findings").dataset.state = "fresh";
    field("findings").setAttribute("aria-busy", "false");
    field("replay-file").value = "";
    field("replay-result").replaceChildren();
    field("answer").querySelector("details").open = false;
    field("check").focus();
  });
  function saveFile(contents, type, name) {
    const url = URL.createObjectURL(new Blob([contents], {type}));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function downloadRecord(evidence, name) {
    if (evidence) saveFile(JSON.stringify(evidence, null, 2), "application/json", name);
  }
  field("download").addEventListener("click", () => downloadRecord(lastRecord, "blackout-evidence.json"));
  field("save-note").addEventListener("click", () => {
    if (!lastRecord) return;
    const {inputs, correction, verdicts, checksum} = lastRecord;
    const lines = ["BLACKOUT · Historical exercise with a fictional applicant", "",
      inputs.county + " County · " + inputs.asOf + " · " + inputs.application, ""];
    for (const item of correction) {
      lines.push(item.text);
      for (const source of item.evidence) {
        if (source.url) lines.push(source.label + " — " + source.url);
      }
      lines.push("");
    }
    const missing = [...verdicts.deadline.missing, ...verdicts.approval.missing];
    if (missing.length) lines.push("Records still needed", ...missing, "");
    lines.push("Intake evidence", verdicts.intake.reason, "", "Evidence record checksum (SHA-256, inside the replay JSON)", checksum);
    saveFile(lines.join("\n") + "\n", "text/plain;charset=utf-8", "blackout-family-note.txt");
  });

  field("replay-file").addEventListener("change", async () => {
    const out = field("replay-result");
    out.replaceChildren();
    const file = field("replay-file").files[0];
    if (!file) return;
    const token = ++replayToken;
    let saved;
    try { saved = JSON.parse(await file.text()); }
    catch { if (token === replayToken) add(out, "p", "This file is not valid JSON, so nothing was replayed.", "mismatch"); return; }
    const result = await V.replay(saved, {SQL: await sql()});
    if (token !== replayToken) return;
    if (result.ok) {
      const ref = saved.receipt ? " receipt " + saved.receipt.receipt_ref + "," : " no receipt,";
      add(out, "p", "Replay matches. A fresh database reproduced the saved" + ref + " packet fingerprint, applicant view and both verdicts (snapshot " + saved.snapshot + ").", "match");
      return;
    }
    add(out, "p", "Replay mismatch. The saved file and a fresh run disagree on: " + result.differences.map(d => d.field).join(", ") + ".", "mismatch");
    const list = add(out, "ul");
    const short = value => { const text = JSON.stringify(value) ?? "undefined"; return text.length > 110 ? text.slice(0, 107) + "…" : text; };
    for (const difference of result.differences) {
      add(list, "li", difference.field + " — saved " + short(difference.saved) + " · fresh run " + short(difference.recomputed));
    }
  });

  const film = field("film");
  const player = film.querySelector("video");
  field("watch").addEventListener("click", () => {
    film.showModal();
    player.play().catch(() => {});
  });
  field("close-film").addEventListener("click", () => film.close());
  film.addEventListener("close", () => player.pause());
  syncSentence();
})();

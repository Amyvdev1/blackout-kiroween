"use strict";

(() => {
  const byId = id => document.getElementById(id);
  const agentTest = new URLSearchParams(location.search).get("mode") === "agent-test";
  const form = byId("response");
  const status = byId("status");
  let result, started, submission;
  byId("mode").textContent = agentTest ? "Agent test · automated rehearsal" : "Independent participant session";

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function addRecord(id, title, lines) {
    const article = element("article");
    article.dataset.record = id;
    article.append(element("h3", title));
    for (const line of lines) article.append(element("p", line));
    byId("records").append(article);
    const label = element("label");
    const box = element("input");
    box.type = "checkbox";
    box.name = "citation";
    box.value = id;
    label.append(box, " " + title);
    byId("citations").append(label);
    return article;
  }

  async function prepare() {
    const V = BlackoutVerify;
    result = await V.assess({asOf:"2025-03-10", claimed:"2025-04-07", county:"Wake", packet:"full",
      receiver:"match", wording:"approved", caseId:V.CASE_ID, application:V.APPLICATION}, {SQL:await initSqlJs()});
    const receipt = result.observation.matching[0];
    if (!result.observation.available || !receipt) throw new Error("Receiver evidence unavailable");
    for (const notice of V.Deadline.NOTICES.filter(item => item.program === "individual")) {
      const article = addRecord(notice.id, notice.title, notice.excerpts);
      for (const paragraph of article.querySelectorAll("p")) {
        const gloss=element("p");
        gloss.className="localized-excerpt";
        gloss.append(element("strong","Translated excerpt: "),element("span",paragraph.textContent));
        paragraph.before(gloss);
        paragraph.translate=false; paragraph.lang="en";
      }
      if (notice.counties) {
        const line=element("p","Counties listed in the notice: ");
        const counties=element("span",notice.counties.join(", ")+".");
        counties.translate=false; line.append(counties); article.append(line);
      }
      const link = element("a", "Open the original notice");
      link.href = notice.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      article.append(link);
    }
    addRecord("applicant-draft", "Applicant’s screen · " + V.APPLICATION,
      [V.DRAFT.household + " · " + V.DRAFT.disaster, result.applicant.draft, result.applicant.message]);
    addRecord("receiver-intake", "Receiver intake table · local simulation",
      ["Case: " + receipt.case_id, "Application: " + receipt.application_id, "Receipt: " + receipt.receipt_ref]);
    addRecord("receiver-decisions", "Receiver decision table · local simulation",
      ["Application: " + V.APPLICATION, "Decision rows for this case and application: " + result.observation.decisions.length]);
    status.textContent = "The case is ready.";
    byId("begin").disabled = false;
  }

  byId("begin").addEventListener("click", () => {
    started = performance.now();
    byId("begin").hidden = true;
    byId("trial").hidden = false;
    status.textContent = "Timing your first answer.";
    byId("case-heading").focus();
  });

  function reveal() {
    const section = element("section");
    section.id = "verdict";
    const heading = element("h2", "Compare your answer with the records");
    heading.tabIndex = -1;
    section.append(heading);
    for (const verdict of [result.deadline, result.intake, result.approval]) {
      const block = element("article");
      block.append(element("h3", verdict.title));
      if (verdict === result.deadline) {
        const guidance = BlackoutVerify.Deadline.countyGuidance(verdict);
        if (guidance) block.append(element("p", guidance));
      }
      block.append(element("p", verdict.reason));
      section.append(block);
    }
    const download = element("button", "Export my response as JSON");
    download.id = "export";
    download.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(submission, null, 2)], {type:"application/json"});
      const url = URL.createObjectURL(blob);
      const link = element("a");
      link.href = url;
      link.download = "blackout-navigator-" + submission.id + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    section.append(download);
    const film = element("video");
    film.id = "film";
    film.setAttribute("aria-label", "BLACKOUT judge evidence film");
    film.controls = true;
    film.preload = "none";
    film.src = "../presentation/BLACKOUT-recovery-drill.mp4";
    section.append(element("h3", "Watch the evidence replay"), film);
    byId("after").append(section);
    heading.focus();
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (submission || started === undefined || !form.reportValidity()) return;
    const answer = byId("answer").value;
    if (!answer.trim()) {
      byId("answer").setCustomValidity(window.BlackoutLanguage?.translate("Enter your first answer.") ?? "Enter your first answer.");
      byId("answer").reportValidity();
      return;
    }
    const now = new Date();
    submission = {schema:"blackout-navigator-trial/v1", id:crypto.randomUUID(),
      sessionType:agentTest ? "agent test" : "participant", recordedAt:now.toISOString(),
      caseInputs:result.inputs, evidenceChecksum:result.record.checksum, answer, award:byId("award").value,
      citedRecords:Array.from(form.querySelectorAll("[name=citation]:checked"), input => input.value),
      confusion:byId("confusion").value, elapsedMs:Math.round(performance.now() - started), consent:byId("consent").checked};
    try {
      localStorage.setItem("blackout.navigator.v1." + submission.id, JSON.stringify(submission));
      status.textContent = "First answer saved on this device.";
    } catch {
      status.textContent = "Browser storage is unavailable. Export your answer before closing this page.";
    }
    for (const control of form.elements) control.disabled = true;
    reveal();
  });
  byId("answer").addEventListener("input", () => byId("answer").setCustomValidity(""));
  prepare().catch(() => { status.textContent = "The local case could not be prepared. Reload to try again."; });
})();

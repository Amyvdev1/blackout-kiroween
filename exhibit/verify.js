"use strict";
(() => {
  const field = id => document.getElementById(id);
  const displayDate = iso => new Intl.DateTimeFormat("en-US", {
    month:"long", day:"numeric", timeZone:"UTC"
  }).format(new Date(iso + "T12:00:00Z"));
  const notices = [
    {id:"nc-ia-0306", program:"individual", published:"2025-03-06", deadline:"2025-03-08",
      title:"Governor’s Office · March 6 reminder", url:"https://governor.nc.gov/news/press-releases/2025/03/06/governor-stein-issues-reminder-about-upcoming-federal-deadlines-hurricane-helene-support"},
    {id:"nc-ia-0307", program:"individual", published:"2025-03-07", deadline:"2025-04-07", replaces:"nc-ia-0306",
      title:"NC Department of Public Safety · March 7 extension", url:"https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance"},
    {id:"nc-pa-0311", program:"public", published:"2025-03-11", deadline:"2025-04-07",
      title:"NC Department of Public Safety · March 11 public assistance notice", url:"https://www.ncdps.gov/news/press-releases/2025/03/11/governor-stein-announces-30-day-fema-extension-fema-public-assistance-program"}
  ];
  // Front-end examples for the historical exercise. Kiro's live receiver can replace this adapter.
  const application = "DEMO-017";
  const samples = {draft:null,match:{id:"SIM-R44",application:"DEMO-017"},other:{id:"SIM-R45",application:"DEMO-018"}};
  let previous = null;
  function assess() {
    const asOf = field("day").value, claimed = field("claim").value;
    const suppliedProgram = field("packet").value === "full" ? "individual" : "public";
    const sources = notices.filter(n => n.program === suppliedProgram && n.program === "individual" && n.published <= asOf);
    const current = sources.find(n => !sources.some(other => other.replaces === n.id));
    const supported = current?.deadline === claimed;
    let title = "No applicable notice";
    let reason = "This packet provides no Individual Assistance notice applicable on the selected day. Public Assistance is a different program.";
    if (current) {
      title = supported ? "Supported as of " + displayDate(asOf) : sources.some(n => n.deadline === claimed) ? "Outdated deadline" : "Unsupported date";
      reason = "The applicable notice on " + displayDate(asOf) + " set the deadline at " + displayDate(current.deadline) + ", 2025.";
    }
    const receipt = samples[field("receipt").value];
    const matched = receipt?.application === application;
    const intake = {title:matched ? "Received in this simulation" : "Submission unconfirmed",
      reason:matched ? "The simulated receiver saved this application before the acknowledgment was lost. This establishes intake only." :
        receipt ? "The receipt belongs to a different application. This application’s status is still unknown." :
        "The local draft records what was saved on the applicant’s side. Receiver confirmation is missing."};
    return {version:"blackout-answer-preview-1",asOf,claimed,case:"North Carolina Helene · Buncombe County · Individual Assistance",
      application,receiverMode:"illustrative fixtures",receipt,deadline:{title,reason,sources},intake};
  }
  function record(label,value) {
    const term = document.createElement("dt"), description = document.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    field("records").append(term,description);
  }
  function show(focus=false) {
    const result = assess();
    field("deadline-title").textContent = result.deadline.title;
    field("deadline-why").textContent = result.deadline.reason;
    field("notices").replaceChildren();
    for (const source of result.deadline.sources) {
      const link = document.createElement("a");
      link.className = "source";
      link.href = source.url;
      link.textContent = source.title + " · " + displayDate(source.deadline) + " deadline ↗";
      field("notices").append(link);
    }
    field("intake-title").textContent = result.intake.title;
    field("intake-why").textContent = result.intake.reason;
    field("records").replaceChildren();
    record("Local draft",application);
    record("Receiver receipt",result.receipt ? result.receipt.id + " / " + result.receipt.application : "None available");
    let message = "Two claims checked. Change one piece of evidence to compare the results.";
    if (previous) {
      const deadlineChanged = result.deadline.title !== previous.deadline.title || result.deadline.reason !== previous.deadline.reason;
      const intakeChanged = result.intake.title !== previous.intake.title;
      if (deadlineChanged && !intakeChanged) message = "The deadline finding changed. The intake verdict stayed the same.";
      else if (!deadlineChanged && intakeChanged) message = "The intake verdict changed. The deadline finding stayed the same.";
      else if (!deadlineChanged && !intakeChanged) message = "Both verdicts stayed the same with this evidence.";
    }
    field("change").textContent = message;
    previous = result;
    field("findings").hidden = false;
    field("replay").textContent = result.receipt?.application === application ? "Replay without a receipt →" : "Replay with a matching receipt →";
    if (focus) field("findings-title").focus();
  }
  field("check").addEventListener("click",() => show(true));
  field("reset").addEventListener("click", () => {
    for (const id of ["day","receipt","claim","packet"]) field(id).selectedIndex = 0;
    field("claimed-text").textContent = displayDate(field("claim").value);
    field("findings").hidden = true;
    field("answer").querySelector("details").open = false;
    previous = null;
    field("check").focus();
  });
  const film = field("film");
  const player = film.querySelector("video");
  field("watch").addEventListener("click", () => {
    film.showModal();
    player.play().catch(() => {});
  });
  field("close-film").addEventListener("click", () => film.close());
  film.addEventListener("close", () => player.pause());
  for (const id of ["receipt","day","packet","claim"]) field(id).addEventListener("change",() => {
    field("claimed-text").textContent = displayDate(field("claim").value);
    if (previous) show();
  });
  field("replay").addEventListener("click",() => {
    field("receipt").value = field("receipt").value === "match" ? "draft" : "match";
    show(true);
  });
  field("download").addEventListener("click",() => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(assess(),null,2)],{type:"application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "blackout-evidence.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  });
})();

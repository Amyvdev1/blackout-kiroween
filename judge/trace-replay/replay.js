"use strict";

// The saved stdout is the fixture. The browser only selects the relevant line.
const recording = window.blackoutTraceRecording;
const spec = ".kiro/specs/persisted-intake/requirements.md";
const test = "exhibit/check-intake.cjs";
const checker = "exhibit/check-spec-trace.cjs";
const github = "https://github.com/Amyvdev1/blackout-kiroween/blob/";
let assertionPresent = true;
const byId = id => document.getElementById(id);

function show({command, title, output, full, context, description, file, fail = false}) {
  byId("command").textContent = command;
  byId("title").textContent = title;
  byId("output").textContent = output;
  byId("full-output").textContent = full;
  byId("where").textContent = context;
  byId("detail-description").textContent = description;
  byId("source-link").href = github + file;
  byId("pane").dataset.state = fail ? "fail" : "pass";
}

function archiveContext() {
  return "Archive 12274e4 · assertion " + (assertionPresent ? "present" : "removed");
}

function readRule() {
  const excerpt = recording.rule.match(/SYSTEM SHALL report that the household's Individual Assistance deadline is not established/)[0];
  show({command: spec, title: "R-program · lines 41–44", output: excerpt, full: recording.rule,
    description: "Complete archived requirement", context: archiveContext(),
    file: recording.archive + "/" + spec + "#L41-L45"});
}

function removeAssertion() {
  assertionPresent = false;
  show({command: test, title: "Removed from the temporary copy", output: "- " + recording.assertion.trim(),
    full: recording.assertion, description: "Original assertion at line 187",
    context: archiveContext(), file: recording.archive + "/" + test + "#L187", fail: true});
}

function showTrace(key) {
  const run = recording.traces[key];
  const lines = run.stdout.trimEnd().split("\n");
  const result = lines[lines.length - 1];
  const fail = run.exit !== 0;
  const release = key === "current";
  let title = "Archived trace · exit 0";
  if (fail) title = result + " · exit " + run.exit;
  if (release) title = "Recorded release 609633f · exit 0";
  const context = release ? "Film reference 609633f · 34c4336 also passed with 34 IDs across 4 specs." : archiveContext();
  show({command: "node " + checker, title, output: fail ? lines.find(l => l.startsWith("FAIL  R-program")) : result,
    full: run.stdout, description: "Complete recorded Node output · exit " + run.exit, context,
    file: (release ? recording.recordedRelease : recording.archive) + "/" + checker, fail});
}

byId("source").addEventListener("click", readRule);
byId("remove").addEventListener("click", removeAssertion);
byId("trace").addEventListener("click", () => showTrace(assertionPresent ? "restore" : "trace"));
byId("restore").addEventListener("click", () => { assertionPresent = true; showTrace("restore"); });
byId("current").addEventListener("click", () => showTrace("current"));
readRule();

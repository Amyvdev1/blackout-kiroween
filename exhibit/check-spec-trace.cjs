"use strict";
/*
 * Requirement trace for every .kiro/specs/<feature>/requirements.md.
 *
 * A heading that consists only of an ID (`### R-commit`, `### FV-6`) defines a requirement. An ID counts as covered
 * only when at least one assertion in the test files carries it as a tag, for example:
 *     assert.equal(seen.total, 1, "[R-retry] resubmitting never adds a second intake row");
 * A test name that merely mentions an ID is reported but does not count: a name checks nothing.
 * The script fails on an uncovered ID, an ID defined twice, or an assertion tag naming an ID no spec defines.
 * Specs without ID-only headings (for example `### REQ-1 Zero acceptable candidates`) are listed as not traced.
 * Node only, no dependencies. Run from anywhere: node exhibit/check-spec-trace.cjs
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const SPECS = path.join(root, ".kiro", "specs");
const TESTS = ["exhibit/check-intake.cjs", "exhibit/check-verify-ui.cjs", "exhibit/check-first-visit.cjs",
  "exhibit/check-plan-explanations.cjs", "tests/test_already_delivered.py", "exhibit/check-properties.cjs"]
  .map(file => path.join(root, file));
const ID = "[A-Z]{1,3}-[a-z0-9]+(?:-[a-z0-9]+)*";
const relative = file => path.relative(root, file).replace(/\\/g, "/");

function readSpecs() {
  const specs = [];
  for (const name of fs.readdirSync(SPECS).sort()) {
    const file = path.join(SPECS, name, "requirements.md");
    if (!fs.existsSync(file)) continue;
    const ids = [...fs.readFileSync(file, "utf8").matchAll(new RegExp("^### (" + ID + ")\\s*$", "gm"))].map(match => match[1]);
    specs.push({name, file, ids});
  }
  return specs;
}

function scan(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const found = [];
  let current = "(outside a test() block)";
  lines.forEach((line, index) => {
    // JavaScript `test("…")` blocks and Python `def test_…(self):` methods both name a test.
    const name = /^\s*test\("([^"]+)"/.exec(line) || /^\s*def (test_\w+)\(/.exec(line);
    if (name) {
      current = name[1];
      for (const match of current.matchAll(new RegExp("(?:^|\\s)(" + ID + ")(?=\\s|$)", "g"))) {
        found.push({kind: "name", id: match[1], test: current, file, line: index + 1});
      }
    }
    // Node `assert.equal(` / `assert(` and Python unittest `self.assertEqual(`. A Python message often sits on the next
    // line, so the call is read until its parentheses close (counted outside quotes, at most 8 lines).
    if (!/\bassert(?:\.\w+|\w+)?\s*\(/.test(line)) return;
    let call = "", depth = 0;
    for (let next = index; next < Math.min(lines.length, index + 8); next++) {
      const text = lines[next];
      call += text + "\n";
      let quote = null;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; }
        else if (c === '"' || c === "'" || c === "`") quote = c;
        else if (c === "(") depth++;
        else if (c === ")") depth--;
      }
      if (depth <= 0) break;
    }
    for (const match of call.matchAll(new RegExp("\\[(" + ID + ")\\]", "g"))) {
      found.push({kind: "assertion", id: match[1], test: current, file, line: index + 1});
    }
  });
  return found;
}

const specs = readSpecs();
const problems = [];
const missingTests = TESTS.filter(file => !fs.existsSync(file));
for (const file of missingTests) problems.push("Test file not found: " + relative(file));
const found = TESTS.filter(file => fs.existsSync(file)).flatMap(scan);
const all = specs.flatMap(spec => spec.ids.map(id => ({id, spec: spec.name})));
const defined = new Set(all.map(item => item.id));
for (const id of defined) {
  const where = all.filter(item => item.id === id).map(item => item.spec);
  if (where.length > 1) problems.push("Requirement ID defined more than once: " + id + " (" + where.join(", ") + ")");
}
if (!defined.size) problems.push("No ID-only `### …` requirement headings found under " + relative(SPECS));

console.log("tests: " + TESTS.map(relative).join(", "));
for (const spec of specs) {
  console.log("\n" + relative(spec.file) + " (" + (spec.ids.length ? spec.ids.length + " IDs" : "no ID-only headings, not traced") + ")");
  for (const id of spec.ids) {
    const assertions = found.filter(item => item.kind === "assertion" && item.id === id);
    const names = found.filter(item => item.kind === "name" && item.id === id);
    console.log((assertions.length ? "COVERED " : "MISSING ") + id.padEnd(16) + " " + String(assertions.length).padStart(2) +
      " tagged assertion(s), " + String(names.length).padStart(2) + " test name(s)");
    for (const item of assertions) console.log("           " + relative(item.file) + ":" + item.line + "  " + item.test.slice(0, 90));
    if (!assertions.length) {
      problems.push(id + " has no tagged assertion" + (names.length ? " (it appears only in test names, which check nothing)" : ""));
    }
  }
}
// Only bracketed tags are unambiguous. Free text in a test name ("SHA-256") can look like an ID, so names are
// counted for defined IDs only and never reported as unknown.
for (const item of found.filter(item => item.kind === "assertion" && !defined.has(item.id))) {
  problems.push("Unknown requirement ID [" + item.id + "] in an assertion at " + relative(item.file) + ":" + item.line);
}

console.log("");
if (problems.length) {
  for (const problem of problems) console.log("FAIL  " + problem);
  console.log("\nSPEC TRACE FAIL (" + problems.length + " problem(s))");
  process.exitCode = 1;
} else {
  const traced = specs.filter(spec => spec.ids.length).length;
  console.log("SPEC TRACE PASS: all " + defined.size + " requirement IDs in " + traced + " spec(s) are carried by tagged assertions; no unknown IDs.");
}

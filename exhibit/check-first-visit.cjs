"use strict";
/*
 * First-visit clarity checks (.kiro/specs/first-visit-clarity/requirements.md). Browser only.
 * Needs Node and Playwright (development-only), and Chrome or Edge via BLACKOUT_TEST_CHROME.
 * Serves the repository root over loopback so the root page and exhibit pages load as published.
 *
 * FV-6: on every exercise page, at 390 px wide, the case briefing states the visitor's role, the question to
 * investigate and the learning goal, comes before the first control, and is fully readable above that control.
 * "First control" = the first visible button, select, input or textarea in document order, excluding site
 * navigation inside <header> or <nav>. `exhibit/cases.html` is a case directory, not an exercise, so it is excluded.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {chromium} = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const EXERCISES = ["index.html", "exhibit/index.html", "exhibit/server.html", "exhibit/incident.html",
  "exhibit/verify.html", "exhibit/answers.html"];
const PARTS = {role: "Your role", question: "What you're deciding", goal: "What you'll learn"};
const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css",
  ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".vtt": "text/vtt"};

function serve() {
  const server = http.createServer((request, response) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(request.url, "http://local").pathname));
    if (!file.startsWith(ROOT)) { response.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { response.writeHead(404).end(); return; }
      response.writeHead(200, {"content-type": types[path.extname(file)] || "application/octet-stream"}).end(data);
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// Runs in the page: locate the briefing, its three statements and the first control, and measure them.
function measure(parts) {
  const visible = element => {
    if (!element || !element.getClientRects().length) return false;
    const style = getComputedStyle(element);
    return style.visibility !== "hidden" && Number(style.opacity) > 0;
  };
  const brief = document.querySelector(".case-opening");
  const controls = [...document.querySelectorAll("button, select, input:not([type=hidden]), textarea")]
    .filter(element => !element.closest("header, nav") && visible(element));
  const first = controls[0] || null;
  const box = element => { const r = element.getBoundingClientRect(); return {top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right}; };
  const statements = {};
  if (brief) {
    for (const [key, label] of Object.entries(parts)) {
      const strong = [...brief.querySelectorAll("strong")].find(node => node.textContent.trim().replace(/:$/, "") === label);
      const line = strong && strong.closest("p");
      statements[key] = line ? {text: line.textContent.replace(label, "").replace(/^[:\s]+/, "").trim(), visible: visible(line), box: box(line)} : null;
    }
  }
  return {
    viewport: innerWidth, briefFound: Boolean(brief), briefVisible: visible(brief), briefBox: brief ? box(brief) : null, statements,
    firstControl: first ? {tag: first.tagName.toLowerCase(), id: first.id, text: (first.textContent || first.value || "").trim().slice(0, 40), box: box(first)} : null,
    briefBeforeControl: brief && first ? Boolean(brief.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) : null,
  };
}

(async () => {
  const server = await serve();
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch({executablePath: process.env.BLACKOUT_TEST_CHROME || undefined});
  const report = process.argv.includes("--report");
  let failed = 0;
  try {
    for (const route of EXERCISES) {
      const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, reducedMotion: "reduce"});
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      try {
        await page.goto(base + route, {waitUntil: "domcontentloaded"});
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(measure, PARTS);
        if (report) console.log(route + " " + JSON.stringify(m));
        assert.ok(m.briefFound && m.briefVisible, "[FV-6] " + route + ": a visible case briefing exists");
        for (const [key, label] of Object.entries(PARTS)) {
          const s = m.statements[key];
          assert.ok(s && s.visible && s.text.length >= 8, "[FV-6] " + route + ": the briefing states " + key + " (" + label + ")");
          assert.ok(s.box.right <= m.viewport + 1 && s.box.left >= -1, "[FV-6] " + route + ": the " + key + " statement fits within 390 px");
        }
        assert.ok(m.firstControl, route + ": an exercise control exists");
        assert.equal(m.briefBeforeControl, true, "[FV-6] " + route + ": the briefing comes before the first control (" + m.firstControl.tag + "#" + m.firstControl.id + ")");
        const lowest = Math.max(...Object.values(m.statements).map(s => s.box.bottom));
        assert.ok(lowest <= m.firstControl.box.top + 1,
          "[FV-6] " + route + ": role, question and goal are readable without scrolling past the first control (" +
          Math.round(lowest) + " px vs " + Math.round(m.firstControl.box.top) + " px)");
        assert.deepEqual(errors, [], route + ": no page errors");
        console.log("PASS  FV-6 " + route + "  (briefing ends " + Math.round(lowest) + " px; first control " + m.firstControl.tag +
          (m.firstControl.id ? "#" + m.firstControl.id : "") + " at " + Math.round(m.firstControl.box.top) + " px)");
      } catch (error) {
        failed++;
        console.log("FAIL  FV-6 " + route + "\n      " + String(error.message).split("\n")[0]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log("\n" + (EXERCISES.length - failed) + " passed, " + failed + " failed, " + EXERCISES.length + " total");
  process.exitCode = failed ? 1 : 0;
})();

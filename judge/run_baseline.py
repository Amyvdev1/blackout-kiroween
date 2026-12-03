"""Run the five existing portfolio checks against this checkout on its own HTTP origin."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT.parents[1] / "judge"
NAMES = ["check-general-review", "check-county-release-dec02", "check-real-cases",
         "check-all-screens", "check-tool-directory"]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class ReviewServer(ThreadingHTTPServer):
    # Four browser profiles request the site's styles, scripts and images at once.
    request_queue_size = 128

def run(names, output, judge_entry):
    server = ReviewServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    results = []
    try:
        with tempfile.TemporaryDirectory(prefix="blackout-judge-") as folder:
            work = Path(folder)
            (work / "results").mkdir()
            for name in names:
                source = (SCRIPTS / (name + ".cjs")).read_text(encoding="utf-8-sig")
                source = source.replace("http://127.0.0.1:8792", base)
                source = source.replace('"../release/blackout-kiro-intake/exhibit"', json.dumps((ROOT / "exhibit").as_posix()))
                if name in {"check-all-screens", "check-real-cases"}:
                    # Edge may schedule screenshots slowly on the shared video workstation.
                    source, count = re.subn(r"(const page\s*=\s*await (?:browser|context)\.newPage\([^\n;]*\);)",
                                            r"\1 page.setDefaultTimeout(90000); page.setDefaultNavigationTimeout(90000);",
                                            source, count=1)
                    assert count == 1
                if name == "check-general-review":
                    old = 'await page.goto(pathToFileURL(path.join(base,"verify.html")).href);'
                    assert source.count(old) == 1, "Check the updated general-review entry point"
                    source = source.replace(old, 'const entry = await page.goto(' + json.dumps(base + "/exhibit/verify.html") +
                                            ', {waitUntil:"domcontentloaded"}); assert.equal(entry.status(), 200); '
                                            'assert.equal(await page.title(), "BLACKOUT — Did it arrive?");')
                if name == "check-all-screens" and judge_entry:
                    # The final order changes the root destination. Preserve every lab check.
                    old = 'await page.waitForURL("**/exhibit/index.html");'
                    assert source.count(old) == 1, "Recheck the portfolio harness root expectation"
                    source = source.replace(old, 'await page.locator("button#judge-start").waitFor();')
                    # Hash navigation completes before the recovery lab paints the selected mode.
                    marker = 'assert.equal(await page.locator(".green-console").getAttribute("data-active-mode"),name);'
                    assert source.count(marker) == 1
                    source = source.replace(marker, 'await page.locator(".green-console[data-active-mode=" + name + "]").waitFor();\n        ' + marker)
                    # Run the same four profiles in sequence on this shared workstation.
                    start, end = source.index("await Promise.all(["), source.index("]);", source.index("await Promise.all(["))
                    batch = source[start:end + 3]
                    profiles = [line.strip().rstrip(",") for line in batch.splitlines() if line.strip().startswith("review(")]
                    assert len(profiles) == 4
                    source = source.replace(batch, "\n    ".join("await " + profile + ";" for profile in profiles))
                runner = work / (name + ".cjs")
                runner.write_text(source, encoding="utf-8")
                print("RUN node " + runner.name, flush=True)
                cmd = subprocess.run(["node", str(runner)], cwd=ROOT, encoding="utf-8",
                                     errors="replace", stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                log = re.sub(r"\x1b\[[0-9;]*m", "", cmd.stdout).replace(str(work), "<runner>").strip()
                print(log, flush=True)
                results.append({"command": "node " + runner.name, "exit": cmd.returncode, "output": log})
                if output:
                    Path(output).write_text(json.dumps(results, indent=2), encoding="utf-8")
    finally:
        server.shutdown()
        server.server_close()
    return int(any(result["exit"] for result in results))

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--only", choices=NAMES)
    cli.add_argument("--output", type=Path)
    cli.add_argument("--judge-entry", action="store_true", help="Expect the new Helene judge entry at the root")
    args = cli.parse_args()
    raise SystemExit(run([args.only] if args.only else NAMES, args.output, args.judge_entry))

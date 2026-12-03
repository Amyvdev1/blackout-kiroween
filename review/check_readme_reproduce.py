"""Run the README's "Reproduce the headline" commands and check each result.

The README is treated as untrusted input. Only the four exact commands below may appear in the block. They run
without a shell, from the repository root, with a 300-second timeout. Standard library only.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HEADING = "## Reproduce the headline"
TIMEOUT = 300

# command text in the README -> (argument list to run, marker that must appear in the output)
ALLOWED = {
    "node exhibit/experiment-intake-boundary.cjs": (["node", "exhibit/experiment-intake-boundary.cjs"], "EXPERIMENT PASS"),
    "node exhibit/check-intake.cjs": (["node", "exhibit/check-intake.cjs"], "20 passed, 0 failed"),
    "node exhibit/check-spec-trace.cjs": (["node", "exhibit/check-spec-trace.cjs"], "SPEC TRACE PASS: all 34"),
    "python judge/sql_baseline.py": ([sys.executable, "judge/sql_baseline.py"], "does not establish approval"),
}


def extract_commands(readme):
    start = readme.find(HEADING)
    if start < 0:
        raise ValueError("README.md has no '" + HEADING + "' section")
    block = re.search(r"```[^\n]*\n(.*?)\n```", readme[start:], re.S)
    next_heading = readme.find("\n## ", start + len(HEADING))
    if not block or (next_heading >= 0 and start + block.start() > next_heading):
        raise ValueError("the 'Reproduce the headline' section has no code block")
    commands = []
    for line in block.group(1).splitlines():
        if line.strip():
            commands.append(line.split("#", 1)[0].strip())
    return commands


def main():
    try:
        commands = extract_commands((ROOT / "README.md").read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        print("FAIL " + str(error))
        return 1
    failures = []
    for command in commands:
        if command not in ALLOWED:
            failures.append(command)
            print("FAIL command not allowed: " + repr(command))
    if len(commands) != len(ALLOWED):
        print("FAIL the block holds %d commands but there are %d expected markers" % (len(commands), len(ALLOWED)))
        failures.append("count")
    for missing in ALLOWED:
        if commands.count(missing) != 1:
            print("FAIL command must appear exactly once: " + missing)
            failures.append(missing)
    if failures:
        return 1
    env = {key: value for key, value in os.environ.items() if key != "NODE_PATH"}
    env["PYTHONIOENCODING"] = "utf-8"
    for command in commands:
        args, marker = ALLOWED[command]
        try:
            run = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=TIMEOUT, env=env)
        except subprocess.TimeoutExpired:
            print("FAIL %s: no result within %d seconds" % (command, TIMEOUT))
            failures.append(command)
            continue
        except OSError as error:
            print("FAIL %s: could not start (%s)" % (command, error))
            failures.append(command)
            continue
        output = run.stdout.decode("utf-8", errors="replace")
        if run.returncode != 0:
            print("FAIL %s: exit %d" % (command, run.returncode))
            print("\n".join(output.splitlines()[-8:]))
            failures.append(command)
        elif marker not in output:
            print("FAIL %s: output lacks %r" % (command, marker))
            failures.append(command)
        else:
            print("PASS %s (found %r)" % (command, marker))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())

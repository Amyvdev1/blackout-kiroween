"""Reproduce the film's trace locally. Requires Git history, Node and Python 3."""
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SPEC = ".kiro/specs/persisted-intake/requirements.md"
TEST = "exhibit/check-intake.cjs"
CHECK = "exhibit/check-spec-trace.cjs"


def export_inputs(revision, destination):
    paths = [".kiro/specs", "exhibit/check-*.cjs", "tests/test_already_delivered.py"]
    result = subprocess.run(
        ["git", "archive", "--format=zip", revision, "--", *paths],
        cwd=ROOT, capture_output=True,
    )
    if result.returncode:
        raise RuntimeError(f"Git could not export {revision[:7]}. Use a full clone with the public review branch history.")
    with zipfile.ZipFile(io.BytesIO(result.stdout)) as archive:
        archive.extractall(destination)


def trace(folder, label, expected=None):
    result = subprocess.run(["node", CHECK], cwd=folder, capture_output=True, text=True, encoding="utf-8")
    output = result.stdout
    summary = output.strip().splitlines()[-1] if output.strip() else "(no stdout)"
    print(f"{label} · exit {result.returncode}\n  {summary}")
    if expected is None:
        if result.returncode:
            raise RuntimeError(result.stderr or output)
    elif result.returncode != expected["exit"] or output != expected["stdout"]:
        raise RuntimeError(f"{label} differs from the recorded stdout or exit code.")
    return summary


def main():
    serialized = (HERE / "recording.js").read_text(encoding="utf-8")
    data = json.loads(serialized.removeprefix("window.blackoutTraceRecording = ").strip().removesuffix(";"))
    with tempfile.TemporaryDirectory(prefix="blackout-trace-") as scratch:
        archive = Path(scratch) / "archive"
        export_inputs(data["archive"], archive)
        rule = (archive / SPEC).read_text(encoding="utf-8")
        if data["rule"] not in rule:
            raise RuntimeError("Recorded requirement differs from the archived source.")
        target = archive / TEST
        original = target.read_bytes()
        ending = b"\r\n" if b"\r\n" in original else b"\n"
        line = data["assertion"].encode() + ending
        if original.count(line) != 1:
            raise RuntimeError("Expected exactly one matching assertion in the archived test.")
        target.write_bytes(original.replace(line, b""))
        trace(archive, "12274e4 · assertion removed", data["traces"]["trace"])
        target.write_bytes(original)
        trace(archive, "12274e4 · assertion restored", data["traces"]["restore"])

        recorded = Path(scratch) / "film-release"
        export_inputs(data["recordedRelease"], recorded)
        reference = trace(recorded, "609633f · film release", data["traces"]["current"])

        confirmed = Path(scratch) / "confirmed-release"
        export_inputs(data["confirmedRelease"], confirmed)
        if trace(confirmed, "34c4336 · subsequent release") != reference:
            raise RuntimeError("The subsequent release has a different trace summary.")

    trace(ROOT, "Current checkout")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError) as error:
        sys.exit(str(error))

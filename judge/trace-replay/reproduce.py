"""Run the filmed trace using bundled Git source snapshots, or read the originals from Git."""
import argparse
import hashlib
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


SNAPSHOTS = {
    "12274e4": "2edf53ea4d8a38847c18bd0fcf64d9fa710a07b6811125eeb75e14df344f08a6",
    "609633f": "5ce6f221a5705486b5e7847a7a4ce324173f66154c1b063aa0ea6a2fca1e1d0a",
    "34c4336": "f2cc632dbb1ed24536a6ee4f11983c1055071841534c82a9306d4367b0cd3861",
}


def export_inputs(revision, destination, from_git):
    if not from_git:
        short = revision[:7]
        snapshot = (HERE / "inputs" / (short + ".zip")).read_bytes()
        if hashlib.sha256(snapshot).hexdigest() != SNAPSHOTS[short]:
            raise RuntimeError(f"Trace inputs for {short} differ from the released snapshot.")
        with zipfile.ZipFile(io.BytesIO(snapshot)) as archive:
            if archive.comment.decode("ascii") != revision:
                raise RuntimeError(f"Unexpected Git revision in {short} snapshot.")
            archive.extractall(destination)
        return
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-git", action="store_true", help="re-export inputs from the historical Git commits")
    args = parser.parse_args()
    serialized = (HERE / "recording.js").read_text(encoding="utf-8")
    data = json.loads(serialized.removeprefix("window.blackoutTraceRecording = ").strip().removesuffix(";"))
    with tempfile.TemporaryDirectory(prefix="blackout-trace-") as scratch:
        archive = Path(scratch) / "archive"
        export_inputs(data["archive"], archive, args.from_git)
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
        export_inputs(data["recordedRelease"], recorded, args.from_git)
        reference = trace(recorded, "609633f · film release", data["traces"]["current"])

        confirmed = Path(scratch) / "confirmed-release"
        export_inputs(data["confirmedRelease"], confirmed, args.from_git)
        if trace(confirmed, "34c4336 · subsequent release") != reference:
            raise RuntimeError("The subsequent release has a different trace summary.")

    trace(ROOT, "Current checkout")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError) as error:
        sys.exit(str(error))

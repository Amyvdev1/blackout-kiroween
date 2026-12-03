"""Check that a receipt substituted for an award decision fails the approval property."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile

here = Path(__file__).resolve().parent
source = here / "../../exhibit"
files = ["verify-case.js", "verify-hash.js", "verify-receiver.js", "verify-deadline.js",
         "check-properties.cjs", "vendor/sql-asm.js"]
results = {}
with tempfile.TemporaryDirectory() as temp:
    target = Path(temp)
    (target/"vendor").mkdir()
    for name in files:
        shutil.copyfile(source/name, target/name)
    code = target/"verify-case.js"
    original = code.read_bytes()
    marker = b"const decision = observation.decisions[0];"
    assert original.count(marker) == 1
    for variant in ["receipt-as-award", "restored"]:
        if variant == "receipt-as-award":
            code.write_bytes(original.replace(marker, marker.replace(b";", b' || (observation.matching[0] && {outcome:"approved"});')))
        else:
            code.write_bytes(original)
        args = ["node", "check-properties.cjs", "--seed", "671502", "--cases", "40", "--only", "PBT-approval"]
        check = subprocess.run(args, cwd=target, capture_output=True, text=True)
        results[variant] = {"command":args, "exit":check.returncode, "output":check.stdout+check.stderr}
    assert results["receipt-as-award"]["exit"] == 1 and "FAIL  PBT-approval" in results["receipt-as-award"]["output"]
    assert results["restored"]["exit"] == 0 and "PASS  PBT-approval" in results["restored"]["output"]
    assert original == (source/"verify-case.js").read_bytes() == code.read_bytes()
(here/"approval-fail-pass.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
for variant, details in results.items():
    print(variant, details["output"])

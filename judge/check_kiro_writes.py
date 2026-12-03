"""Verify three public files against successful native writes in Kiro's local store."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / ".kiro/evidence/sessions/content-receipts.json"
EXCERPTS = MANIFEST.with_name("write-event-excerpts.json")
FILES = (
    ".kiro/steering/product.md",
    ".kiro/specs/invariant-properties/design.md",
    "exhibit/check-properties.cjs",
)


def fingerprint(text):
    data = text.replace("\r\n", "\n").encode("utf-8")
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def from_sessions(store):
    receipts = {}
    excerpts = {}
    for log in store.rglob("messages.jsonl"):
        writes = {}
        with log.open(encoding="utf-8") as stream:
            for line in stream:
                event = json.loads(line)
                payload = event.get("payload", {})
                call = payload.get("toolCallId")
                if payload.get("type") == "tool_call" and payload.get("toolName") == "fs_write":
                    args = payload.get("args", {})
                    path = args.get("path", "").replace("\\", "/")
                    relative = path.partition("/release/blackout-kiro-intake/")[2]
                    if relative in FILES:
                        writes[call] = ({"path": relative, "writtenAt": event["timestamp"],
                                         **fingerprint(args["text"])}, args["text"])
                elif payload.get("type") == "tool_result" and call in writes:
                    record, written_text = writes.pop(call)
                    if payload.get("success") is True:
                        record["completedAt"] = event["timestamp"]
                        key = record["path"]
                        if key not in receipts or record["writtenAt"] > receipts[key]["writtenAt"]:
                            receipts[key] = record
                            link = hashlib.sha256(call.encode("utf-8")).hexdigest()[:16]
                            excerpts[key] = [
                                {"type": "tool_call", "toolName": "fs_write", "callRef": link,
                                 "timestamp": record["writtenAt"], "args": {"path": key, "text": written_text}},
                                {"type": "tool_result", "callRef": link, "timestamp": record["completedAt"],
                                 "success": True},
                            ]
    if set(receipts) != set(FILES):
        raise ValueError("Expected a successful matching write for each public file")
    return [receipts[path] for path in FILES], [excerpts[path] for path in FILES]


def verify_excerpts(pairs, receipts):
    if len(pairs) != len(receipts):
        raise ValueError("Expected one call and result per receipt")
    seen = set()
    for (call, result), receipt in zip(pairs, receipts):
        reference = call["callRef"]
        if (reference in seen or result["callRef"] != reference or
            call["type"] != "tool_call" or call["toolName"] != "fs_write" or
            result["type"] != "tool_result" or result["success"] is not True or
            call["timestamp"] != receipt["writtenAt"] or result["timestamp"] != receipt["completedAt"] or
            call["args"]["path"] != receipt["path"] or
            fingerprint(call["args"]["text"]) != {key: receipt[key] for key in ("sha256", "bytes")}):
            raise ValueError(f"Write-event excerpt mismatch: {receipt['path']}")
        seen.add(reference)


def verify_files(root, receipts):
    if [record["path"] for record in receipts] != list(FILES):
        raise ValueError("Unexpected file list in the public receipt")
    for record in receipts:
        path = record["path"]
        # Preserve every byte except CRLF transport differences between checkouts.
        actual = fingerprint((root / path).read_bytes().decode("utf-8"))
        if any(actual[key] != record[key] for key in actual):
            raise ValueError(f"Content mismatch: {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--session-root", type=Path, help="Compare with the owner's private Kiro JSONL logs")
    parser.add_argument("--export-excerpts", action="store_true", help="Rebuild the public excerpts from verified native writes")
    args = parser.parse_args()
    receipts = json.loads(MANIFEST.read_text(encoding="utf-8"))["files"]
    verify_files(ROOT, receipts)
    if args.export_excerpts and not args.session_root:
        parser.error("--export-excerpts requires --session-root")
    if args.session_root:
        native_receipts, native_pairs = from_sessions(args.session_root)
        if native_receipts != receipts:
            raise ValueError("The native write receipts differ from the public manifest")
        verify_excerpts(native_pairs, receipts)
        if args.export_excerpts:
            EXCERPTS.write_text(json.dumps(native_pairs, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if json.loads(EXCERPTS.read_text(encoding="utf-8")) != native_pairs:
            raise ValueError("The public excerpts differ from the native event pairs")
        print("Matched three successful fs_write results in the private Kiro session store.")
    verify_excerpts(json.loads(EXCERPTS.read_text(encoding="utf-8")), receipts)
    print("Matched three public call/result pairs and their written content to the receipts.")
    for record in receipts:
        print(f"MATCH {record['path']} ({record['bytes']} bytes) {record['sha256']}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except ValueError as error:
        sys.exit(str(error))

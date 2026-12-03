# Blind comparison for independent review

**Status on December 3, 2026.** The protocol and blank packets are registered. Both independent response sheets are pending. The separate navigator usability trial measures first-use comprehension.

## Assigned readers

Download only the ZIP Amy assigned you. Extract it, open **START-HERE.html**, answer all eight cases independently and return the exported CSV privately. Please record any previous exposure to this exercise. Wait until your response is locked before inspecting the other packet, facilitator files, film or product.

- [Notices reader packet](study/materials/notices-reviewer.zip)
- [Full-evidence reference reader packet](study/materials/reference-reviewer.zip)

## Judges and facilitators

The [original protocol](PROTOCOL.md) specifies how we score notices alone, SQL alone, BLACKOUT and an equal-evidence control combining notices with SQL. All receive the same fictional case context. The primary metric is the number of cases in which all three answers agree with the independent reference, out of eight. Each method also has 24 claim-level decisions. All eight cases lack a matching award. Findings apply to these selected cases.

This public archive preserves the registered packet bytes and facilitator source. The original protocol was written for private distribution. With the materials now public, send each reader their assigned ZIP directly and record prior exposure before counting a response as blind. The registration SHA-256 is `62b8c7dd435ba18b5e03a758c09ef4118b2cf0464f9853a93982c45cc51532f9`. A digest checks integrity. The facilitator must establish independent participation separately.

### Reproduce from a full Git clone

For a multilingual practice run, use the separate [notices packet](localized/notices-reviewer.zip) or [reference packet](localized/reference-reviewer.zip). Extract the ZIP and open `START-HERE.html`. Choose English, Español or Português at the top. The files work offline. The original registration covers the English packets in `study/materials`. Record the language and packet edition when interpreting a practice result.

From the repository root, create a local checkout of the exact engine release expected by the registered runner. These commands use the existing Git objects and require Python, Node and Git.

```sh
git worktree add --detach release/blackout-kiro-intake 72b9759d933b15f47c1efa30052aaec8be171164
cd judge/blind-comparison
python -c "from comparison import *; r=HERE/'study'; print(len(validate(r,(r/'registration.sha256').read_text().strip())), 'registered cases verified')"
node engine.cjs assess study/materials/snapshots
```

The last command prints machine verdicts and verifies receiver-image hashes and replay parity. Run it away from participants. For the human comparison, follow the lock and score sequence in the protocol, use the distributed study as registered, and keep the original private CSVs and response seals outside version control.

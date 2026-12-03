# Spec trace: one assertion removed, then restored (2026-12-02T21:20:06.294Z)

Removed in a throwaway copy, from `tests/test_already_delivered.py` lines 123–125 (the repository file was not modified):

```python
            self.assertIn("cancelled_action_executed", reasons_text,
                          f"[REQ-2] Candidate {candidate['id']} missing expected rejection reason; "
                          f"got: {candidate['reasons']}")
```

## With the assertion removed: exit 1

```
.kiro/specs/already-delivered/requirements.md (10 IDs)
MISSING REQ-2             0 tagged assertion(s),  0 test name(s)
.kiro/specs/first-visit-clarity/requirements.md (6 IDs)
.kiro/specs/persisted-intake/requirements.md (14 IDs)
FAIL  REQ-2 has no tagged assertion
SPEC TRACE FAIL (1 problem(s))
```

## The repository as it is: exit 0

```
.kiro/specs/already-delivered/requirements.md (10 IDs)
COVERED REQ-2             1 tagged assertion(s),  0 test name(s)
.kiro/specs/first-visit-clarity/requirements.md (6 IDs)
.kiro/specs/persisted-intake/requirements.md (14 IDs)
SPEC TRACE PASS: all 30 requirement IDs in 3 spec(s) are carried by tagged assertions; no unknown IDs.
```

REQ-2 is still named by the test method around it, but the trace counts only tagged assertions, so removing the one
assertion that checks REQ-2 uncovers the requirement. Full outputs are reproducible with the commands above.

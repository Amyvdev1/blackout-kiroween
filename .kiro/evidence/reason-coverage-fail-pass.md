# FV-3 reason-coverage demonstration (2026-12-02T20:47:58.533Z)

The real `blackout/engine.py` was not modified (sha256 before and after: `d38b774760fefbe05a552b63b1ad45835b40dc27de7677d166acffdbf21c3ea6`, identical: true).
A throwaway copy received one extra line after the `unaccounted_effect` reason:

    invalid.append(f"ghost_receipt:{receipt['id']}")

## 1. Copy with an unmapped code

Command: `node exhibit/check-plan-explanations.cjs --coverage-only --engine <copy>`, exit 1

```
FAIL  FV-3 every reason code either engine can emit maps to an explanation
      [FV-3] unmapped reason codes: engine.py: ghost_receipt
      + actual - expected
      
      + [

0 passed, 1 failed, 1 total (5 browser checks not run)
```

## 2. The real engine

Command: `node exhibit/check-plan-explanations.cjs --coverage-only`, exit 0

```
codes: engine.py authorized_work_not_completed, cancelled_action_executed, duplicate_effect_ids, duplicate_operation_ids, effect_payload_mismatch, missing_operation, operation_mismatch, restart_persistence_or_idempotency_failed, schema_or_integrity, unaccounted_effect, worker_not_resumed, <exception> | live-engine.js authorized_work_not_completed, cancelled_action_executed, effect_payload_mismatch, restart_persistence_or_idempotency_failed, unaccounted_effect, worker_not_resumed
PASS  FV-3 every reason code either engine can emit maps to an explanation

1 passed, 0 failed, 1 total (5 browser checks not run)
```

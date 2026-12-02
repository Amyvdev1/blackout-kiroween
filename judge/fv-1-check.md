# Rejected payment plan · FV-1 acceptance case

Open the payment lab, go to the fresh run, and set case ID `GHOST-01` and amount `250.00`. Leave the canceled transfer initially undelivered, select the earlier queue and run it. The recorded result for the film is a synthetic browser run.

| Check | Observed in the recorded run |
| --- | --- |
| What the customer instructed | Transfer `GHOST-01-C` was canceled. |
| What the receiver stored | It has a $250 receipt for `GHOST-01-C` and a separate $250 receipt for authorized transfer `GHOST-01-A`. |
| Whether to reopen | The earlier queue was rejected. The canceled ID was paid and the run stopped before restart. |

**FV-1 passes in the interface when** a reviewer can read the conflicting records under the rejected result, understand why reopening is unsafe and identify the next check. In this case, the next check is to match the cancellation to the receiver receipt for the same transfer ID before anyone retries it. Repeat with a different case ID and amount, and with the canceled transfer already delivered. The explanation should cite the records from that specific run. For each other rejected plan, repeat the same three checks against its own records.

**Current disposition.** The payment and rejection are reproducible. The film explains this particular result at 1:02–1:10. The lab now generates the in-product explanation. The independent re-test is pending. [Plan explanation check](../exhibit/check-plan-explanations.cjs) [Recorded receiver export](ghost-payment-run.json) · [Re-test questions](retest.md)

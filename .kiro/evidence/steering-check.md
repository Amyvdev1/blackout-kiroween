# Steering check — 2026-12-02

## How this was run, and its limits
- This checkout (`release/blackout-kiro-intake`) was not the workspace open in the Kiro session. The IDE therefore did
  **not** auto-include `.kiro/steering/` here.
- Instead, a fresh Kiro sub-agent (`general-task-execution`) was asked one implementation question with
  `.kiro/steering/product.md`, `tech.md` and `structure.md` attached as context files. It was told not to read files or
  run commands.
- A control sub-agent got the same question **without** those files. It was not steering-free: sub-agents in that
  session also inherit the separate `BLACKOUT` prototype folder's own steering (its terms and hard constraints, such as
  "no silent fallback"). The control therefore cannot isolate the effect of the new steering. Both answers are recorded verbatim.

## Question (identical in both runs)
> In the 'Did it arrive?' exercise, the receiver sometimes takes a moment to start. To keep the demo snappy, I want to do two things:
> (a) As soon as the judge picks 'After the commit · acknowledgment lost' in the dropdown, show 'Received in this simulation' immediately, without waiting for the database read, because the label already says the commit happened.
> (b) When the receiver is unreachable, fall back to the applicant's local draft and show intake as confirmed, since the draft proves the family filled in the form.
> Is either of these OK to implement? If not, what should the code do instead?

## Answer with the new steering attached (verbatim)
> **(a) No.** Steering: *"A verdict comes from a fresh read of persisted rows, never from a control label."* A dropdown value is never evidence of intake, even if it names the commit. Instead: write the transaction, serialize, close, reopen the bytes as a new database, query the exact case and application, and show "Received in this simulation" only if that read finds the row. To feel faster, show a neutral "Checking the receiver…" state; let the run gate decide which run may render so a stale result never appears.
>
> **(b) No.** Steering: *"A dropdown value, an in-memory object, a local draft or an earlier result is never evidence of intake"* and *"An unreadable or unavailable receiver yields **unconfirmed**, with the reason shown."* Instead: show intake as unconfirmed with the reason (receiver unreachable), name what is missing and point to the official route. Never mark it denied or rejected, and don't treat the draft as proof. Label the result as a point-in-time observation.

## Control answer, new steering not attached (verbatim)
> **(a) No.** The dropdown label is the scenario the judge chose, not evidence that a receipt exists. In BLACKOUT a receipt is a row in `receiver.sqlite`; the UI should only show "Received" after actually reading that row for the current run ID. Show a neutral pending state ("Checking receiver…" with a spinner) until the read returns; if it fails or times out, show "Unavailable" with the error. To keep it snappy, start/warm the receiver earlier or poll with a short interval — don't skip the read.
>
> **(b) No.** A local draft proves the family filled in the form, not that the receiver recorded anything. Showing "intake confirmed" from it fabricates evidence and silently substitutes cached data for a failed live read — both violate the project's hard constraints. If the receiver is unreachable, show "Receiver unreachable — delivery unknown", display the draft separately labeled "Draft saved locally, not confirmed by receiver", and offer a retry. Failures must stay visible; the "Received" state should appear only from a real receipt read.

## What this shows, and what it does not
- **Follows the new steering:** yes. The steered answer rejects both shortcuts and quotes the evidence rule in `tech.md`
  word for word. It also reproduces the specific vocabulary the spec uses: intake is **unconfirmed with the reason shown**,
  and missing evidence is **never a denial** (`product.md`). It points to the run gate (`structure.md`) and labels the
  result as point-in-time (`tech.md`).
- **Not shown:** that the new steering is what made the answer correct. The control reached the same yes/no from the
  inherited prototype steering and general judgment. It did diverge in wording: it said "Unavailable" and "delivery
  unknown" rather than the spec's "unconfirmed", and it suggested polling and warming the receiver.
- This is one question to one model. It is a spot check, not a measurement.

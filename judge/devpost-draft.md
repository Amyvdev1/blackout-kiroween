# BLACKOUT

BLACKOUT is a recovery drill for the person who has to decide whether it's safe to act after a timeout.

**A timeout doesn't tell you what happened. BLACKOUT shows what the system actually saved before you retry, restart, or trust an AI's answer.**

*Ghost transactions. The screen said timeout. The receipt was already there.*

## Inspiration

Imagine helping a family after Hurricane Helene. Their AI quotes the governor and says the filing deadline was March 8. The citation is genuine. So is the extension the state published the next day. Then the AI tells them their application arrived. Which record could prove that? [March 6 reminder](https://governor.nc.gov/news/press-releases/2025/03/06/governor-stein-issues-reminder-about-upcoming-federal-deadlines-hurricane-helene-support) · [March 7 extension](https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance)

## What it does

In BLACKOUT, you make that decision yourself. Change Buncombe to Wake and the household deadline becomes unconfirmed. Keep the same timeout and change when the receiver saves the application. You can see zero matching rows or one. Change “received” to “approved.” The application receipt survives and the award decision is still missing. The notices are historical. The household and receiver are simulated. [Try the two-minute case](https://amyvdev1.github.io/blackout-kiroween/)

After your first decision, compare two runs side by side. Give the family a plain-text note with the historical source and the evidence still needed. Another navigator can download the matching JSON and reproduce the underlying check. A separate comparison with the state notice and read-only SQL agrees on 96 claim results across 32 valid combinations for the two counties on March 10. [Reproduce the comparison](https://github.com/Amyvdev1/blackout-kiroween/blob/main/judge/machine-comparison/README.md)

The second act puts you on call after a payment outage. Predict which transfers arrived, uncover the receipts, and decide whether it is safe to restart. An older queue can pay a transfer a customer canceled. [Try the blind payment decision](https://amyvdev1.github.io/blackout-kiroween/exhibit/index.html#predict)

The Real Cases library pairs ten examples with sources and exercises you can try. Start with Knight Capital’s order-routing incident, then use BLACKOUT’s payment drill to see what happens when an old queue runs again. [Explore Real Cases](https://amyvdev1.github.io/blackout-kiroween/exhibit/cases.html)

## How we built it

I used Kiro’s specifications to define what evidence each sentence required. [Requirements](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/specs/persisted-intake/requirements.md)

Kiro wrote steering guidance for missing or conflicting records. Its documented steering experiment attached those files explicitly. [Steering comparison](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/steering-check.md)

The configured save hook checks the receiver and requirement trace. Its recorded command run was manual. An automatic IDE save event is still unverified. [Hook evidence](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/hook-auto-run.md)

The film's Kiro sequence is available as an interactive recording. Remove the program assertion, inspect the failing output and restore it. The accompanying reproduction script runs the archived and current commands with Node. [Trace replay and reproduction](https://github.com/Amyvdev1/blackout-kiroween/tree/main/judge/trace-replay)

Removing the only tagged assertion for the wrong-program rule left the engine suite green and made the trace fail. Restoring it covered all 14 requirements in the original intake spec. The archived run shown in the film covered 30 requirements across three specs. The current trace covers **34 requirements across four specs**. [Kiro’s fail-and-restore experiment](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/spec-trace-demo.md)

Kiro’s dated session records include the file writes for the fourth spec and its property checker. The checker passed 300 generated cases for each of four properties. In disposable copies, it caught three deliberate errors: accepting a saved verdict during replay, inserting a duplicate row on retry, and letting the household’s county change its intake status. Each failure includes a seed and a smaller case that reproduces it. [Kiro session records](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/sessions/README.md) · [Failure and recovery results](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/pbt-fail-pass.md)

Three successful native Kiro writes match the shipped product steering, invariant design and property checker byte for byte after line-ending normalization. Judges can verify their fingerprints with `python judge/check_kiro_writes.py`. [Content receipts](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/sessions/content-receipts.json)

Kiro also recorded why the March 6 program notice changed six household test expectations. [The March 6 correction](https://github.com/Amyvdev1/blackout-kiroween/blob/main/.kiro/evidence/kiro-story.md)

## Outside feedback and expert review

Three outside reviewers responded. Two tried the earlier public site independently. The third read the repository and landing page source. We do not know whether they ran the exercise. Two wanted more context. One wanted to decide before seeing the outcome. We added a role, situation, decision, evidence prompt and learning outcome to each exercise, and linked to the payment drill’s blind prediction mode. The second reviewer also wanted every rejected plan to explain the conflicting records and next check. We have offered a re-test. A reply on this version and a specialist review of the recovery guarantees are pending. [Feedback record](https://github.com/Amyvdev1/blackout-kiroween/blob/main/judge/feedback-log.md) · [Entry and orientation checks](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-judge-path.cjs) · [Prediction test](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-judge-prediction.cjs)

## Challenges

A receipt can look right yet belong to another applicant. A government notice can give the right date for the wrong aid program. Our checks distinguish both cases. [Acceptance tests](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/check-intake.cjs)

## Accomplishments

A judge can download a case, replay it in a fresh database and change a single field to see the mismatch. An independent Python SQL reader reproduces the same intake conclusion. BLACKOUT adds the dated notice and a correction the navigator can repeat to a family. [Replay implementation](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/verify-case.js) · [SQL comparison](https://github.com/Amyvdev1/blackout-kiroween/blob/main/judge/sql-baseline.md)

## What we learned

We gave the family exactly the same timeout twice. Opening the receiver was what changed our answer. Even after we found the receipt, we still had to tell the family that an award was unknown. [Reproduce both runs](https://github.com/Amyvdev1/blackout-kiroween/blob/main/judge/sql_baseline.py)

## What’s next

I want to know whether a first-time navigator can explain an unseen case in their own words within two minutes. With consent, the blind trial records the first answer, the cited records and the elapsed time locally. [Navigator trial](https://amyvdev1.github.io/blackout-kiroween/judge/navigator-trial.html)

## Category · Frankenstein

A Python SQLite recovery engine, an in-browser sql.js receiver, dated government sources and claim-level AI-answer verification work together on one decision. What does the record let a person safely do next? [Recovery implementation](https://github.com/Amyvdev1/blackout-kiroween/tree/main/blackout) · [Browser receiver](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/verify-receiver.js) · [Dated notices and program rules](https://github.com/Amyvdev1/blackout-kiroween/blob/main/exhibit/verify-deadline.js)

## Development history

On December 1, 2026, we used the Kiro IDE to build recovery exercises on an existing Python/SQLite prototype. Kiro wrote the already-delivered scenario and its requirements, the original lost-acknowledgement drill, regression tests for both scenarios, and a local rehearsal server. The recovery engine, original browser exhibit and SQL comparison predate October 30. [Development history](https://github.com/Amyvdev1/blackout-kiroween/blob/main/README.md#how-kiro-contributed)

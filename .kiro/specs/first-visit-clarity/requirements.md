# First-visit clarity — Requirements

Scope: the BLACKOUT exercise pages. Historical and synthetic cases only. Tests: `exhibit/check-plan-explanations.cjs`
(FV-1 to FV-4), `exhibit/check-verify-ui.cjs` (FV-5), `exhibit/check-first-visit.cjs` (FV-6).

Format: EARS (`WHEN … THE SYSTEM SHALL …`). Each heading that consists only of an ID is a requirement.
`exhibit/check-spec-trace.cjs` fails unless every ID is carried by at least one tagged assertion (`"[FV-…] …"`).

## Sources
Paraphrased from the December 2 Kiro order and from Amy's relay. No tester names are recorded, and the testers'
original wording is not in this repository.
- **Outside testers, finding A** (two people who used the public site without a walkthrough): a plan that failed did
  not say why it failed or what to fix. → FV-1, FV-2, FV-3
- **Outside testers, finding B:** outcomes were visible before the visitor had made a first decision. → FV-4, FV-5
- **Outside testers, findings C and D:** the starting point was unclear and non-engineers lacked context.
  **Outside reviewers 2 and 3** (relayed by Amy, 2026-12-02): a first-time visitor could not tell what role they were
  playing, what to find out, or what they would learn, before reaching a control. → FV-6

## Explanations under failed plans

### FV-1
WHEN a recovery plan is rejected or incomplete, THE SYSTEM SHALL show, under that plan, each record that disagrees
(store, operation ID, expected value, observed value), one sentence on why it matters, and what to check or correct
before reopening.
Scope: the recorded challenge (after the visitor decides), a single fresh run, and the three-plan comparison (one
block per failed plan, directly below the table, referenced from the plan's decision cell by `aria-describedby`).

### FV-2
WHEN an explanation is shown, THE SYSTEM SHALL generate it from the engine's reason codes and the rows that engine
read, so that changing the transfer ID, the amount or the already-delivered receipt changes the IDs and values shown.
Recorded plans use the Python engine's reasons (`exhibit/evidence.json` `cases[].reasons`, written by `build.py` from
the search report); fresh runs use the browser engine's `reasons` and `ledger` rows (`exhibit/live-engine.js`).

### FV-3
THE SYSTEM SHALL map every reason code that `blackout/engine.py` or `exhibit/live-engine.js` can emit to an
explanation, including Python exception names, which map to `engine_error`.

## Decision before results

### FV-4
WHEN the visitor runs the three-plan comparison (the guided "Compare all three plans" run, "Run all three plans", or a
change of the receiver's starting state), THE SYSTEM SHALL keep its verdicts, outcomes, receipts, explanations and
downloads out of the DOM until the visitor records a first decision, and SHALL record any changed decision after the
reveal, in the page and in the downloaded evidence.
Scope: the browser comparison. The recorded challenge's prediction mode is a separate, existing decision-first path
(`exhibit/check-judge-prediction.cjs`); its bundled evidence JSON is part of the page source.

### FV-5
WHEN the visitor checks the AI answer in the Helene verifier, THE SYSTEM SHALL keep the verdicts hidden, and their
text absent, until the visitor answers the first question or explicitly skips it. In the matching-receipt approval
scenario the question asks whether that receipt establishes approval. The other scenarios ask about the deadline,
and SHALL ask again after a reset.

## Opening

### FV-6
WHEN a visitor opens any exercise, THE SYSTEM SHALL state the visitor's role, the question to investigate, and the
learning goal before the first control, and SHALL keep that text visible at 390 px without scrolling past the first
control.

Acceptance (`exhibit/check-first-visit.cjs`, viewport 390 × 844, reduced motion):
- Exercise pages: `index.html`, `exhibit/index.html`, `exhibit/server.html`, `exhibit/incident.html`,
  `exhibit/verify.html`, `exhibit/answers.html`. `exhibit/cases.html` is a case directory, not an exercise.
- A visible case briefing (`.case-opening`) states the role ("Your role"), the question ("What you're deciding") and
  the learning goal ("What you'll learn"), each with text, each within the 390 px width.
- The briefing precedes, in document order, the first control: the first visible button, select, input or textarea
  outside site navigation (`<header>`, `<nav>`).
- All three statements end above the top of that first control, so they can be read without scrolling past it.
- The page raises no script errors.

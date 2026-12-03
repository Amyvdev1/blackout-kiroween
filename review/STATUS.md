# BLACKOUT independent judge review · December 2, 2026

This candidate starts with the Kiro handoff through `a3bb505`. The later IDE observation is in `a311142`. On an isolated Git export of the three-file markup commit `fc66eee`, `python exhibit/build.py --check` reproduced 1 acceptable, 6 incomplete and 9 rejected candidates, and `node exhibit/check-verify-ui.cjs` passed 13/13. See [the sequential check transcript](check-output.txt) for the integrated worktree.

To reproduce, use Python, Node, Playwright, Chromium and @axe-core/playwright. Install the browser test dependencies outside the checkout, set NODE_PATH to their node_modules directory, and run `python review/run_checks.py`. BLACKOUT_TEST_CHROME can point to an installed Chromium browser. The runner uses an isolated loopback origin, and exercises Wikipedia attachment with a deterministic API fixture, followed by a forced connection failure. For a separate live probe, run the general-review check with --live-wikipedia and a writable judge/results directory. The public service is outside the required CI checks.

## December 3 judge candidate

The [draft review](https://github.com/Amyvdev1/blackout-kiroween/pull/6) adds two replayable runs, a plain-text family handoff, and a bounded counterexample search that holds the caller's timeout fixed. The [machine comparison](../judge/machine-comparison/README.md) checks 96 claim results against the historical notice and native SQLite. These are automated checks. New first-time navigator outcomes and the two independent reader returns are pending.

The approved 125-second film has SHA-256 `da05c569785ae9a431a4ca08318867b1c982032b364b08b7fae1dbda16c3f594`. Its [trace replay](../judge/trace-replay/index.html) includes the complete recorded outputs and a local reproduction command. The two GitHub jobs passed on [the approved film revision](https://github.com/Amyvdev1/blackout-kiroween/actions/runs/47145115065). Each subsequent PR run uploads its own full check transcript. The automatic IDE save hook still awaits a capture.

On the [scored revision af62ea4](https://github.com/Amyvdev1/blackout-kiroween/commit/af62ea4443644f46c0e8c6bb1143327f1465b46d), all 41 review commands passed in GitHub’s Linux job and the Windows job passed. The verifier's 19 browser tests include the two evidence downloads and replays, the family note, and an opposite intake finding behind the same caller-visible timeout. The offline trace player also passed at 390 px and 1280 px. [GitHub Actions jobs and transcript artifact](https://github.com/Amyvdev1/blackout-kiroween/actions/runs/47147533471) · [Full transcript](check-output.txt)

## Earlier check results

All 36 commands passed locally on the December 3 candidate. The December 2 suite had 34 commands. GitHub's first Ubuntu run also found the obsolete 140-second expectation. The navigator now checks 125 seconds and compares the presentation MP4 and captions byte for byte with the approved review files. Windows passed on the first run. The Python suite ran 78 tests. The offline live-UI suite is invoked by `exhibit/check-ui.cjs`. The all-screens check exercised iPhone, Pixel, landscape and desktop browser profiles. A physical phone trial remains outstanding.

## Kiro’s final order

| Step | Status | Files and check | Finding |
|---|---|---|---|
| 0 · Baseline | Done | `.kiro/specs/persisted-intake/results.md`, `exhibit/build.py --check`, unit suite | The generated page initially diverged from its template. The copy now lives in the template and the fresh build reproduces it. |
| 1 · Steering | Partial | `.kiro/steering/{product,tech,structure}.md`, `.kiro/evidence/steering-check.md` | The steering experiment attached the files explicitly. Security steering awaits the specialist review. |
| 2 · Persisted intake | Partial | `.kiro/specs/persisted-intake/{requirements,design,tasks}.md`, `check-intake`, `experiment-intake-boundary`, `check-verify-ui` | Implemented the commit, retry, match, approval, program, county, independence, replay and stale-result rules under R-prefixed IDs. The [original nine requirements and assertion map](../.kiro/evidence/pi-id-map.md) now show direct assertions for replay row count, both April 7 fixtures, forged snapshots and verdicts, and stale downloads for all six supported controls. Supplemental assertions and visual styling limits are documented there. |
| 3 · First visit | Done | `.kiro/specs/first-visit-clarity/requirements.md`, `check-plan-explanations`, `check-verify-ui` | FV-1 through FV-5 cover engine-backed explanations, reason coverage and the decision before reveal. |
| 4 · Tests and traceability | Done | `exhibit/check-spec-trace.cjs`, `.kiro/evidence/reason-coverage-fail-pass.md`, `.kiro/evidence/trace-fail-pass.md` | Three specs have 30 traced IDs. R-nocounties changes six of the 24 preview combinations. The handoff records both expectations. |
| 5 · Hooks, MCP and CI | Partial | [Save trials](../.kiro/evidence/hook-auto-run.md), [active hook](../.kiro/hooks/verify-intake-evidence-and-plan-explanations.json), [CI run](https://github.com/Amyvdev1/blackout-kiroween/actions/runs/47074222995) | Kiro’s panel generated an enabled save hook. The previous intake hook is disabled. Two editor saves and two native Kiro edits produced no visible output or error. Automatic execution and SQLite MCP use remain unverified. Both GitHub jobs passed at `e27d2f3`. |
| 6 · Outside expert reviews | Blocked | `judge/feedback-log.md`, `CONTRACT.md`; written specialist review pending | No specialist findings, independent security sign-off or expert review index are available. |
| 7 · Freeze and handoff | Partial | `.kiro/evidence/{README,HANDOFF}.md`, `git log`, check transcript | Kiro supplied its implementation commits and handoff. The [March 6 story](../.kiro/evidence/kiro-story.md) records the requirement, implementation and regression history. The freeze remains pending. |
| FV-6 · Mobile case briefings | Done | `exhibit/check-first-visit.cjs`, `.kiro/specs/first-visit-clarity/requirements.md` | The 390 px browser check measures the role, decision and learning goal above the first exercise control. |

## Codex’s final order

| Step | Status | Files and check | Finding |
|---|---|---|---|
| 0 · Baseline | Done | `judge/replacement-baseline-dec02.json`; five portfolio checks | This is the historical baseline. Current results are in the transcript. |
| 1 · Positioning | Partial | `README.md`, `index.html`, `judge/devpost-draft.md`, [frame sheet](frame-sheet-5s.jpg) | All identify the recovery drill. The film opens on the operator's decision and uses the full tagline at the close. |
| 2 · README and landing | Partial | `README.md`, `judge/build_entry.py --check`, `check-judge-path`, `check-all-screens` | The bare root opens the household exercise. Root query strings and fragments forward to the payment lab. The README links the Kiro story. The expert index and independent re-test remain outstanding. |
| 3 · Section briefings | Done | `exhibit/template.html`, `{verify,answers,server,incident}.html` under exhibit, `check-first-visit`, `check-judge-path` | Each drill identifies the role, event, decision, evidence and learning goal. |
| 4 · SQL comparison | Done | `python judge/sql_baseline.py`, `judge/sql-baseline.md` | Direct SQL opens both receiver images. The before-commit image has zero matching rows, the after-commit image has one. The public notice establishes a separate question. |
| 5 · Outside testers | Partial | `judge/feedback-log.md`, `judge/retest.md`; original messages checked privately | Three responses on the earlier version. Two reviewers asked for context, one wanted to decide first. Permission requests were sent. The release log allows anonymous paraphrase only. Independent return visit pending. |
| 6 · Navigator trial | Partial | `judge/navigator-trial.html`, `exhibit/check-judge-trial.cjs` | The blind input, local consent, export and reveal are implemented. An actual first-time navigator's answer and time are missing. |
| 7 · Film | Partial | [Selected cut](BLACKOUT-recovery-drill.mp4), [VTT](BLACKOUT-recovery-drill.vtt), [five-second frames](frame-sheet-5s.jpg), [payment record](ghost-payment-run.json), [original intake replay](intake-replay.json), [altered replay](intake-replay-altered.json) | The December 3 cut runs 125 seconds at 1920 × 1080. The approved review cut shows the full retry count at 0:38 and the actual failing and restored trace at 1:10–1:33. It preserves the earlier narration and music. The 1:26 trace is the archived 30-ID, three-spec run. The December 3 build traces 34 IDs across four specs. The film and its caption file are identical in the presentation and review folders. The hook save event still awaits a capture. |
| 8 · Devpost draft | Done | `judge/devpost-draft.md`, `README.md`; inspect claims against linked artifacts | Draft includes the older-engine disclosure and Real Cases. Live publication and submission require Amy. |
| 9 · Post-merge link sweep | Blocked | Public README, Pages, final film and CI on the release SHA; `check-judge-path` covers local routes | Requires Amy's release and the final public video. This is a review branch. |
| Keep every existing feature | Partial | `check-all-screens`, `check-tool-directory`, `check-studio`, `check-luxury-edition`, `check-real-cases`, engine and UI checks | Bare-root homepage, hash/query deep links, labs, ten sourced cases, receipt replay and signup-free trial remain available. Check the transcript for individual failures and scope. |

## External decisions

Devpost received the question about whether BLACKOUT's pre-October-30 engine qualifies. No eligibility decision was found in the inquiry thread at this review. The organizer’s credit correspondence concerns account credits. Independent retesting, quote attribution, security review and a signed-out release sweep on an actual phone remain open.

The earlier portfolio all-screens test failed while expecting the bare root to redirect. Its earlier judge-entry variant passed on four profiles. This revision tests both the bare homepage and forwarded URLs directly in the original portfolio script. Only the new run in the transcript describes the current checkout.

## Independent review of e3f0a49

Claude reported 33 of 34 checks passing on a separate Linux/Chrome checkout. The live Wikipedia lookup was unreachable in that environment. Claude exercised Wake and the received-to-approved wording change, root and deep links, and all ten Real Cases at 390 and 1440 px. Film review covered the frame sheet and captions only. Scores on that commit were impact 7, Kiro implementation 7, design 8, innovation 7 and presentation 7 (36/50). These are advisory scores. The story and requirement mapping were added after that review.

## Verification after the independent review

Kiro commit `e1a26e5` added engine and browser regression checks for all four flagged gaps. Codex ran the final test files sequentially against the engine and UI from `8f7a329` in an isolated export. The test files match the committed versions. Results: 20/20 engine tests, 16/16 browser tests and 30/30 requirements traced across three specs. The unchanged runtime passed without a product fix. The complete follow-up outputs are in the transcript at commit eb38445. The earlier 34-command run and advisory scores above describe their respective revisions.

## Draft PR into main

Claude’s advisory score rose from 37.5/50 at `eb38445` to 38.5/50 at `2581f22`. The latter scored impact 7, Kiro implementation 7.5, design 8.5, innovation 7 and presentation 8.5. Claude reran all 34 checks and inspected the revised film. The keyboard walkthrough checks that the deadline, intake receipt and missing approval fit on one results screen at 390 pixels.

The README and Devpost source links target main. The interactive links target the Pages site. New files become available at their main links after merge. The draft PR runs browser checks on Ubuntu and engine checks on Windows. The save-hook experiment is closed. The film contains no hook shot.

The first [PR workflow run](https://github.com/Amyvdev1/blackout-kiroween/actions/runs/46996454943) archived the initial Linux failure. [Draft PR #3](https://github.com/Amyvdev1/blackout-kiroween/pull/3) displays checks for the current head.

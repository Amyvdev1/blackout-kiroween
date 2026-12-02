# BLACKOUT judge exhibit

Open `index.html` directly in a modern browser. Choose a queue recovery plan, inspect the receiver receipts and decide whether to reopen. Each choice uses the same synthetic ledger. The three plans differ in which executor snapshot was restored or whether the worker ran.

Use **Explore the evidence** to switch modes. **Predict before revealing** hides receiver records until you submit the set of transfers you expect to reach the receiver. Choosing a different plan starts another prediction. For a first-time player, open `index.html#predict` to start with evidence hidden. **Compare two plans** places the actual receiver records for two different plans side by side and can be opened directly at `index.html#compare`.

The page replays an actual local engine run. For the shown fixture, the early queue delivers both transfers, including the canceled one. Pausing the worker delivers neither. Running the later queue delivers the authorized transfer alone. Open the evidence disclosure below the challenge to download the public JSON.

After deciding on the accepted plan, open **Inspect the restart and retry**. A separate run on a copy of that candidate posts a one-cent transfer, stops the service, starts a different process, and repeats the same operation ID. The table shows four direct SQLite observations. The downloadable JSON also includes both post results, the final ledger row and the receiver receipt. The browser replays these observations. Run the generator below to repeat the experiment.

After any decision, **What if the canceled transfer already arrived?** reveals a separate four-plan run with the good ledger and a pre-outage receiver receipt. The generator calls the scenario in `scenarios/already_delivered.py`, checks its engine report and reads the receipt in the source and all four candidate SQLite databases. The original 16-candidate counts describe only the first run.

## Reproduce

Run from the BLACKOUT project root with Python 3.12 or newer.

```sh
python exhibit/build.py
python exhibit/build.py --check
```

Both commands generate a fresh synthetic fixture, run all recovery candidates in temporary local directories and independently read the three displayed candidates’ SQLite ledger and receiver tables. The generator checks the tables against the search report and expected ledger. The check compares the resulting JSON and HTML to the saved exhibit. The export includes synthetic operation data, verdicts and retry counts. The browser replays this evidence locally.

The `#live` rehearsal creates a fresh SQLite database in the browser from the visitor’s synthetic ID, amount and queue selection. Its retry check reopens exported database bytes within the browser. The Python lab separately tests a worker process restart. Keep the entire exhibit directory together, including `index.html`, `evidence.json`, `live-engine.js`, `vendor/` and `assets/`. The rehearsal loads on demand. Fonts are self-hosted under `assets/fonts/`, with their SIL Open Font Licenses and sources included. No external runtime font request is required.

Run `node exhibit/check-ui.cjs` in an environment with Playwright and Chromium to exercise the visitor flow. `node exhibit/check-design.cjs` additionally requires `@axe-core/playwright` and checks mode-aware provenance, explicit verdict labels, self-hosted fonts, reduced motion, the skip link, responsive widths and automated WCAG scans. Automated scans do not establish full accessibility compliance.

## Visual redesign

The cinematic console keeps native controls and the original evidence-generation path. Recorded modes are labeled “Recorded replay” and “Not a live recovery” before interaction. The fresh mode is labeled “Fresh browser execution” and “Local simulation · Not production infrastructure.” Undecided recorded plans show “Not verified”; selected-plan changes reset that status. The hero path illustrates ledger, queue and receiver without disclosing hidden receipts in prediction mode.

## Cinematic artwork and motion

The hero and three ledger/queue/receiver chapters use original conceptual 3D artwork under `assets/art/`. These images are not diagrams or recovery evidence. Keep `cinematic.js` and the assets with the rest of the exhibit when serving it. The independent motion layer adds kinetic headline lettering, a word hover wave, bounded hero parallax and progressive artwork reveals without changing recovery state. It honors reduced-motion preferences.

`node exhibit/check-motion.cjs` (with Playwright installed) checks four loaded local images, three lazy images, the accessible animated heading, letter entrance and hover wave, pointer bounds, scroll reveals, mobile widths and motion shutdown. `node exhibit/check-design.cjs` requires Playwright plus `@axe-core/playwright`; existing `check-ui.cjs` retains crash/JSON/handoff coverage. All browser dependencies are development-only; the deployed exhibit requires no package installation or external image/font service.

## Software workspace

The entire exhibit now shares the rounded charcoal/navy and warm-gold workspace in `workspace.css`: a persistent desktop sidebar, compact responsive navigation, app header, rounded forms/controls, comparison/evidence surfaces, disclosures and downloads. The payment modes keep the native **Explore the evidence** select; `software-ui.js` only mirrors it in the sidebar and reflects existing execution state. Clicking the already-active mode leaves completed results and downloads intact.

Fresh recovery settings are grouped into three steps beside an execution monitor. Its placeholder is separate from the hidden actual result sections. “Run complete” means a verified database run finished, not that a recovery was accepted; the actual accepted/rejected/incomplete verdict remains in the results. Changing inputs or any execution failure clears results and both downloads through the original handler. The server recovery lab in `server.html` shares the same visual system while retaining its own `server-engine.js` and `server-ui.js` behavior, approval binding, receipt inspection and run history. Browser SQLite reopening is not a Python worker or HTTP server restart.

Keep `workspace.css`, `software-ui.js`, `cinematic.js`, the existing vendor/assets, and all server-lab files alongside the pages. `node exhibit/check-workspace.cjs` adds shell synchronization, same-mode result preservation, genuine handler-error invalidation, monitor states, mobile navigation, responsive and rounded-style checks. `node exhibit/check-server-ui.cjs` covers the unchanged server workflow. All Node browser checks are optional development checks requiring Playwright/Chromium; none introduce a runtime package dependency.

The workspace check additionally requires `@axe-core/playwright` for the server page's initial and completed-trace scans. It checks 20 unique mode/page-width combinations, including the new server page at 320, 390, 768 and 1440 pixels. Automated axe scans are not a claim of complete accessibility compliance.

## Did it arrive? (verify.html)

The historical Helene exercise reads its receiver from a real SQLite database that runs in the browser. Submit, interrupt before or after the COMMIT, serialize, close, reopen and query: the intake verdict comes only from that fresh read. The deadline comes from a separate, dated notice packet and never sees the receiver. A downloaded evidence file can be replayed from a fresh database, and a changed receipt reference, packet fingerprint or checksum is reported by name. All applicants and receipts are fictional.

Keep the erify-*.js modules and endor/sql-asm.js beside the page. Reproduce from the project root:

    node exhibit/check-intake.cjs              # engine regressions, Node only (also uses Python for an independent SQLite read)
    node exhibit/check-verify-ui.cjs           # browser regressions; needs Playwright and Chrome or Edge (BLACKOUT_TEST_CHROME)
    node exhibit/experiment-intake-boundary.cjs  # the commit-boundary experiment, read back by CPython's SQLite

The requirements, design, recorded baseline and results are in .kiro/specs/persisted-intake/.

# BLACKOUT visual redesign

## Approach and boundaries

Redesign the existing static GitHub Pages exhibit in `exhibit/template.html`, regenerate `exhibit/index.html` with the existing Python builder, and preserve the current recovery engine, evidence JSON, operation IDs and all three interaction modes. No separate application, backend, payment service or new recovery capability is introduced. Work on a dedicated feature branch and deliver a pull request; do not merge main or change the published site without approval. Existing GitHub Pages serving and root redirect remain unchanged.

Codex advanced main to `1df160b` during design. This branch fast-forwarded to that commit before editing the template. Preserve its fourth mode, fresh browser SQLite execution, custom case/amount, preexisting canceled receipt, all-three-plan runs, evidence validation and JSON downloads. Mode-aware provenance must distinguish recorded Python playback from fresh local browser execution; neither is production recovery. The user approved the direction and asked for luxury cinematic execution.

## Design candidates

- Industrial Swiss recovery console (0.06): editorial typography, signal yellow and asymmetric evidence surfaces. **Selected.**
- Forensic paper dossier (0.03): warm white, ink-black tables and red incident annotations.
- Architectural night observatory (0.08): deep blue, restrained cyan and spatial queue diagrams.

## Selected design

**Design Movement:** Swiss International Typographic Style meets industrial instrument panels, with a restrained cinematic outage atmosphere.

**Core Principles:** Make the decision legible before the detail; distinguish intended data from observed effects; use typography and alignment rather than decorative cards; treat uncertainty as a first-class state.

**Color Philosophy:** Near-black green-tinted surfaces reduce visual noise. Warm ivory makes the story readable. Signal yellow marks actionable choices and the BLACKOUT identity. Coral, amber and mint distinguish rejected, incomplete and accepted outcomes, always accompanied by text. These are recorded synthetic outcomes, not real infrastructure health signals.

**Layout Paradigm:** A broad editorial opening with an offset, compact system-path illustration flows into a left-side recovery selector and dominant receiver evidence console. Supporting evidence is grouped below in a disclosure rail. At phone widths the hierarchy becomes a single natural document flow.

**Signature Elements:** A split-square power mark, technical index labels, and a ledger/queue/receiver path that changes its queue caption with the selected plan without revealing hidden receipts in prediction mode.

**Interaction Philosophy:** Keep native radios, selects, buttons and details. Selected states are unmistakable; all controls remain keyboard-operable. Preserve inspect, blind prediction, six-pair comparison, first-decision recap, reset, restart/retry and already-delivered evidence.

**Animation:** A single short entrance and restrained hover transitions; no fake live counters, continuous pulses, flashing effects or fabricated telemetry. Honor reduced-motion preferences.

**Typography System:** Space Grotesk for display headlines and clear product copy, IBM Plex Mono for IDs and technical labels, with dependable system fallbacks. Headlines have tight tracking; body copy stays at least 16px, essential small labels at least 12px. Use tabular figures for receipts.

**Brand Essence:** BLACKOUT helps an on-call reviewer distinguish a restored ledger from a recovery that executes the right work. Precise, bold, accountable.

**Brand Voice:** Short, decisive, evidence-led. Examples: “The ledger survived. Did the right payment?” and “Recorded replay. Inspect the receipts before reopening.”

**Wordmark & Logo:** A custom tightly tracked BLACKOUT logotype paired with an interrupted square/power motif, built with CSS rather than an unrelated illustration.

**Signature Brand Color:** Signal yellow, #e5ff5a.

## Truth and accessibility

Place “Recorded replay” and “Not a live recovery” before interaction. Explicitly label synthetic transfers as local simulation; a receiver row is not a real money movement. A plan without a decision remains “Not verified.” Accepted, rejected and incomplete must have distinct textual labels, not color alone. No statement implies Kiro authored this redesign. Keep genuine existing Kiro files untouched. Include visible focus states, a skip link, reduced-motion handling and a layout without horizontal overflow at 320px.

## Project structure

- `exhibit/template.html`: source HTML, styles and existing browser interaction logic.
- `exhibit/index.html`: generated portable exhibit; preserve embedded recorded evidence.
- `exhibit/evidence.json`: existing reproducible synthetic output, not hand-edited.
- `exhibit/build.py`: existing Python/SQLite generation and fresh-run equality check.
- `exhibit/check-ui.cjs`: current optional Chromium keyboard, decision, prediction and comparison checks.
- `blackout/`, `scenarios/`, `tests/`, `.kiro/`, `comparison/`: preserved engine, regression, genuine Kiro and baseline evidence.
- `plan.md`, `TODO.md`: redesign scope and outcome tracking.

## Asset sources

No decorative stock imagery is needed for this functional recovery tool. Typography references were collected through search and read at https://fonts.floriankarsten.com/space-grotesk and https://www.ibm.com/plex/ . Space Grotesk is released under SIL Open Font License; external font delivery must have local fallbacks. CSS creates the visual motifs, not simulated evidence.

## Approved cinematic extension — December 1, 2026

The owner approved merging pull request #1 and requested multiple luxury images, moving headline letters and richer transitions. This supersedes the earlier no-merge delivery boundary and single-entrance restraint. Preserve the current Codex crash/retry/handoff additions from main `d500e80`; conflict resolution retains both current engine behavior and the approved visual shell.

Place one original obsidian/gold 3D artwork in the hero and three distinct coordinated artworks in a ledger/queue/receiver explanation after the recovery controls. Label them conceptual, never evidence. Use optimized local WebP with explicit dimensions and lazy loading below the fold.

Add a one-time staggered headline-letter entrance and a brief word hover wave with an intact accessible heading name. Add bounded, pointer-driven hero parallax, progressive story-card reveals, subtle button sheen, selected-plan edge treatment, and short result/disclosure entrances. No flashing, continuous fake telemetry, altered receipts, audio or new backend features. Reduced-motion users receive static artwork and text. Graceful absence of motion must never affect recovery logic.

New files: `exhibit/cinematic.js` owns decorative effects only; `exhibit/assets/art/` owns four optimized conceptual illustrations and source notes. Existing template/builder remain the single application path. User authorized merging and the resulting Pages publication; verify the deployed bytes before claiming the enhanced version is live.

## Full software-workspace revision — December 1, 2026

The owner rejected the entire flat rectangular treatment, not only the pictured live form. Rework the whole interface as a coherent software workspace rather than a landing-page section stack. Use a persistent navigation rail, compact application header, rounded layered charcoal/navy surfaces, warm gold accent, consistent rounded controls, grouped setup steps and a companion run-monitor surface. Apply the same system to recorded decisions, blind prediction, comparison, fresh execution, recap, disclosures and downloads. Keep the original conceptual artwork and decorative motion, integrated rather than used as unrelated banners.

The full application still lives in the same static exhibit and uses the existing builder. Sidebar navigation mirrors the existing native mode control; it must not introduce unrelated destinations or fake dashboard telemetry. Fresh monitor state reflects idle/running/verified/unverified only from actual existing DOM state and results. Recordings and browser executions remain explicitly distinct. No changes to the recovery engine, crash evidence, tests' truth contract or original data.

Preserve native keyboard controls, current IDs and test contracts. Reduced-motion users receive immediate/static transitions. The scope is a visual and interaction-layout revision of the current website, with deployment to the same Pages site after verification; do not create another application.

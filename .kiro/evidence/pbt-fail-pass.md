# Property-based tests: failing with seeded bugs, then passing

Point-in-time record, 2026-12-03. Produced by a throwaway PowerShell script that is not kept in the repository, on Windows with Node.
Spec: `.kiro/specs/invariant-properties/`. Checker: `node exhibit/check-properties.cjs` (default seed 20261203, 300 cases per property).

Method. The five files the checker loads were copied to a disposable folder outside the repository. One bug at a time was
introduced there, the checker was run, and the file was restored from the branch before the next bug. Nothing was changed in
the branch to produce the failures. After the last restore, the copy was byte-identical to the branch: **True**.

## control: unmodified copy

Command: `node exhibit/check-properties.cjs`. Exit code: **0**.

```
PASS  PBT-independence: 300 cases (seed 20261203)
PASS  PBT-retry: 300 cases (seed 20261203)
PASS  PBT-replay: 300 cases (seed 20261203)
PASS  PBT-approval: 300 cases (seed 20261203)

PROPERTIES PASS: 4 properties, 300 cases each, seed 20261203
```

## 1. replay reuses the saved verdict
File: `exhibit/verify-case.js` (disposable copy). Change: in replay(), the fresh record takes `verdicts` from the saved file.

Command: `node exhibit/check-properties.cjs`. Exit code: **1**.

```
PASS  PBT-independence: 300 cases (seed 20261203)
PASS  PBT-retry: 300 cases (seed 20261203)
FAIL  PBT-replay at case 10 of 300 (seed 20261203)
      [PBT-replay] an edited verdicts replayed as a match
      original input: {"inputs":{"asOf":"2025-03-10","claimed":"2025-04-07","packet":"full","county":"Wake","receiver":"match","wording":"approved"},"field":"verdicts"}
      shrunk input:   {"inputs":{"asOf":"2025-03-06","claimed":"2025-03-08","packet":"full","county":"Buncombe","receiver":"draft","wording":"received"},"field":"verdicts"}
      reproduce:      node exhibit/check-properties.cjs --seed 20261203 --cases 300 --only PBT-replay
PASS  PBT-approval: 300 cases (seed 20261203)

PROPERTIES FAIL: 1 of 4 properties failed
```

## 2. a retry inserts a second row
File: `exhibit/verify-receiver.js` (disposable copy). Change: the `intake` table loses its PRIMARY KEY and the INSERT loses its ON CONFLICT clause.

Command: `node exhibit/check-properties.cjs`. Exit code: **1**.

```
PASS  PBT-independence: 300 cases (seed 20261203)
FAIL  PBT-retry at case 1 of 300 (seed 20261203)
      [PBT-retry] a replay's resubmission created a second row after operation 1 (replay)
      original input: {"ops":[{"op":"submit","interruption":"before-commit"},{"op":"submit","interruption":"before-commit"},{"op":"submit","interruption":"after-commit"},{"op":"submit","interruption":"none"},{"op":"submit","interruption":"none"},{"op":"submit","interruption":"before-commit"},{"op":"replay"},{"op":"submit","interruption":"after-commit"},{"op":"submit","interruption":"before-commit"},{"op":"submit","interruption":"none"},{"op":"submit","interruption":"none"},{"op":"submit","interruption":"none"},{"op":"replay"}]}
      shrunk input:   {"ops":[{"op":"replay"}]}
      reproduce:      node exhibit/check-properties.cjs --seed 20261203 --cases 300 --only PBT-retry
PASS  PBT-replay: 300 cases (seed 20261203)
PASS  PBT-approval: 300 cases (seed 20261203)

PROPERTIES FAIL: 1 of 4 properties failed
```

## 3. the intake verdict reads the county
File: `exhibit/verify-case.js` (disposable copy). Change: in assess(), the intake verdict ignores the receiver row when the county is Wake.

Command: `node exhibit/check-properties.cjs`. Exit code: **1**.

```
FAIL  PBT-independence at case 7 of 300 (seed 20261203)
      [PBT-independence] different notice inputs changed the intake verdict
      original input: {"a":{"asOf":"2025-03-12","claimed":"2025-04-07","packet":"mixed","county":"Buncombe","receiver":"match","wording":"received"},"b":{"asOf":"2025-03-12","claimed":"2025-03-08","packet":"other","county":"Wake","receiver":"draft","wording":"approved"}}
      shrunk input:   {"a":{"asOf":"2025-03-06","claimed":"2025-03-08","packet":"full","county":"Buncombe","receiver":"match","wording":"received"},"b":{"asOf":"2025-03-06","claimed":"2025-03-08","packet":"full","county":"Wake","receiver":"draft","wording":"received"}}
      reproduce:      node exhibit/check-properties.cjs --seed 20261203 --cases 300 --only PBT-independence
PASS  PBT-retry: 300 cases (seed 20261203)
PASS  PBT-replay: 300 cases (seed 20261203)
PASS  PBT-approval: 300 cases (seed 20261203)

PROPERTIES FAIL: 1 of 4 properties failed
```

## Passing run on the branch

Command: `node exhibit/check-properties.cjs` in the repository. Exit code: **0**.

```
PASS  PBT-independence: 300 cases (seed 20261203)
PASS  PBT-retry: 300 cases (seed 20261203)
PASS  PBT-replay: 300 cases (seed 20261203)
PASS  PBT-approval: 300 cases (seed 20261203)

PROPERTIES PASS: 4 properties, 300 cases each, seed 20261203
```

## What this shows and does not show
- Each of the three bugs is caught by the property named in its output, with the seed and a shrunk input that reproduces it.
- The shrunk input is small, not guaranteed minimal. The shrinker resets one input at a time to its first supported value, or deletes one operation at a time.
- Shrinking keeps any failure of the same property, so the shrunk input can trip a different assertion than the original input did. The printed message is the one for the shrunk input.
- Three bugs is a sample. It does not show that every defect is caught.

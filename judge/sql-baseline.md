# What plain SQL can prove

On March 10, 2025, a fictional Wake County applicant sees “Draft saved” followed by a timeout. The applicant sees the same message whether the connection dropped just before or just after the simulated receiver committed the application. What could a navigator tell the family?

| Public notice and applicant’s draft | Direct SQL on the receiver | BLACKOUT with both sources |
| --- | --- | --- |
| **Deadline.** The March 7 notice extends the Individual Assistance program deadline to April 7. Wake is absent from its county list. The household’s deadline is unconfirmed. | The receiver has intake and decision tables. It stores no public notices or deadlines. | The dated correction links to the notice and spells out the distinction between the program date and Wake household coverage. |
| **Before commit.** The draft identifies DEMO-017. The timeout leaves receipt uncertain. | **0 matching rows** for this case, application and draft fingerprint. Intake is unconfirmed. | The correction says the simulated receiver has no confirmed intake for DEMO-017. |
| **After commit.** Same draft and timeout. The applicant still cannot distinguish the outcomes. | **1 matching row**, receipt **SIM-5BF042E9DB**. This receiver recorded the application. | The correction names DEMO-017 and cites the exact receipt. |
| **Approval.** Neither the public notice nor the draft records an award. | **0 decision rows** for the case and application in both runs. Approval is unconfirmed. | The separate approval sentence identifies the missing evidence. A navigator can repeat the correction and replay the saved case. |

**Plain SQL reaches the same intake and approval conclusions.** An engineer reading the notice alongside the database can reach the deadline conclusion too. BLACKOUT connects each sentence to its evidence and saves the inputs, cited packet, receiver fingerprint and verdicts in a replayable file. This is a historical exercise using a fictional application and a local SQLite receiver. [March 7 extension, NC Department of Public Safety](https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance)

## Run the comparison

From the repository root, with Python 3 and Node.js on your path, run this command. The repository includes the SQLite engine used by the demo.

```sh
python judge/sql_baseline.py
```

To keep the evidence, run `python judge/sql_baseline.py --output sql-evidence` with a new directory name. Open `before-commit.sqlite` and `after-commit.sqlite` with your SQLite client. Their companion JSON files use the verifier’s replay format.

The exporter interrupts the same receiver used by the exhibit on either side of commit, saves each database, and replays the two JSON records. Python opens the files read-only with its own SQLite driver, verifies their hashes against the replay records, and queries the receipts and decisions. A mismatch exits with an error. [Python comparison](sql_baseline.py) · [Case exporter](export_sql_case.cjs) · [Receiver implementation](../exhibit/verify-receiver.js)

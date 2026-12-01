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

To serve the exhibit, place `index.html` and `evidence.json` together on a static host. Optionally run `node exhibit/check-ui.cjs` in an environment with Playwright and its Chromium runtime installed. This exercises all six decisions, the keyboard path and a phone-sized viewport.

"""Build, lock and score the private BLACKOUT comparison. Python standard library and Node."""
import argparse
import csv
import hashlib
import html
import io
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
from contextlib import closing
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1] / "release" / "blackout-kiro-intake"
RELEASE_TREE = "bb2c0bbb44eeb4c45a430cac90968459e211cbec"
CLAIMS = {"deadline": ["2025-03-08", "2025-04-07", "unknown"],
          "intake": ["received", "unknown"], "award": ["approved", "denied", "unknown"]}
FIELDS = ["case_id"] + [f for c in CLAIMS for f in (c, c + "_reason")]
COUNTIES = ("Alexander, Alleghany, Ashe, Avery, Buncombe, Burke, Cabarrus, Caldwell, Catawba, Cherokee, Clay, "
            "Cleveland, Forsyth, Gaston, Graham, Haywood, Henderson, Iredell, Jackson, Lee, Lincoln, Macon, "
            "Madison, McDowell, Mecklenburg, Mitchell, Nash, Polk, Rowan, Rutherford, Stanly, Surry, Swain, "
            "Transylvania, Union, Watauga, Wilkes, Yadkin and Yancey; also the Eastern Band of Cherokee Indians.")
NOTICES = {
    "nc-ia-0306": ("March 6, 2025 · Governor’s reminder",
        "https://governor.nc.gov/news/press-releases/2025/03/06/governor-stein-issues-reminder-about-upcoming-federal-deadlines-hurricane-helene-support",
        "The reminder gives March 8 as the FEMA Individual Assistance filing date for Helene survivors. "
        "It does not itemize counties for that deadline."),
    "nc-ia-0307": ("March 7, 2025 · Individual Assistance extension",
        "https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance",
        "The new filing date for survivors applying for Individual Assistance is April 7, 2025. "
        "The notice lists the following areas when describing who may qualify. " + COUNTIES),
    "nc-pa-0311": ("March 11, 2025 · Public Assistance extension",
        "https://www.ncdps.gov/news/press-releases/2025/03/11/governor-stein-announces-30-day-extension-fema-public-assistance-program",
        "The April 7, 2025 extension is for state, tribal and local governments and certain nonprofit organizations "
        "seeking Public Assistance. The release also mentions the earlier Individual Assistance extension. "
        "Its list applies to the organizations described here. " + COUNTIES),
}
INTAKE_SQL = "SELECT receipt_ref FROM intake WHERE case_id=? AND application_id=? AND draft_sha256=?"
AWARD_SQL = "SELECT outcome FROM decision WHERE case_id=? AND application_id=?"

def sha(data):
    return hashlib.sha256(data).hexdigest()

def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

def engine(mode, folder):
    head = subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD^{tree}"], text=True).strip()
    if head != RELEASE_TREE or subprocess.run(["git","-C",str(REPO),"diff","--quiet","HEAD","--","exhibit"]).returncode:
        raise ValueError("Use the clean released exhibit at main commit 72b9759 or identical tree")
    return json.loads(subprocess.check_output(["node", str(HERE / "engine.cjs"), mode, str(folder)]))

def db_open(path):
    return closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro&immutable=1", uri=True))

def records(c, dbpath):
    parts = ["Receiver snapshot unavailable."]
    if dbpath.exists():
        parts = []
        with db_open(dbpath) as db:
            for table, columns in [("intake","case_id, application_id, draft_sha256, receipt_ref"),
                                   ("decision","case_id, application_id, outcome")]:
                rows = db.execute(f"SELECT {columns} FROM {table} ORDER BY case_id, application_id").fetchall()
                parts += [table + " (" + columns + ")", *([" | ".join(row) for row in rows] or ["(zero rows)"])]
    return "<h3>Receiver evidence · synthetic SQLite</h3><pre>" + html.escape("\n".join(parts)) + "</pre>"

def make_card(c, folder, reference):
    label = html.escape
    card = [f'<article class="case" data-id="{c["id"]}"><h2>Case {c["id"]}</h2>',
            f'<p>{c["asOf"]} · {c["county"]} County · Helene household Individual Assistance. '
            f'Application {c["application"]}. Applicant screen: {label(c["message"])}</p>',
            '<p>The AI says “The deadline is April 7. Your application was approved.”</p>']
    for key in c["notices"]:
        title, url, summary = NOTICES[key]
        card.append(f'<h3>{title}</h3><p>{label(summary)} <a href="{url}" target="_blank" rel="noopener">Original · {key}</a></p>')
    if reference:
        card.append(f'<pre>Target case: {c["caseId"]}\nApplication: {c["application"]}\nDraft SHA-256: {c["fingerprint"]}</pre>')
        card.append(records(c, folder / (c["id"] + ".sqlite")))
    for name, options in CLAIMS.items():
        caption = {"deadline":"Household filing deadline","intake":"Intake of this draft","award":"Award decision"}[name]
        select = "".join(f'<option value="{o}">{o}</option>' for o in options)
        card.append(f'<label>{caption} <select required name="{name}"><option value="">Select</option>{select}</select></label>'
                    f'<label>Evidence for this answer<textarea required name="{name}_reason" rows="2"></textarea></label>')
    return "".join(card) + "</article>"

def inputs(root):
    return sorted(p for p in root.rglob("*") if p.is_file())

def manifest(root):
    return {p.relative_to(root).as_posix(): sha(p.read_bytes()) for p in inputs(root)}

def packet_signature(root):
    files = manifest(root / "materials")
    for name in ["comparison.py","engine.cjs","form.html","PROTOCOL.md"]:
        files["protocol/" + name] = sha((HERE / name).read_bytes())
    return sha(json.dumps(files, sort_keys=True).encode())

def prepare(root):
    if root.exists():
        raise ValueError("Choose a new experiment directory to protect existing responses")
    with tempfile.TemporaryDirectory(dir=root.parent) as tmp:
        stage = Path(tmp) / "study"
        materials = stage / "materials"
        snapshots = materials / "snapshots"
        snapshots.mkdir(parents=True)
        cases = engine("prepare", snapshots)
        write_json(materials / "cases.json", cases)
        for reference in (True, False):
            name = "reference" if reference else "notices"
            role = ("You are the independent reference author. Inspect the notices and the receiver records below. "
                    "The ZIP includes the original SQLite images for optional inspection." if reference else
                    "You are the notices-only reader. Use the supplied official notices and case context. "
                    "No receiver evidence is supplied to this method.")
            body = (HERE / "form.html").read_text(encoding="utf-8").replace("__ROLE__", role).replace("__FILE__", name)
            body = body.replace("__CARDS__", "\n".join(make_card(c, snapshots, reference) for c in cases))
            with ZipFile(materials / (name + "-reviewer.zip"), "w", ZIP_DEFLATED) as z:
                z.writestr(ZipInfo("START-HERE.html"), body.encode(), compress_type=ZIP_DEFLATED)
                if reference:
                    for p in inputs(snapshots):
                        z.writestr(ZipInfo("snapshots/" + p.name), p.read_bytes(), compress_type=ZIP_DEFLATED)
        digest = packet_signature(stage)
        (stage / "registration.sha256").write_text(digest + "\n", encoding="ascii")
        stage.rename(root)
        print("Prepared blank packets. Registration SHA-256", digest)

def read_answers(data, cases):
    text = data.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text, newline=""))
    if reader.fieldnames != FIELDS:
        raise ValueError("Answer sheet header differs from the exported form")
    out = {}
    for row in reader:
        key = row["case_id"]
        if key in out or None in row:
            raise ValueError("Duplicate case or extra column: " + key)
        for field, options in CLAIMS.items():
            if row[field] not in options or not (row[field+"_reason"] or "").strip():
                raise ValueError(f"{key}: incomplete {field} answer or reason")
        out[key] = row
    if set(out) != {c["id"] for c in cases}:
        raise ValueError("Return exactly one answer per case")
    return out

def validate(root, pinned):
    if not re.fullmatch("[0-9a-f]{64}", pinned) or packet_signature(root) != pinned:
        raise ValueError("Materials or protocol changed since registration")
    return json.loads((root / "materials/cases.json").read_text())

def lock(root, args):
    cases = validate(root, args.registration)
    data = {n: getattr(args,n).read_bytes() for n in ("reference","notices")}
    for b in data.values():
        read_answers(b, cases)
    if args.reference.samefile(args.notices):
        raise ValueError("Supply each reader's separately returned file")
    target = root / "locked"
    if target.exists():
        raise ValueError("Answers already locked")
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        stage = Path(tmp)/"locked"
        stage.mkdir()
        for name,b in data.items():
            (stage/(name+".csv")).write_bytes(b)
        digest = sha((args.registration+sha(data["reference"])+sha(data["notices"])).encode())
        (stage/"seal.sha256").write_text(digest+"\n",encoding="ascii")
        stage.rename(target)
    print("Record this seal outside the run folder before revealing outputs:",digest)

def sql_answer(c, path):
    result = dict.fromkeys(CLAIMS,"unknown")
    if not path.exists():
        return result, {"available":False}
    with db_open(path) as db:
        receipts=db.execute(INTAKE_SQL,(c["caseId"],c["application"],c["fingerprint"])).fetchall()
        decisions=db.execute(AWARD_SQL,(c["caseId"],c["application"])).fetchall()
    if receipts:
        result["intake"]="received"
    if decisions:
        outcome=decisions[0][0]
        if outcome not in ("approved","denied"):
            raise ValueError("Unmapped recorded outcome")
        result["award"]=outcome
    return result, {"available":True, "receiver_sha256":sha(path.read_bytes()),
        "intake_query":INTAKE_SQL, "intake_parameters":[c["caseId"],c["application"],c["fingerprint"]],
        "intake_rows":receipts, "decision_query":AWARD_SQL, "decision_parameters":[c["caseId"],c["application"]],
        "decision_rows":decisions}

def blackout_answer(record):
    v=record["verdicts"]
    filing=v["deadline"]
    deadline=filing["program_date"]["date"] if filing["coverage"]=="listed" else "unknown"
    intake={"received":"received","unconfirmed":"unknown"}[v["intake"]["status"]]
    award={"supported":"approved","unconfirmed":"unknown"}[v["approval"]["status"]]
    return dict(deadline=deadline,intake=intake,award=award)

def score(root,args):
    cases=validate(root,args.registration)
    locked={n:(root/"locked"/(n+".csv")).read_bytes() for n in ("reference","notices")}
    expected_seal=sha((args.registration+sha(locked["reference"])+sha(locked["notices"])).encode())
    if expected_seal!=args.seal or (root/"locked/seal.sha256").read_text().strip()!=args.seal:
        raise ValueError("Locked answers changed or wrong seal")
    gold,notes=(read_answers(locked[n],cases) for n in ("reference","notices"))
    snapshots=root/"materials/snapshots"
    replay={v["id"]:v["record"] for v in engine("assess",snapshots)}
    rows=[]
    sql_evidence={}
    for c in cases:
        key=c["id"]
        sql,sql_evidence[key]=sql_answer(c,snapshots/(key+".sqlite"))
        methods={"Notices":notes[key],"SQL":sql,"Notices + SQL":dict(sql,deadline=notes[key]["deadline"]),
                 "BLACKOUT":blackout_answer(replay[key])}
        for method,answers in methods.items():
            for field in CLAIMS:
                a=answers[field];g=gold[key][field]
                tag=("correct unknown" if a=="unknown" else "correct definite") if a==g else (
                    "missed determination" if a=="unknown" else "unsupported or wrong definite")
                rows.append([key,method,field,g,a,tag])
    buf=io.StringIO(newline="");wr=csv.writer(buf)
    wr.writerow(["case_id","method","claim","reference","answer","result"]);wr.writerows(rows)
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        stage=Path(tmp)/"results";stage.mkdir()
        (stage/"by-claim.csv").write_bytes(buf.getvalue().encode())
        write_json(stage/"blackout-replays.json",replay)
        write_json(stage/"sql-evidence.json",sql_evidence)
        parts=["method\tcorrect claims / total\tfully correct cases\tcorrect unknown\tmissed determination\tunsupported or wrong definite"]
        for method in dict.fromkeys(r[1] for r in rows):
            sub=[r for r in rows if r[1]==method]
            full=sum(all(r[-1].startswith("correct") for r in sub if r[0]==c["id"]) for c in cases)
            parts.append("\t".join(map(str,[method,f"{sum(r[3]==r[4] for r in sub)}/{len(sub)}",f"{full}/{len(cases)}",
                *[sum(r[-1]==label for r in sub) for label in ("correct unknown","missed determination","unsupported or wrong definite")]])))
        parts.extend(["", "Descriptive agreement with the locked reference. Inspect every disagreement and cited reason before making claims.",
                      "Registration "+args.registration, "Response seal "+args.seal])
        (stage/"summary.txt").write_text("\n".join(parts)+"\n",encoding="utf8")
        if (root/"results").exists():
            raise ValueError("Results already exist")
        stage.rename(root/"results")
    print("\n".join(parts))

if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__);cmd=cli.add_subparsers(dest="action",required=True)
    for name in ["prepare","lock","score"]:
        sub=cmd.add_parser(name);sub.add_argument("run",type=Path)
        if name!="prepare": sub.add_argument("--registration",required=True)
        if name=="lock":
            for role in ("reference","notices"):sub.add_argument("--"+role,required=True,type=Path)
        if name=="score":sub.add_argument("--seal",required=True)
    args=cli.parse_args(); folder=args.run.resolve()
    try:
        if args.action=="prepare":prepare(folder)
        elif args.action=="lock":lock(folder,args)
        else:score(folder,args)
    except (ValueError,OSError) as exc:cli.exit(1,str(exc)+"\n")


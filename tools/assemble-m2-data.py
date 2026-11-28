#!/usr/bin/env python3
# Set AEGISWEB_DATA_HUB to the source archive directory and
# AEGISWEB_CURATED_INTEL to the curated-intel.ts input file.
# The generated data ships with the sites.
"""AegisWeb M2 data assembly (own code, data only).

Reads ONLY data files as text/JSON:
  - hub/delphi-payloads/*.json + delphi-submitted-ledger.jsonl +
    delphi-markets-20261126.json  -> Site A 12-case dataset
  - tools/top20.json (computed by tools/compute-top20.py) +
    token-radar curated-intel.ts read AS TEXT (regex extraction of the
    PLAYBOOKS / SUBSECTORS string tables for the Top 20 slugs; the file
    is never imported, executed or copied)
    -> Site B Top 20 dataset (factors + 6-step playbooks)

Writes:
  - veripulse/data/delphi-cases.json
  - alpharadar/data/top20.json
"""
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HUB = Path(os.environ.get("AEGISWEB_DATA_HUB", ROOT.parent / "hub"))
INTEL = Path(os.environ.get("AEGISWEB_CURATED_INTEL", ROOT.parent / "token-radar-01" / "lib" / "curated-intel.ts"))

# --- Site A: 12 Delphi cases -------------------------------------------
PAYLOAD_FILES = {
    "wikipedia": None,  # notes transcribed from delphi-trial-results.md
    "ietf": None,
    "go": "phase9-go.json", "bun": "phase9-bun.json", "node": "phase9-node.json",
    "korea": "phase9-korea.json", "fide": "phase9-fide.json",
    "aeschi": "phase9-aeschi.json", "france": "phase9-france.json",
    "mexico": "phase9-mexico.json", "valencia": "phase10-valencia.json",
    "pnog": "phase10-pnog.json",
}
TITLES = {
    "wikipedia": "English Wikipedia article count", "ietf": "IETF IESG DISCUSS on draft-ietf-mpls-mna-ioam",
    "go": "Go 1.27.5 release", "bun": "Bun v1.4.6 release", "node": "Node.js v26.14.0 release",
    "korea": "South Korea 2027 budget bill", "fide": "FIDE World Championship, Sindarov leads after Game 8",
    "aeschi": "Thomas Aeschi elected to Swiss Federal Council",
    "france": "France invokes Article 49.3 on the 2027 PLFSS",
    "mexico": "Mexico November 2026 CPI at 3.80% or higher",
    "valencia": "Valencia Marathon men's winner under 2:03:00",
    "pnog": "German Bundestag passes PNOG in final third reading",
}
POTS = {"go": 19.60, "bun": 19.38, "node": 15.76, "korea": 16.41,
        "valencia": 12.20, "pnog": 16.62}  # USD remaining, as recorded; others not recorded
STATUS = {"wikipedia": ("judged", "duplicate", "not_accepted"),
          "ietf": ("judged", "duplicate", "not_accepted")}
# Notes for the two Phase 8.1 trial cases, as documented in delphi-trial-results.md.
TRIAL_NOTES = {
    "wikipedia": {
        "note": "2026-11-25 18:48 UTC siteinfo API: articles=7,269,178, 6,322 below the 7,275,500 threshold, about 14.7 days left, about 430 net new articles per day needed; recentchanges 24h (11-24 18:00Z to 11-25 18:00Z) main-namespace new pages 1,277 (gross).",
        "links": ["https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json",
                  "https://en.wikipedia.org/w/api.php?action=query&list=recentchanges&rcnamespace=0&rcdir=newer&rcstart=2026-11-24T18:00:00Z&rcend=2026-11-25T18:00:00Z&format=json"],
        "marketAddress": "0x7a17b76f7f1cda20e8bc5a88166c4732e6db39f5",
    },
    "ietf": {
        "note": "Datatracker: -18 uploaded 2026-11-25T01:47Z (after market creation 11-24 09:08Z); document in IESG Evaluation, IANA state Version Changed - Review Needed. Official ballot page 2026-11-25 ~18:50Z: 14 IESG members, only Jim Guichard Yes, 13 No Record, DISCUSS 0; 9 more YES/NO OBJECTION needed to pass.",
        "links": ["https://datatracker.ietf.org/doc/draft-ietf-mpls-mna-ioam/ballot/",
                  "https://datatracker.ietf.org/api/v1/doc/document/?name=draft-ietf-mpls-mna-ioam"],
        "marketAddress": "0xda5d046f5bac4bbfa5abe32bc52787725548d4ee",
    },
}

ledger_by_addr = {}
for line in open(HUB / "delphi-submitted-ledger.jsonl"):
    d = json.loads(line)
    ledger_by_addr[d["marketAddress"]] = d

markets = {m["address"]: m for m in json.load(open(HUB / "delphi-markets-20261126.json"))}
cases = []
for slug, fname in PAYLOAD_FILES.items():
    if fname:
        p = json.load(open(HUB / "delphi-payloads" / fname))
        note, links, addr = p["note"], p["links"], p["marketAddress"]
    else:
        t = TRIAL_NOTES[slug]
        note, links, addr = t["note"], t["links"], t["marketAddress"]
    sub = ledger_by_addr[addr]
    m = markets.get(addr, {})
    status, verdict, outcome = STATUS.get(slug, ("queued", None, None))
    cases.append({
        "slug": slug, "title": TITLES[slug], "marketAddress": addr,
        "submissionId": sub["submissionId"], "submittedAt": sub["submittedAt"],
        "idempotencyKey": sub["idempotencyKey"], "payloadHash": sub["payloadHash"],
        "status": status, "verdict": verdict, "outcome": outcome,
        "question": m.get("question"), "yesOdds": m.get("odds", {}).get("yes"),
        "closesAt": m.get("closesAt"), "evidenceCutoffAt": m.get("evidenceCutoffAt"),
        "potRemainingUsd": POTS.get(slug), "note": note, "links": links,
    })
cases.sort(key=lambda c: c["submittedAt"])
assert len(cases) == 12, len(cases)
out_a = {"source": "DoraHacks Delphi evidence submissions (12/12 sealed safety net, 2026-11-25/26)",
         "asOf": "2026-11-26", "count": 12,
         "judged": 2, "queued": 10,
         "note": "Evidence only: these are the submitted evidence notes and their first-hand sources. No betting, no wagering, no odds placement.",
         "cases": cases}
(ROOT / "veripulse" / "data" / "delphi-cases.json").write_text(json.dumps(out_a, indent=1, ensure_ascii=False))
print("Site A cases:", [(c["slug"], c["status"]) for c in cases])

# --- Site B: Top 20 ------------------------------------------------------
top20 = json.load(open(ROOT / "tools" / "top20.json"))
text = INTEL.read_text()


def extract_table(name):
    """Extract a Record<string, ...> string table from the .ts text."""
    m = re.search(re.escape(name) + r": Record<string, [^>]+> = \{(.*?)\n\};", text, re.S)
    if not m:
        m = re.search(re.escape(name) + r": Record<string, string\[\]> = \{(.*?)\n\};", text, re.S)
    return m.group(1) if m else ""


def extract_playbook(slug):
    m = re.search(r'  "' + re.escape(slug) + r'": \[\n(.*?)\n  \],', text, re.S)
    if not m:
        return None
    return re.findall(r'"((?:[^"\\]|\\.)*)"', m.group(1))


def extract_subsector(slug):
    m = re.search(r'  "' + re.escape(slug) + r'": "((?:[^"\\]|\\.)*)",', text)
    return json.loads('"' + m.group(1) + '"') if m else None


COST_TIME = [
    ("Cost: ${capital} of capital and about $8 of gas.", "Time: 15 minutes to set up."),
    ("Cost: about $2 of gas a week.", "Time: 10 minutes a week."),
    ("Cost: one extra swap, about $3 of gas.", "Time: 10 minutes."),
    ("Cost: the ${capital} stays in the position.", "Time: 30 days or more."),
    ("Cost: about $4 of gas to exit.", "Time: 10 minutes to unwind."),
    ("Cost: no fee to check, and never pay to claim.", "Time: 10 minutes a week."),
]


def capital_for(tvl):
    return 250 if tvl >= 500_000_000 else 150 if tvl >= 100_000_000 else 100


rows = []
for r in top20["rows"]:
    slug = r["slug"]
    steps_raw = extract_playbook(slug)
    if steps_raw is None:
        print(f"WARNING: no bespoke playbook for {slug}; using matrix fallback note", file=sys.stderr)
        steps = [{"step": i + 1, "text": "See the token-radar matrix playbook for this protocol (Category x Chain x TVL-tier x Momentum).",
                  "cost": "—", "time": "—"} for i in range(6)]
    else:
        cap = capital_for(r["tvl_usd"])
        steps = [{"step": i + 1,
                  "text": s,
                  "cost": COST_TIME[i][0].replace("${capital}", str(cap)),
                  "time": COST_TIME[i][1]} for i, s in enumerate(steps_raw)]
    rows.append({**r, "subsector": extract_subsector(slug) or r["category"],
                 "farm_steps": steps})
out_b = {"as_of": top20["as_of"], "source": top20["source"], "model": top20["model"],
         "model_text": top20["model_text"],
         "note": "Top 20 pre-token protocols by implied FDV under the eight-factor model (TVL x 7 multipliers + F_infra). Snapshot 2026-11-14; Top 16 values verified identical to the v2 spotlight. Not investment advice; no token exists for these protocols.",
         "rows": rows}
(ROOT / "alpharadar" / "data" / "top20.json").write_text(json.dumps(out_b, indent=1, ensure_ascii=False))
print("Site B rows:", len(rows), "playbook steps per row:", [len(r["farm_steps"]) for r in rows])

#!/usr/bin/env python3
"""Apply a record written on the website (or by hand) to the repository, and turn web submissions into pull requests.

A record arrives as the text of data/sources/<citekey>.yaml, plus a BibTeX entry when the paper is in
neither bib/qvault.bib nor bib/candidates.bib. `apply` makes the same changes a curator makes by hand:

  1. writes data/sources/<citekey>.yaml,
  2. moves the paper's entry from bib/candidates.bib into bib/qvault.bib (or adds the given entry), and
     sets qv_tier, qv_extracted_from, qv_extracted_read and qv_curated from the record's `curation` block,
  3. appends a row to logs/curation_log.csv.

The website runs `prepare` in the browser before its Check button runs validate.py, so a check on the
website and a check on the command line see the same files.

Usage:
  python scripts/submit_record.py apply record.yaml [--bib entry.bib] [--curator NAME]
  python scripts/submit_record.py from-issue 42      # what .github/workflows/submit-record.yml runs

`from-issue` reads a "Submit a record" issue through the GitHub API, rebuilds branch record/<citekey>
from main, applies the record, runs validate.py, build.py and vor_queue.py, and opens or updates a pull
request. If validate.py reports errors it replies with them on the issue and pushes nothing. It never
merges. Issue text is read inside Python and never passed to a shell.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path

import yaml

from qvlib import BIB_PATH, CANDIDATES_PATH, LOG_DIR, ROOT, SOURCES_DIR, parse_bib, pr_link, read_bib, write_bib

KEY_RE = re.compile(r"^[a-z]+\d{4}[a-z]+[a-z]?$")
LABEL, NEEDS_FIX = "record-submission", "record-needs-fix"
TRUSTED = {"OWNER", "MEMBER", "COLLABORATOR"}
BOT = ["-c", "user.name=github-actions[bot]",
       "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com"]


class RecordError(ValueError):
    """The submission cannot be applied. The message is shown to the person who sent it."""


def strip_fence(text: str) -> str:
    """The text inside a ```yaml or ```bibtex fence, or the text itself when there is none."""
    m = re.search(r"```[\w-]*\n(.*?)```", text or "", re.S)
    return (m.group(1) if m else (text or "")).strip("\n") + "\n"


def _measurements(rec: dict) -> list[tuple]:
    """Each headline value as (identity, value, unit). The identity is device, quantity, statistic, location and version."""
    out = []
    for m in (rec or {}).get("measurements") or []:
        if isinstance(m, dict):
            out.append(((m.get("device"), m.get("quantity"), m.get("statistic"), m.get("data_location"), m.get("source_version")),
                        m.get("value"), m.get("unit")))
    return out


def value_changes(old: dict | None, new: dict) -> list[str]:
    """Headline values that a submission removed or changed. Q-Vault never overwrites a number, so each
    one needs a reason in the pull request (normally: mark the old one superseded and add the new one).
    An old value kept in the new record, with any status (superseded included), is not a change."""
    if not old:
        return []
    remaining = _measurements(new)
    notes = []
    for k, v, u in _measurements(old):
        name = f"{k[0]} {k[1]} ({k[2]}, {k[3]})"
        keep = next((i for i, (k2, v2, u2) in enumerate(remaining) if k2 == k and (v2, u2) == (v, u)), None)
        if keep is not None:
            remaining.pop(keep)
            continue
        other = next(((v2, u2) for k2, v2, u2 in remaining if k2 == k), None)
        notes.append(f"changed {name} from {v} {u} to {other[0]} {other[1]}" if other else f"removed {name} = {v} {u}")
    return notes


def prepare(record_text: str, bib_text: str = "", curator: str = "", date: str = "", root: Path = ROOT) -> dict:
    """Apply a record to the files under `root`. Returns a summary. Raises RecordError when it cannot."""
    try:
        rec = yaml.safe_load(record_text)
    except yaml.YAMLError as e:
        raise RecordError(f"The record is not valid YAML: {e}") from None
    if not isinstance(rec, dict):
        raise RecordError("The record must be a YAML mapping that starts with `citekey:`.")
    key = str(rec.get("citekey") or "")
    if not KEY_RE.match(key):
        raise RecordError(f"citekey '{key}' does not look like familyYEARword, for example place2020new.")
    cur = rec.get("curation") or {}
    tier, version = cur.get("tier"), cur.get("source_version")

    src_dir, log_dir = root / SOURCES_DIR.relative_to(ROOT), root / LOG_DIR.relative_to(ROOT)
    bib_path, cand_path = root / BIB_PATH.relative_to(ROOT), root / CANDIDATES_PATH.relative_to(ROOT)
    path = src_dir / f"{key}.yaml"
    old = yaml.safe_load(path.read_text()) if path.exists() else None

    header, entries = read_bib(bib_path)
    entry = next((e for e in entries if e["key"] == key), None)
    moved = added = False
    if entry is None:
        cand_header, cands = read_bib(cand_path) if cand_path.exists() else ("", [])
        entry = next((e for e in cands if e["key"] == key), None)
        if entry is not None:
            write_bib(cand_header, [e for e in cands if e["key"] != key], cand_path)
            moved = True
        elif bib_text.strip():
            given = parse_bib(strip_fence(bib_text) if "```" in bib_text else bib_text.strip() + "\n")[1]
            if len(given) != 1 or given[0]["key"] != key:
                raise RecordError(f"The BibTeX must hold exactly one entry, with key {key}.")
            entry, added = given[0], True
            entry["fields"].setdefault("qv_status", "published" if entry["fields"].get("doi") else "preprint")
            entry["fields"].setdefault("qv_bib_status", "submitted_from_website")
        else:
            raise RecordError(f"{key} is in neither bib/qvault.bib nor bib/candidates.bib. Add its BibTeX entry, "
                              "or suggest the paper first so the bot fetches the entry from doi.org.")
        entries.append(entry)
    f = entry["fields"]
    if tier:
        f["qv_tier"] = str(tier)
    if version:
        f["qv_extracted_from"] = str(version)
    if cur.get("source_read"):
        f["qv_extracted_read"] = str(cur["source_read"])
    f.setdefault("qv_vor_checked", "no")
    if moved or added:
        f["qv_curated"] = date or dt.date.today().isoformat()
    write_bib(header, entries, bib_path)
    path.write_text(record_text if record_text.endswith("\n") else record_text + "\n")

    log = log_dir / "curation_log.csv"
    action = "web_edit" if old else "web_new"
    with open(log, "a", newline="") as fh:
        csv.writer(fh).writerow([date or dt.date.today().isoformat(), key, action, curator or cur.get("curated_by", ""),
                                 version or "", tier or "", "submitted through the website"])
    return {"citekey": key, "new": old is None, "bib": "moved from candidates" if moved else "added" if added else "updated",
            "changes": value_changes(old, rec), "n_measurements": len(rec.get("measurements") or []),
            "n_series": len(rec.get("series") or [])}


# ------------------------------------------------------------------ the GitHub side

def sh(*args: str, check: bool = True, input: str | None = None) -> str:
    r = subprocess.run(args, cwd=ROOT, text=True, capture_output=True, input=input)
    if check and r.returncode:
        raise RuntimeError(f"{' '.join(args[:3])} failed: {r.stderr.strip()}")
    return r.stdout


def issue_fields(body: str) -> dict:
    """Fields of the "Submit a record" issue form, which renders as '### Label' then the answer."""
    out, label = {}, None
    for line in (body or "").splitlines():
        m = re.match(r"^###\s+(.*)$", line)
        if m:
            label = m.group(1).strip().lower()
            out[label] = ""
        elif label is not None:
            out[label] += line + "\n"
    return {k: ("" if v.strip() == "_No response_" else v.strip("\n")) for k, v in out.items()}


def comment(n: int, text: str) -> None:
    sh("gh", "issue", "comment", str(n), "--body-file", "-", input=text)


def from_issue(n: int) -> int:
    issue = json.loads(sh("gh", "issue", "view", str(n), "--json", "body,author"))
    assoc = json.loads(sh("gh", "api", f"repos/{{owner}}/{{repo}}/issues/{n}", "--jq", "{a: .author_association}"))["a"]
    if assoc not in TRUSTED:
        comment(n, "Thank you. Record submissions from outside the project are turned into pull requests by a "
                   "curator, who has been notified by this issue.")
        return 0
    form = issue_fields(issue["body"])
    record = strip_fence(form.get("record (yaml)", ""))
    bib = form.get("bibtex entry (only for a paper not yet in q-vault)", "")
    note = form.get("what changed and why", "")
    who = f"@{issue['author']['login']}"
    today = dt.date.today().isoformat()

    sh("git", "fetch", "--quiet", "origin", "main")
    sh("git", "checkout", "--quiet", "-B", "record-work", "origin/main")
    try:
        res = prepare(record, bib, curator=who, date=today)
    except RecordError as e:
        sh("gh", "issue", "edit", str(n), "--add-label", NEEDS_FIX, check=False)
        comment(n, f"This record could not be applied.\n\n> {e}\n\nEdit the issue to fix it and I will try again.")
        return 1
    key = res["citekey"]
    branch = f"record/{key}"
    v = subprocess.run([sys.executable, "scripts/validate.py"], cwd=ROOT, text=True, capture_output=True)
    report = (v.stdout + v.stderr).strip()
    if v.returncode:
        sh("git", "checkout", "--quiet", "--", ".")
        sh("git", "clean", "-fdq", "data/sources")
        sh("gh", "issue", "edit", str(n), "--add-label", NEEDS_FIX, check=False)
        errors = "\n".join(l for l in report.splitlines() if l.startswith("ERROR")) or report[-3000:]
        comment(n, f"`scripts/validate.py` found problems, so I did not open a pull request.\n\n```\n{errors}\n```\n\n"
                   "Fix them in the website editor (the Check button shows the same list) and edit this issue, "
                   "or paste the corrected record into it.")
        return 1
    sh(sys.executable, "scripts/build.py")
    sh(sys.executable, "scripts/vor_queue.py")
    sh("git", "add", "data/sources", "data/build", "bib", "logs")
    if not subprocess.run(["git", "diff", "--cached", "--quiet", "--", "data/sources", "bib"], cwd=ROOT).returncode:
        comment(n, f"The submitted record is identical to {key} on main, so there is nothing to review.")
        return 0
    sh("git", *BOT, "commit", "--quiet", "-m",
       f"curate({key}): {'new record' if res['new'] else 'edit'} from the website (#{n})\n\nSubmitted by {who}.")
    sh("git", "push", "--quiet", "--force", "origin", f"HEAD:refs/heads/{branch}")

    warnings = "\n".join(l for l in report.splitlines() if l.startswith("WARN") and f"[{key}]" in l)
    changes = "\n".join(f"- {c}" for c in res["changes"])
    body = (f"Record **{key}** submitted through the website by {who} in #{n}. Closes #{n}.\n\n"
            f"{note}\n\n"
            f"* {'New record' if res['new'] else 'Edited record'}, {res['n_measurements']} headline values, "
            f"{res['n_series']} series. Bibliography entry {res['bib']}.\n"
            "* `validate.py` passed, and `build.py` and `vor_queue.py` were run by the bot.\n\n"
            + (f"### Values removed or changed\n\nQ-Vault never overwrites a number. Each line below needs either a "
               f"superseded entry with a row in `logs/version_log.csv`, or a reason.\n\n{changes}\n\n" if changes else "")
            + (f"### Warnings for this record\n\n```\n{warnings}\n```\n\n" if warnings else "")
            + "### Reviewer\n\n- [ ] Every new or changed number matches its `data_location` in the stated version\n"
            "- [ ] The tier is honest (B needs the full text)\n\nThis pull request was opened by a bot. It never merges.\n")
    open_pr = sh("gh", "pr", "list", "--head", branch, "--state", "open", "--json", "number", "--jq", ".[0].number").strip()
    title = f"curate({key}): {'new record' if res['new'] else 'edit'} from the website"
    if open_pr:
        sh("gh", "pr", "edit", open_pr, "--title", title, "--body-file", "-", input=body)
        url = sh("gh", "pr", "view", open_pr, "--json", "url", "--jq", ".url").strip()
    else:
        r = subprocess.run(["gh", "pr", "create", "--head", branch, "--base", "main", "--title", title, "--body-file", "-"],
                           cwd=ROOT, text=True, capture_output=True, input=body)
        if r.returncode:
            # The repository does not let GitHub Actions open pull requests, so a person opens it from a link.
            print(f"could not open the pull request: {r.stderr.strip()}")
            sh("gh", "issue", "edit", str(n), "--remove-label", NEEDS_FIX, check=False)
            comment(n, f"`validate.py` passed and the tables are rebuilt on branch `{branch}`.\n\n"
                       f"**[Open the pull request]({pr_link(branch, title, body)})**, with its title and description filled in. "
                       "A curator then checks the numbers against the paper and merges it. Editing this issue updates the branch.")
            return 0
        url = r.stdout.strip()
    sh("gh", "issue", "edit", str(n), "--remove-label", NEEDS_FIX, check=False)
    comment(n, f"`validate.py` passed and the tables are rebuilt. Pull request for review: {url}\n\n"
               "A curator checks the numbers against the paper and merges it. Editing this issue updates the pull request.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("apply", help="apply a record file to this checkout")
    a.add_argument("record")
    a.add_argument("--bib", help="file with the BibTeX entry, for a paper in neither bibliography")
    a.add_argument("--curator", default="")
    i = sub.add_parser("from-issue", help="turn a 'Submit a record' issue into a pull request (the bot)")
    i.add_argument("number", type=int)
    args = ap.parse_args()
    if args.cmd == "from-issue":
        return from_issue(args.number)
    try:
        res = prepare(Path(args.record).read_text(), Path(args.bib).read_text() if args.bib else "", args.curator)
    except RecordError as e:
        print(f"ERROR {e}")
        return 1
    print(json.dumps(res, indent=2))
    print("Now run: python scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())

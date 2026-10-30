#!/usr/bin/env python3
"""Keep one pull request, the intake batch, that adds every pending paper suggestion to bib/candidates.bib.

Usage:
  python scripts/intake_batch.py sync                  # what .github/workflows/suggest-paper.yml runs
  python scripts/intake_batch.py sync --recheck 12     # issue 12 was edited, so look it up again
  python scripts/intake_batch.py sync --dry-run        # print what would happen, change nothing

Each run rebuilds branch intake/queue from main:
  1. Start from bib/candidates.bib on main.
  2. Keep the papers of the previous batch whose suggestion issue is still open and not labelled reject.
  3. Look up each open suggestion issue that is not labelled intake-checked yet, add it with
     scripts/suggest.py, reply on the issue and label it intake-checked.
  4. Close the issues labelled reject, with a reply.
  5. Regenerate logs/vor_queue.csv, validate, force-push the branch, and open or update the pull request.
Because the branch is rebuilt from main every time, it never conflicts with main, and a run that was
cancelled or failed is made good by the next one. Merging the pull request accepts the whole batch.
This script never merges.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time

from import_zotero import CANDIDATES_HEADER
from qvlib import CANDIDATES_PATH, ROOT, parse_bib, pr_link, write_bib
from suggest import from_issue_form, reply, suggest

BRANCH = "intake/queue"
SUGGESTION, CHECKED, REJECT = "paper-suggestion", "intake-checked", "reject"
LABELS = {SUGGESTION: ("1D76DB", "Paper suggested for Q-Vault"),
          CHECKED: ("C2E0C6", "The suggestion bot has looked this paper up"),
          REJECT: ("B60205", "Curator: drop this paper from the intake batch")}
BOT = ["-c", "user.name=github-actions[bot]",
       "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com"]


def sh(*args: str, check: bool = True) -> str:
    """Run a command without a shell and return its output."""
    r = subprocess.run(args, cwd=ROOT, text=True, capture_output=True)
    if check and r.returncode:
        raise RuntimeError(f"{' '.join(args[:3])} failed: {r.stderr.strip()}")
    return r.stdout


def candidates_at(ref: str) -> tuple[str, list[dict]]:
    """(header, entries) of bib/candidates.bib at a git ref. No file means no entries."""
    r = subprocess.run(["git", "show", f"{ref}:bib/candidates.bib"], cwd=ROOT, text=True, capture_output=True)
    return parse_bib(r.stdout) if r.returncode == 0 else ("", [])


def issue_of(entry: dict) -> int | None:
    v = entry["fields"].get("qv_suggestion_issue", "")
    return int(v) if v.isdigit() else None


def pr_body(batch: list[dict]) -> str:
    rows = []
    for e in batch:
        f = e["fields"]
        link = f"https://doi.org/{f['doi']}" if f.get("doi") else f"https://arxiv.org/abs/{f.get('eprint', '')}"
        title = f.get("title", "").replace("|", "/").replace("{", "").replace("}", "")
        checks = []
        if f.get("qv_possible_match"):
            checks.append(f"same work as `{f['qv_possible_match']}`?")
        if f.get("qv_relevance_score", "0") == "0":
            checks.append("in scope?")
        n = issue_of(e)
        rows.append(f"| `{e['key']}` | [{title}]({link}) | {f.get('year', '')} | {f.get('qv_relevance_score', '')} | "
                    f"`{f.get('qv_suggested_by', '')}` | {f'#{n}' if n else ''} | {', '.join(checks)} |")
    closes = [f"Closes #{n}" for n in sorted({issue_of(e) for e in batch} - {None})]
    return "\n".join([
        "This pull request adds the suggested papers below to the intake queue (`bib/candidates.bib`). The "
        "suggestion bot keeps it up to date. Each new suggestion is added, and a paper is removed when its issue "
        "gets the label `reject` or is closed.", "",
        "**Merge to accept every paper listed. To drop one, add the label `reject` to its issue.**", "",
        "| Citekey | Paper | Year | Score | Suggested by | Issue | Check |",
        "|---|---|---|---|---|---|---|", *rows, "",
        "The score counts coherence and loss keywords in the title and abstract, so it only orders the list. "
        "After merging, each paper waits in `logs/vor_queue.csv` as a `new_source` task until it is curated with "
        "`/curate <citekey>`.", "", *closes, ""])


def sync(recheck: int | None, dry_run: bool) -> int:
    sh("git", "fetch", "--quiet", "origin", "main")
    have_branch = bool(sh("git", "ls-remote", "--heads", "origin", BRANCH).strip())
    if have_branch:
        sh("git", "fetch", "--quiet", "origin", BRANCH)
    header, on_main = candidates_at("origin/main")
    main_keys = {e["key"] for e in on_main}
    previous = [e for e in candidates_at(f"origin/{BRANCH}")[1] if e["key"] not in main_keys] if have_branch else []

    issues = {i["number"]: i for i in json.loads(sh(
        "gh", "issue", "list", "--label", SUGGESTION, "--state", "open", "--limit", "500",
        "--json", "number,body,author,labels"))}
    for i in issues.values():
        i["labels"] = {lab["name"] for lab in i["labels"]}
    if recheck in issues:
        issues[recheck]["labels"].discard(CHECKED)
    rejected = sorted(n for n, i in issues.items() if REJECT in i["labels"])
    live = {n for n in issues if n not in rejected}
    kept = [e for e in previous if issue_of(e) is None or (issue_of(e) in live and issue_of(e) != recheck)]
    todo = sorted(n for n in live if CHECKED not in issues[n]["labels"])
    print(f"batch: {len(kept)} kept of {len(previous)}, {len(todo)} to look up, {len(rejected)} rejected")
    if dry_run:
        for n in todo:
            print(f"  #{n}: would look up {from_issue_form(issues[n]['body'] or '')[0]!r}")
        for n in rejected:
            print(f"  #{n}: would close as rejected")
        return 0

    for name, (color, desc) in LABELS.items():
        sh("gh", "label", "create", name, "--color", color, "--description", desc, "--force")
    if recheck in issues:
        sh("gh", "issue", "edit", str(recheck), "--remove-label", CHECKED, check=False)

    sh("git", "checkout", "--quiet", "-B", BRANCH, "origin/main")
    if on_main or kept:
        write_bib(header or CANDIDATES_HEADER, on_main + kept, CANDIDATES_PATH)
    replies = {}
    for n in todo:
        text, note, form_by = from_issue_form(issues[n]["body"] or "")
        res = suggest(text, form_by or f"@{issues[n]['author']['login']}", note, str(n), dry_run=False)
        print(f"  #{n}: {res['message']}")
        replies[n] = reply(res)
        time.sleep(3)                                   # arXiv asks for 3 s between calls

    sh(sys.executable, "scripts/vor_queue.py")
    sh(sys.executable, "scripts/validate.py")
    batch = [e for e in (parse_bib(CANDIDATES_PATH.read_text())[1] if CANDIDATES_PATH.exists() else [])
             if e["key"] not in main_keys]
    removed = {issue_of(e): e["key"] for e in previous if e not in kept}

    open_pr = sh("gh", "pr", "list", "--head", BRANCH, "--state", "open", "--json", "number",
                 "--jq", ".[0].number").strip()
    pr_note = ""
    if batch:
        files = ["bib/candidates.bib", "logs/vor_queue.csv"]
        if not have_branch or subprocess.run(["git", "diff", "--quiet", f"origin/{BRANCH}", "--", *files],
                                             cwd=ROOT).returncode:
            sh("git", "add", *files)
            sh("git", *BOT, "commit", "--quiet", "-m", f"intake: batch of {len(batch)} suggested papers")
            sh("git", "push", "--quiet", "--force", "origin", BRANCH)
        title = f"Intake batch: {len(batch)} suggested paper{'s' if len(batch) > 1 else ''}"
        body = pr_body(batch)
        if open_pr:
            sh("gh", "pr", "edit", open_pr, "--title", title, "--body", body)
        else:
            r = subprocess.run(["gh", "pr", "create", "--head", BRANCH, "--title", title, "--body", body],
                               cwd=ROOT, text=True, capture_output=True)
            if r.returncode == 0:
                open_pr = r.stdout.strip().rsplit("/", 1)[-1]
            else:
                print(f"could not open the pull request: {r.stderr.strip()}")
                pr_note = (f"\nThe bot updated branch `{BRANCH}`. A curator opens the intake pull request from "
                           f"[this link]({pr_link(BRANCH, title, body)}).\n")
    else:
        if open_pr:
            sh("gh", "pr", "close", open_pr, "--comment", "No suggested papers are left in this batch.")
        if have_branch:
            sh("git", "push", "--quiet", "origin", "--delete", BRANCH, check=False)

    for n, text in replies.items():
        link = f"\nIntake batch: #{open_pr}\n" if open_pr and n in {issue_of(e) for e in batch} else pr_note
        sh("gh", "issue", "comment", str(n), "--body", text + link)
        sh("gh", "issue", "edit", str(n), "--add-label", CHECKED)
    for n in rejected:
        what = f"`{removed[n]}` was removed from the intake batch" if n in removed else "Nothing was added for it"
        sh("gh", "issue", "close", str(n), "--reason", "not planned",
           "--comment", f"A curator rejected this suggestion. {what}.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sync", help="rebuild the intake batch from main and the open suggestion issues")
    s.add_argument("--recheck", type=int, help="issue number whose text changed, so it is looked up again")
    s.add_argument("--dry-run", action="store_true", help="only print what would happen")
    a = ap.parse_args()
    return sync(a.recheck, a.dry_run)


if __name__ == "__main__":
    sys.exit(main())

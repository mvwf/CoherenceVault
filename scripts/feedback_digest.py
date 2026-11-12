#!/usr/bin/env python3
"""Weekly feedback digest: what people told us and what the usage counts show, ranked by what to fix first.

Reads three things, all public or already in the repository:
  1. the usage collector's aggregate summary (the endpoint in web/usage-config.js, GET ?summary=1&days=N),
  2. the open GitHub issues of this repository (feedback, data problems, paper suggestions, record fixes),
  3. web/improvements.json, the log of changes made because of feedback.
and writes a markdown digest (and, with --json, the same flags as JSON for the /improve skill).

Each flag follows the rules of Qublitz's web/outreach/insights.js: a measured value against a threshold, raised
only once enough people were measured, ranked by impact = n x gap, where gap is how far past the threshold the value
is as a fraction of it (capped at 1). Issues rank above counts, because a person took the time to write them.

    python scripts/feedback_digest.py                    # last 7 days, markdown to stdout
    python scripts/feedback_digest.py --days 30 --out digest.md --json flags.json
    GITHUB_TOKEN=... python scripts/feedback_digest.py   # in CI (otherwise `gh api` is used when it is installed)

Standard library only. Nothing here writes to GitHub; the workflow .github/workflows/feedback-digest.yml posts the
markdown as one issue that it edits in place each week.
"""
import argparse, datetime as dt, json, os, re, shutil, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = os.environ.get("GITHUB_REPOSITORY", "mvwf/MARQUIS_Q_VAULT")
SITE = "https://mvwf.github.io/MARQUIS_Q_VAULT/"

RULES = {
    # A page people mark "not useful": at least 40 % No, given at least 5 votes.
    "UNHELPFUL": 0.4, "UNHELPFUL_MIN_VOTES": 5,
    # A predict-first or quiz question most people get wrong: under 50 % right, given at least 10 answers. With three or
    # four choices, chance is 25 to 33 %, so below 50 % many people hold a definite wrong idea.
    "QUESTION": 0.5, "QUESTION_MIN": 10,
    # A page whose controls are hardly used after it opens: skipped, too noisy without a per-visit link.
}
# Labels that are bookkeeping, not feedback.
SKIP_LABELS = {"watch-digest", "feedback-digest"}
ISSUE_KINDS = [  # (label, kind, base priority, what to do)
    ("data-correction", "data", 3.0, "Check the value against the source named in the issue, fix the record or reply with the page that shows it."),
    ("record-needs-fix", "record", 2.5, "The record bot found errors in a submitted record: help the submitter or fix it."),
    ("bug", "bug", 2.5, "Reproduce with the page link in the issue, fix, and reply with the pull request."),
    ("feedback", "feedback", 2.0, "Reply within a few days. If it is actionable, open a pull request that says 'Feedback #N'."),
    ("paper-suggestion", "suggestion", 1.0, "Queue it in the next intake round unless the bot already checked it."),
]


def http_json(url, headers=None, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": "cvault-feedback-digest", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def endpoint():
    text = (ROOT / "web" / "usage-config.js").read_text(encoding="utf-8")
    m = re.search(r'endpoint:\s*"([^"]*)"', text)
    return m.group(1) if m else ""


def summary(days):
    url = endpoint()
    if not url:
        return None, "Usage counting is switched off (web/usage-config.js has no endpoint)."
    try:
        return http_json(f"{url}?summary=1&days={days}"), None
    except Exception as err:  # the digest still lists issues when the collector is down
        return None, f"The usage collector did not answer ({type(err).__name__})."


def issues():
    """Open issues (not pull requests) with labels, age and comment count."""
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    path = f"repos/{REPO}/issues?state=open&per_page=100"
    try:
        if token:
            rows = http_json(f"https://api.github.com/{path}", {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
        elif shutil.which("gh"):
            rows = json.loads(subprocess.run(["gh", "api", path], capture_output=True, text=True, check=True).stdout)
        else:
            return [], "No GITHUB_TOKEN and no gh command, so issues were not read."
    except Exception as err:
        return [], f"Issues could not be read ({type(err).__name__})."
    out = []
    now = dt.datetime.now(dt.timezone.utc)
    for r in rows:
        if "pull_request" in r:
            continue
        labels = {l["name"] for l in r.get("labels", [])}
        if labels & SKIP_LABELS:
            continue
        made = dt.datetime.fromisoformat(r["created_at"].replace("Z", "+00:00"))
        out.append({"number": r["number"], "title": r["title"], "url": r["html_url"], "labels": sorted(labels),
                    "age_days": (now - made).days, "comments": r.get("comments", 0)})
    return out, None


def gap(value, threshold, above=False):
    g = (value - threshold) / threshold if above else (threshold - value) / threshold
    return max(0.0, min(1.0, g))


def flags_from_summary(S):
    """Flags from the aggregate counts: script errors, pages marked not useful, questions most people get wrong."""
    flags = []
    if not S:
        return flags
    actions = S.get("actions", {})
    for key, n in actions.items():
        page, _, ev = key.partition(" ")
        if ev == "js_error":
            flags.append({"kind": "error", "ref": page, "n": n, "impact": float(n) * 2,
                          "title": f"{page}: {n} script error{'s' if n != 1 else ''}",
                          "evidence": f"{n} visit{'s' if n != 1 else ''} hit an error on {page} (the message is never sent).",
                          "fix": f"Open {SITE}#/{page} with the browser console, reproduce, fix, and add the route to web/tests/smoke.js."})
    pages = {k.split(" ")[0] for k in actions}
    for page in sorted(pages):
        yes, no = actions.get(f"{page} helpful_yes", 0), actions.get(f"{page} helpful_no", 0)
        n = yes + no
        if n >= RULES["UNHELPFUL_MIN_VOTES"] and no / n >= RULES["UNHELPFUL"]:
            share = no / n
            flags.append({"kind": "page", "ref": page, "n": n, "impact": round(n * gap(share, RULES["UNHELPFUL"], above=True), 2),
                          "title": f"{page}: {round(share * 100)} % of {n} votes say not useful",
                          "evidence": f"{no} No and {yes} Yes on 'Was this page useful?'.",
                          "fix": "Read the feedback issues for this page, then watch one new visitor use it. Usually the first screen does not say what the page is for."})
    # Right-answer rate per question, from the one outcome label each answer carries ("<id>:right|wrong|skip").
    per = {}
    for key, table in S.get("labels", {}).items():
        if not key.endswith(" outcome"):
            continue
        page = key.split(" ")[0]
        for label, count in table.items():
            qid, _, result = label.rpartition(":")
            p = per.setdefault((page, qid), {"right": 0, "wrong": 0, "skip": 0})
            if result in p:
                p[result] += count
    for (page, qid), p in sorted(per.items()):
        n = p["right"] + p["wrong"]
        if n >= RULES["QUESTION_MIN"] and p["right"] / n < RULES["QUESTION"]:
            rate = p["right"] / n
            flags.append({"kind": "question", "ref": f"{page}:{qid}", "n": n, "impact": round(n * gap(rate, RULES["QUESTION"]), 2),
                          "title": f"{page} question {qid}: {round(rate * 100)} % of {n} answers right",
                          "evidence": f"{p['right']} right, {p['wrong']} wrong, {p['skip']} skipped.",
                          "fix": "A likely misconception. Check the wording first, then add one sentence to the explanation that names the wrong idea."})
    return sorted(flags, key=lambda f: (-f["impact"], f["title"]))


def flags_from_issues(rows):
    flags = []
    for r in rows:
        kind = next((k for k in ISSUE_KINDS if k[0] in r["labels"]), None)
        if kind and kind[0] == "paper-suggestion" and "intake-checked" in r["labels"]:
            kind = None   # the intake bot has handled it, so it waits for the next round, not for a person
        label, k, base, todo = kind or ("", "other", 1.5, "Read it, label it, and reply.")
        waiting = r["comments"] == 0
        # Older unanswered issues climb: one point per week without a reply, up to four.
        impact = base + (min(4, r["age_days"] / 7) if waiting else 0)
        flags.append({"kind": f"issue:{k}", "ref": f"#{r['number']}", "n": 1, "impact": round(impact, 2),
                      "title": f"#{r['number']} {r['title']}", "url": r["url"],
                      "evidence": f"open {r['age_days']} days, {r['comments']} comments, labels: {', '.join(r['labels']) or 'none'}.",
                      "fix": todo})
    return sorted(flags, key=lambda f: (-f["impact"], f["title"]))


def improvements(since):
    p = ROOT / "web" / "improvements.json"
    try:
        rows = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [r for r in rows if isinstance(r, dict) and str(r.get("date", "")) >= since]


def markdown(days, S, note_s, iss, note_i, flags, imps):
    today = dt.date.today().isoformat()
    since = (dt.date.today() - dt.timedelta(days=days)).isoformat()
    L = [f"# Coherence Vault feedback digest, {since} to {today}", "",
         "What visitors told us and what the anonymous counts show, ranked by what to fix first. Written by "
         "`scripts/feedback_digest.py`; rerun it any time. To act on it with Claude Code, run `/improve cvault`.", ""]
    if S:
        L += [f"**{S.get('views', 0)} page views, {S.get('visits', 0)} visits** in the last {days} days.", ""]
    for note in (note_s, note_i):
        if note:
            L += [f"> {note}", ""]
    L += ["## Act on these first", ""]
    if flags:
        for i, f in enumerate(flags[:12], 1):
            head = f"[{f['title']}]({f['url']})" if f.get("url") else f["title"]
            L += [f"{i}. **{head}** ({f['kind']}, impact {f['impact']})", f"   {f['evidence']} *Next:* {f['fix']}"]
        if len(flags) > 12:
            L += ["", f"...and {len(flags) - 12} smaller items."]
    else:
        L += ["Nothing crosses a threshold. Flags only fire once enough people were measured."]
    if S:
        pages = sorted(S.get("pages", {}).items(), key=lambda kv: -kv[1])[:10]
        acts = S.get("actions", {})
        L += ["", "## Pages", "", "| Page | Views | Useful: yes / no | Script errors |", "|---|---:|---:|---:|"]
        for page, v in pages:
            L.append(f"| {page} | {v} | {acts.get(page + ' helpful_yes', 0)} / {acts.get(page + ' helpful_no', 0)} | {acts.get(page + ' js_error', 0)} |")
    L += ["", "## Changes made because of feedback", ""]
    L += [f"- {r.get('date')}: **{r.get('page', '')}** {r.get('change', '')} Because: {r.get('because', '')}" + (f" ({r['pr']})" if r.get("pr") else "")
          for r in imps] or ["None logged in this period. Log each change in `web/improvements.json` when its pull request merges."]
    L += ["", "## Rules", "",
          f"- Page: at least {round(RULES['UNHELPFUL'] * 100)} % No on 'Was this page useful?', with {RULES['UNHELPFUL_MIN_VOTES']} or more votes.",
          f"- Question: under {round(RULES['QUESTION'] * 100)} % right with {RULES['QUESTION_MIN']} or more answers (predict-first, Timeline and Test yourself).",
          "- Script error: any. Issues: data problems first, then record fixes and bugs, then feedback, each climbing one point per week without a reply.",
          "- Impact = people measured x gap past the threshold (as a fraction of it, at most 1)."]
    return "\n".join(L) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--out", help="write the markdown here instead of stdout")
    ap.add_argument("--json", help="also write the ranked flags as JSON here")
    a = ap.parse_args()
    S, note_s = summary(a.days)
    iss, note_i = issues()
    flags = flags_from_issues(iss) + flags_from_summary(S)
    flags.sort(key=lambda f: (-f["impact"], f["title"]))
    since = (dt.date.today() - dt.timedelta(days=a.days)).isoformat()
    md = markdown(a.days, S, note_s, iss, note_i, flags, improvements(since))
    if a.out:
        Path(a.out).write_text(md, encoding="utf-8")
    else:
        sys.stdout.write(md)
    if a.json:
        Path(a.json).write_text(json.dumps({"site": "cvault", "repo": REPO, "days": a.days, "flags": flags}, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()

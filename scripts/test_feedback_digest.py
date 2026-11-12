#!/usr/bin/env python3
"""Checks the ranking rules of scripts/feedback_digest.py on made-up counts and issues. No network and no GitHub.
    python scripts/test_feedback_digest.py"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import feedback_digest as D  # noqa: E402

fails = 0
def check(name, cond):
    global fails
    print(("ok   " if cond else "FAIL ") + name)
    fails += 0 if cond else 1

S = {"views": 100, "visits": 40,
     "pages": {"analyze": 50, "paper": 40},
     "actions": {"analyze helpful_yes": 2, "analyze helpful_no": 4, "paper helpful_yes": 9, "paper helpful_no": 1,
                 "levels helpful_no": 3, "compare js_error": 2},
     "labels": {"physics predict outcome": {"loss:right": 3, "loss:wrong": 9, "loss:skip": 2, "tls:right": 8, "tls:wrong": 3},
                "quiz answer outcome": {"tphi:right": 2, "tphi:wrong": 5}}}
f = {x["ref"]: x for x in D.flags_from_summary(S)}
check("script errors are flagged on their page", "compare" in f and f["compare"]["kind"] == "error" and f["compare"]["n"] == 2)
check("a page with 4 of 6 votes No is flagged", "analyze" in f and f["analyze"]["n"] == 6)
check("impact of that page is 6 x (0.667 - 0.4) / 0.4 = 4", abs(f["analyze"]["impact"] - 4.0) < 0.01)
check("a mostly useful page is not flagged", "paper" not in f)
check("three votes are too few to flag", "levels" not in f)
check("a question with 3 of 12 right is flagged", "physics:loss" in f and f["physics:loss"]["n"] == 12)
check("its impact is 12 x (0.5 - 0.25) / 0.5 = 6", abs(f["physics:loss"]["impact"] - 6.0) < 0.01)
check("skips do not count as answers", "2 skipped" in f["physics:loss"]["evidence"])
check("a question most people get right is not flagged", "physics:tls" not in f)
check("seven answers are too few to flag", "quiz:tphi" not in f)
check("no summary gives no flags", D.flags_from_summary(None) == [])

I = [{"number": 5, "title": "Wrong T1", "url": "u5", "labels": ["data-correction"], "age_days": 14, "comments": 0},
     {"number": 6, "title": "Idea", "url": "u6", "labels": ["feedback"], "age_days": 0, "comments": 0},
     {"number": 7, "title": "Old idea, answered", "url": "u7", "labels": ["feedback"], "age_days": 60, "comments": 3},
     {"number": 8, "title": "Suggest", "url": "u8", "labels": ["paper-suggestion", "intake-checked"], "age_days": 3, "comments": 1}]
g = D.flags_from_issues(I)
check("an unanswered data problem ranks first", g[0]["ref"] == "#5" and g[0]["impact"] == 5.0)
check("an answered issue does not climb with age", next(x for x in g if x["ref"] == "#7")["impact"] == 2.0)
check("a suggestion the intake bot checked is not a person's task", next(x for x in g if x["ref"] == "#8")["kind"] == "issue:other")

md = D.markdown(7, S, None, I, None, sorted(D.flags_from_summary(S) + g, key=lambda x: -x["impact"]), [])
check("the digest lists the top flag with its link", "[#5 Wrong T1](u5)" in md)
check("the digest has the page table", "| analyze | 50 | 2 / 4 | 0 |" in md)

print(f"{fails} FAILED" if fails else "all feedback digest checks pass")
sys.exit(1 if fails else 0)

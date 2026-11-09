#!/usr/bin/env python3
"""Checks the suggestion limits of scripts/intake_batch.py. No network and no GitHub.   python scripts/test_intake_limits.py"""
from __future__ import annotations

import sys

from intake_batch import (CHECKED, MAX_LOOKUPS_PER_RUN, MAX_PER_PERSON_PER_DAY, apply_limits, held_reply, person_of)

fails = 0


def check(name: str, ok: bool, got: object = "") -> None:
    global fails
    print(f"{'ok  ' if ok else 'FAIL'} {name}{'' if ok else f': got {got}'}")
    fails += 0 if ok else 1


def issue(login: str, by: str = "", checked: bool = False) -> dict:
    body = "### DOI, arXiv ID or link\n\n2301.07848\n" + (f"\n### Suggested by\n\n{by}\n" if by else "")
    return {"body": body, "author": {"login": login}, "labels": [{"name": CHECKED}] if checked else []}


check("a GitHub suggestion counts against its account, in lower case", person_of(issue("JussSalcedo")) == "jusssalcedo", person_of(issue("JussSalcedo")))
check("a Google Form suggestion counts against the person named in it", person_of(issue("form-bot", by="A. Person")) == "a. person", person_of(issue("form-bot", by="A. Person")))

issues = {n: issue("alice") for n in range(1, MAX_PER_PERSON_PER_DAY + 4)}
now, held, later = apply_limits(sorted(issues), issues, [])
check("one person is looked up up to the allowance, oldest first", now == list(range(1, MAX_PER_PERSON_PER_DAY + 1)), now)
check("the rest of that person's suggestions are held", held == list(range(MAX_PER_PERSON_PER_DAY + 1, MAX_PER_PERSON_PER_DAY + 4)), held)
check("nothing is left for later", later == [], later)

recent = [issue("alice", checked=True) for _ in range(MAX_PER_PERSON_PER_DAY)]
now, held, later = apply_limits([1, 2], {1: issue("alice"), 2: issue("bob")}, recent)
check("suggestions already looked up today use the allowance", held == [1], held)
check("someone else is not affected", now == [2], now)

recent = [issue("alice", checked=True) for _ in range(MAX_PER_PERSON_PER_DAY - 1)]
now, held, later = apply_limits([1, 2], {1: issue("alice"), 2: issue("alice")}, recent)
check("the last unit of the allowance is used once", now == [1] and held == [2], (now, held))

recent = [issue("alice") for _ in range(50)]
now, held, later = apply_limits([1], {1: issue("alice")}, recent)
check("issues the bot has not looked up do not use the allowance", now == [1], now)

recent = [{**issue("alice", checked=True), "number": n} for n in range(1, MAX_PER_PERSON_PER_DAY + 1)]
now, held, later = apply_limits([1], {1: issue("alice")}, recent)
check("editing a suggestion to fix a typo is not held at the allowance", now == [1] and held == [], (now, held))

many = {n: issue(f"user{n}") for n in range(1, MAX_LOOKUPS_PER_RUN + 11)}
now, held, later = apply_limits(sorted(many), many, [])
check("a run looks up no more than its limit", len(now) == MAX_LOOKUPS_PER_RUN, len(now))
check("the rest wait for a later run, without a reply", len(later) == 10 and held == [], (len(later), held))

flood = {n: issue("spammer") for n in range(1, 100001)}
now, held, later = apply_limits(sorted(flood), flood, [])
check("100,000 links from one account cost at most its allowance", len(now) == MAX_PER_PERSON_PER_DAY and len(later) == 0, (len(now), len(later)))
check("the reply tells the person nothing is lost", "Nothing is lost" in held_reply())

sys.exit(1 if fails else 0)

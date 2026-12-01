#!/usr/bin/env python3
"""Checks the relevance rules of scripts/watch_arxiv.py. No network and no GitHub.
    python scripts/test_watch_arxiv.py            # checks, then the precision and recall table
    python scripts/test_watch_arxiv.py --list     # also lists the digest papers the rules call likely

The labelled set is scripts/fixtures/watch_arxiv_digest_labels.json (papers from six weekly digests, labelled by
hand from title and abstract) and scripts/fixtures/watch_arxiv_known_positives.json (papers already in Coherence
Vault, all in scope). "Before" is the old rule, a keyword score of at least 1 (import_zotero.score)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import watch_arxiv as W  # noqa: E402
from import_zotero import score as old_score  # noqa: E402

fails = 0


def check(name: str, ok: bool, got: object = "") -> None:
    global fails
    print(f"{'ok  ' if ok else 'FAIL'} {name}{'' if ok else f': got {got}'}")
    fails += 0 if ok else 1


# ---------------------------------------------------------------- rules on made-up abstracts

EXP_T1 = ("Two-level-system loss in tantalum transmon qubits",
          "We fabricate transmon qubits from alpha-Ta films on sapphire and measure median T1 of 300 us. "
          "Resonators on the same chips reach internal quality factors above 10^6.")
THEORY = ("Theory of dephasing in a protected transmon",
          "We develop a theoretical model of dephasing in a superconducting circuit and derive analytical "
          "expressions for the coherence time. Numerical simulations confirm the model.")
QKD = ("Finite-key analysis of quantum key distribution",
       "We analyse quantum key distribution over free-space links with decoherence from turbulence.")
DOT = ("Spin qubit coherence in Si/SiGe quantum dots read out by a superconducting resonator",
       "We report a spin qubit in a Si/SiGe quantum dot coupled to a superconducting resonator and observe "
       "dephasing times of 2 us.")
NOT_SC = ("Coherence of trapped-ion qubits", "We measure T2 of 1 s in trapped ions.")
PROCESSOR = ("Variational quantum simulation of a lattice gauge theory on a superconducting processor",
             "We run a variational algorithm on a superconducting quantum processor to simulate a lattice gauge "
             "theory with 40 qubits.")
FILM = ("Seed-layer growth of alpha-tantalum for low-loss superconducting circuits",
        "We deposit Ta films by sputtering on sapphire and quantify microwave loss with coplanar waveguide "
        "resonators measured in the quantum regime.")

a = W.assess(*EXP_T1)
check("a measured T1 on a transmon is likely in scope", a["likely"], a)
check("its reasons name coherence, loss and the numbers",
      any(r.startswith("coherence") for r in a["reasons"]) and any(r.startswith("loss") for r in a["reasons"])
      and "numbers in the abstract" in a["reasons"], a["reasons"])
check("a materials study measured with resonators is likely in scope", W.assess(*FILM)["likely"], W.assess(*FILM))
a = W.assess(*THEORY)
check("pure theory is not likely", not a["likely"] and "theory or simulation" in a["why_not"], a)
a = W.assess(*QKD)
check("QKD is not likely and has no device", not a["likely"] and "no superconducting-circuit device" in a["why_not"], a)
a = W.assess(*DOT)
check("a quantum-dot spin qubit is not likely even next to a resonator",
      not a["likely"] and any(w.startswith("other platform") for w in a["why_not"]), a)
check("a trapped-ion T2 is not likely", not W.assess(*NOT_SC)["likely"], W.assess(*NOT_SC))
a = W.assess(*PROCESSOR)
check("an algorithm run on a processor is not likely", not a["likely"], a)
check("every paper that is not likely gets a reason", all(W.assess(*p)["why_not"] for p in (THEORY, QKD, DOT, PROCESSOR)))

# ---------------------------------------------------------------- the digest keeps everything

papers = [{"id": f"2612.0000{i}", "title": t, "summary": s, "authors": ["A. Person"], "doi": ""}
          for i, (t, s) in enumerate((EXP_T1, THEORY, QKD, PROCESSOR, FILM))]
text, n = W.digest(papers, 7, qv=[])
head, _, folded = text.partition("<details>")
check("the digest has a likely list and a folded list", "### Likely in scope (2)" in head and "</details>" in folded, text)
check("the likely list gives a reason for each paper", head.count("Why: ") == 2, head)
check("superconducting-circuit papers that are not likely are folded with a reason",
      folded.count("Not: ") == 2 and "Theory of dephasing" in folded and "Variational" in folded, folded)
check("a paper with no superconducting circuit is left out", "quantum key distribution" not in text, text)
check("the count covers both lists", n == 4, n)
text, _ = W.digest(papers[1:2], 7, qv=[])
check("a week with nothing likely says so", "No paper passed the rules" in text, text)

# ---------------------------------------------------------------- precision and recall on the labelled set

labels = json.loads((HERE / "fixtures/watch_arxiv_digest_labels.json").read_text())["papers"]
known = json.loads((HERE / "fixtures/watch_arxiv_known_positives.json").read_text())["papers"]
rules = {"before": lambda p: old_score({"title": p["title"], "abstract": p["abstract"]}) >= 1,
         "after": lambda p: W.assess(p["title"], p["abstract"])["likely"]}
stats = {}
for name, rule in rules.items():
    flagged = [p for p in labels if rule(p)]
    tp = sum(p["relevant"] for p in flagged)
    rel = sum(p["relevant"] for p in labels)
    stats[name] = {"flagged": len(flagged), "tp": tp, "precision": tp / len(flagged) if flagged else 0.0,
                   "recall": tp / rel, "known": sum(rule(p) for p in known)}
rel, nk = sum(p["relevant"] for p in labels), len(known)
print(f"\n| Rule | Flagged of {len(labels)} | Precision | Recall ({rel} relevant) | Recall on {nk} known in-scope |")
print("| --- | --- | --- | --- | --- |")
for name, s in stats.items():
    print(f"| {name} | {s['flagged']} | {s['tp']}/{s['flagged']} = {s['precision']:.0%} | {s['tp']}/{rel} = "
          f"{s['recall']:.0%} | {s['known']}/{nk} = {s['known'] / nk:.0%} |")
print()
b, a = stats["before"], stats["after"]
check("recall on known in-scope papers does not drop", a["known"] >= b["known"], (b["known"], a["known"]))
check("recall on the labelled digests does not drop", a["recall"] >= b["recall"], (b["recall"], a["recall"]))
check("precision on the labelled digests improves", a["precision"] > b["precision"], (b["precision"], a["precision"]))
check("precision stays at 60% or more", a["precision"] >= 0.6, a["precision"])

if "--list" in sys.argv:
    print("\nDigest papers the rules call likely:")
    for p in labels:
        r = W.assess(p["title"], p["abstract"])
        if r["likely"]:
            print(f"- arXiv:{p['arxiv']} {p['title']} (label {'relevant' if p['relevant'] else 'not relevant'}). "
                  f"{'; '.join(r['reasons'])}")

print(f"\n{'all checks passed' if not fails else f'{fails} check(s) failed'}")
sys.exit(1 if fails else 0)

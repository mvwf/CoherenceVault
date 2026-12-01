#!/usr/bin/env python3
"""List recent arXiv papers that may hold superconducting-circuit coherence data, for a person to triage.

Usage:
  python scripts/watch_arxiv.py --days 7                      # Markdown digest on stdout
  python scripts/watch_arxiv.py --days 7 --out digest.md      # the weekly workflow posts this as an issue

Harvests every new quant-ph and cond-mat.supr-con submission through arXiv's OAI-PMH interface, scores
title and abstract with assess() below, and drops papers already in bib/cvault.bib or bib/candidates.bib. Nothing is
added to the bibliography. Each listed paper links to the suggestion form with its arXiv ID filled in,
so accepting it is one click and a submit, which then runs scripts/suggest.py through the workflow.
"""
from __future__ import annotations

import argparse
import datetime as dt
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from import_zotero import PLATFORM, load_qv, match, norm_title
from sync_bib import SSL_CTX, UA

REPO = "mvwf/CoherenceVault"
FORM = f"https://github.com/{REPO}/issues/new?template=suggest-paper.yml&labels=paper-suggestion"
OAI = "https://oaipmh.arxiv.org/oai"
NS = {"o": "http://www.openarchives.org/OAI/2.0/", "ax": "http://arxiv.org/OAI/arXiv/"}
# OAI-PMH sets are whole archives. Keep records listed in one of these categories.
SETS = {"physics:quant-ph": {"quant-ph"}, "physics:cond-mat": {"cond-mat.supr-con"}}


# ---------------------------------------------------------------- relevance rules
# A paper is "likely in scope" when it names a superconducting-circuit device AND gives evidence of measured
# coherence, loss or materials work, and is not mainly theory or another qubit platform. The rules were tuned on
# the hand-labelled digests in scripts/fixtures (see scripts/test_watch_arxiv.py for the measured precision).

def _rx(*parts: str) -> re.Pattern:
    return re.compile("|".join(parts), re.I)


# Devices whose coherence Coherence Vault records. A bare "Josephson junction" is left out on purpose, because
# most papers using it are about junction physics in unconventional superconductors.
DEVICE = _rx(r"transmons?\b", r"fluxonium", r"\bxmons?\b", r"gatemons?", r"unimon", r"cooper[- ]pair box",
             r"(charge|phase|flux|kerr[- ]cat|cat|dual[- ]rail|bosonic|superconducting) qubits?",
             r"superconducting (quantum )?(circuit|resonator|cavit|processor|device|qubit|microwave|coplanar|"
             r"film|chip|computing|computer|platform|electronics)",
             r"coplanar[- ]waveguide", r"\bCPW\b", r"(lumped[- ]element|microwave|planar|niobium|aluminum|"
             r"tantalum|3D|three-dimensional|coaxial|stripline|quarter-wave) (resonator|cavit)",
             r"kinetic[- ]inductance", r"circuit (QED|quantum electrodynamics)", r"\bcQED\b", r"\bSRF\b",
             r"(josephson|tunnel) junctions? (for|in|of) (superconducting )?(qubit|quantum)",
             r"(al|aluminum)/al ?o_?x", r"Al/AlO")
# Evidence groups. Each group adds its weight once, and twice when the title names it.
COHERENCE = _rx(r"\bT_?\{?[12]\}?\b\*?", r"T\$?_\{?[12]", r"T_?\{?\\?phi", r"coherence times?",
                r"relaxation (time|rate)s?", r"energy[- ]relaxation", r"decoherence", r"dephasing",
                r"lifetimes?", r"(spin|hahn|charge) echo", r"ramsey", r"decay (time|rate)",
                r"(qubit|cavity|resonator|photon|oscillator|memory|circuit) coherence", r"coherence (of|in|limit)",
                r"(long|longer)[- ]lived", r"high[- ]coherence")
LOSS = _rx(r"quality factors?", r"\bQ_?\{?(i|0|int|c)\}?\b", r"\bhigh[- ]Q\b", r"internal Q", r"loss tangent",
           r"(microwave|dielectric|surface|interface|TLS|two-level[- ]system|radiation|conductor|resonator|"
           r"material|substrate|seam|vortex|quasiparticle) loss(es)?", r"low[- ]loss", r"loss rates?",
           r"loss mechanisms?", r"photon (lifetime|loss rate)")
DEFECT = _rx(r"rabi oscillations?", r"coherent (quantum )?(dynamics|oscillations)", r"quantum jumps?",
             r"two[- ]level[- ](system|defect|fluctuator)", r"\bTLSs?\b", r"quasiparticles?",
             r"parity switching", r"(charge|flux|1/f) noise", r"cosmic ray|ionizing radiation", r"surface oxide")
MATERIAL = _rx(r"tantalum|\bTa\b|\balpha-Ta\b|α-Ta", r"niobium|\bNb\b", r"\bTiN\b|titanium nitride|NbTiN|\bNbN\b",
               r"granular alumin", r"sapphire", r"(silicon|high-resistivity) substrate", r"sputter",
               r"(e-beam|electron[- ]beam|shadow|double[- ]angle) evaporat", r"anneal", r"etch(ing)?\b",
               r"epitax", r"deposition", r"surface treatment", r"fabrication (process|recipe)", r"thin films?")
EVIDENCE = {"coherence": (COHERENCE, 3), "loss": (LOSS, 3), "defects": (DEFECT, 2), "materials": (MATERIAL, 1)}
NUMBERS = _rx(r"\d+(\.\d+)?\s*(\\?\$?\\?(mu|μ)\$?\s?s|us\b|ms\b|microsecond|millisecond)",
              r"10\^?\{?[5-9]", r"\d\s*(×|\\times)\s*10\^?\{?\s*[5-9]")
EXPERIMENT = _rx(r"\bwe (experimentally |also |then |further )?(demonstrat|measur|observ|report|fabricat|deposit|"
                 r"realiz|characteri[sz]|grow|achiev|implement|test|sweep|compar|perform|obtain|quantif|extract|"
                 r"use|employ|apply|engineer|build|construct|operat|prepar|record|monitor|detect|resolve|probe)",
                 r"\bexperimental(ly)?\b", r"\b(this|our|the present) experiment", r"\bmeasured\b", r"\bmeasurements? (of|on|show|reveal|yield)",
                 r"\bdemonstrat(e|es|ed|ion)\b", r"\bfabricated\b", r"\bdevices? (show|exhibit|reach)",
                 r"\busing (a|an|our)? ?[\w-]+ (resonators?|qubits?|cavit)")
THEORY = _rx(r"\btheor(y|etical|etically)\b", r"\bwe (propose|derive|map|predict|calculate|compute)\b", r"\bproposals?\b",
             r"\bnumerical(ly)?\b", r"\bsimulat(ed|ions?)\b", r"\banalytic(al|ally)?\b",
             r"\bwe (develop|introduce|present) an? (\w+ )?(model|theory|framework|formalism|method|scheme)",
             r"\bwe (study|investigate|analy[sz]e|consider|examine) (how|whether|an? |the (theory|dynamics|role))")
OTHER_PLATFORM = _rx(r"quantum dots?", r"spin qubits?", r"\b(Si|Ge|SiGe)/", r"\b(silicon|germanium) (spin|hole)",
                     r"Andreev spin", r"trapped[- ]ions?", r"neutral atoms?", r"Rydberg", r"ultracold", r"optical lattice",
                     r"\bphotonic (chip|circuit|qubit|integrated)", r"quantum key distribution", r"\bQKD\b",
                     r"NV cent(er|re)s?", r"rare[- ]earth|Er\^?\{?3\+|Er\$\^", r"magnons?", r"exciton",
                     r"Bose(-Einstein)? (gas|condensate)", r"neutrinos?")
APPLICATION = _rx(r"quantum simulation", r"\balgorithms?\b", r"variational", r"lattice gauge", r"error correction",
                  r"logical qubits?", r"surface code", r"color code", r"compil(er|ation|ing)", r"transpil",
                  r"benchmark", r"machine learning", r"quantum advantage", r"many-body", r"Chern insulator",
                  r"quantum battery", r"teleportation")
CONDENSED = _rx(r"cuprate", r"FeSe|Fe\(Te", r"pairing symmetry", r"Andreev bound", r"Majorana", r"topological superconduct",
                r"vortex lattice|vortices", r"SQUID[- ]on[- ]tip|scanning (SQUID|Josephson|tunnel)", r"diode effect")

LIKELY_MIN = 4


def assess(title: str, abstract: str) -> dict:
    """Relevance of one paper from its title and abstract.

    Returns {likely, score, device, reasons, why_not}. likely needs a device term, evidence of coherence, loss,
    defects or materials, more signs of an experiment than of theory, no other qubit platform unless it reports
    measured coherence, and a score of at least LIKELY_MIN. reasons and why_not are short phrases for the digest.
    """
    blob = f"{title} {abstract}"
    found = lambda rx: sorted({m.group(0).lower() for m in rx.finditer(blob)})
    device = found(DEVICE)
    hits = {g: found(rx) for g, (rx, _) in EVIDENCE.items()}
    n_exp, n_theory = len(EXPERIMENT.findall(blob)), len(THEORY.findall(blob))
    exp, theory = n_exp > n_theory, n_theory > 0 and n_theory >= n_exp
    measured = bool(hits["coherence"] or hits["loss"])
    numbers = bool(NUMBERS.search(abstract))
    score, reasons, why_not = 0, [], []
    for g, (rx, w) in EVIDENCE.items():
        if hits[g]:
            score += w + (2 if g != "materials" and rx.search(title) else 0)
            reasons.append(f"{g} ({', '.join(hits[g][:3])})")
    score += (len(hits["materials"]) >= 2) + 2 * numbers + exp
    if numbers:
        reasons.append("numbers in the abstract")
    if not device:
        why_not.append("no superconducting-circuit device")
    if not any(hits.values()):
        why_not.append("no coherence, loss or materials evidence")
    if not (exp or numbers):
        why_not.append("no sign of an experiment")
    if theory:
        score -= 3
        why_not.append("theory or simulation")
    if OTHER_PLATFORM.search(blob) and (OTHER_PLATFORM.search(title) or not (measured and exp)):
        score -= 4
        why_not.append(f"other platform ({found(OTHER_PLATFORM)[0]})")
    if (APPLICATION.search(title) or len(APPLICATION.findall(abstract)) >= 2) and not (measured and score >= 7):
        score -= 2
        why_not.append(f"uses a processor ({found(APPLICATION)[0]})")
    if CONDENSED.search(blob) and not measured:
        score -= 2
        why_not.append("junction or vortex physics")
    blocking = ("no ", "theory", "other platform")
    likely = score >= LIKELY_MIN and not any(w.startswith(blocking) for w in why_not)
    if not likely and not why_not:
        why_not.append(f"weak evidence (score {score})")
    return {"likely": likely, "score": score, "device": device[:3], "reasons": reasons, "why_not": why_not}


def oai_get(url: str, tries: int = 5) -> str:
    """One OAI-PMH request. The server can take over a minute to start a harvest and answers 503 with
    Retry-After when it wants clients to slow down, so both are retried instead of failing the run."""
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180, context=SSL_CTX) as r:
                return r.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            if err.code not in (429, 503) or attempt == tries - 1:
                raise
            wait = int(err.headers.get("Retry-After") or 30)
        except TimeoutError:
            if attempt == tries - 1:
                raise
            wait = 30
        print(f"OAI-PMH busy, retrying in {wait} s", file=sys.stderr)
        time.sleep(min(wait, 300))
    raise RuntimeError("unreachable")


def _record(r: ET.Element) -> dict | None:
    m = r.find(".//ax:arXiv", NS)
    if m is None:
        return None
    authors = []
    for a in m.findall("ax:authors/ax:author", NS):
        authors.append(" ".join(filter(None, (a.findtext("ax:forenames", default="", namespaces=NS),
                                              a.findtext("ax:keyname", default="", namespaces=NS)))))
    return {"id": m.findtext("ax:id", default="", namespaces=NS),
            "title": " ".join(m.findtext("ax:title", default="", namespaces=NS).split()),
            "summary": " ".join(m.findtext("ax:abstract", default="", namespaces=NS).split()),
            "authors": authors, "doi": m.findtext("ax:doi", default="", namespaces=NS),
            "categories": m.findtext("ax:categories", default="", namespaces=NS).split(),
            "published": m.findtext("ax:created", default="", namespaces=NS)}


def fetch(days: int) -> list[dict]:
    """Every new submission in the watched categories over the last `days` days, through OAI-PMH.

    The arXiv search API was tried first and missed most recent papers, because its index is partial
    and lags by days. OAI-PMH returns every record changed since a date. Records of older papers that
    were only revised are dropped by requiring an ID from the window's months (YYMM.NNNNN).
    """
    since = dt.date.today() - dt.timedelta(days=days)
    months = {f"{d:%y%m}" for d in (since + dt.timedelta(n) for n in range(days + 1))}
    seen, out = set(), []
    for oai_set, cats in SETS.items():
        params = {"verb": "ListRecords", "metadataPrefix": "arXiv", "set": oai_set, "from": since.isoformat()}
        while True:
            root = ET.fromstring(oai_get(f"{OAI}?{urllib.parse.urlencode(params)}"))
            for r in root.findall(".//o:record", NS):
                rec = _record(r)
                if (rec and rec["id"] not in seen and rec["id"][:4] in months
                        and cats & set(rec["categories"])):
                    seen.add(rec["id"])
                    out.append(rec)
            tok = root.find(".//o:resumptionToken", NS)
            if tok is None or not (tok.text or "").strip():
                break
            params = {"verb": "ListRecords", "resumptionToken": tok.text.strip()}
            time.sleep(3)                                 # arXiv asks for at least 3 s between calls
        time.sleep(3)
    return out


def digest(papers: list[dict], days: int, qv: list[dict] | None = None) -> tuple[str, int]:
    """Markdown digest in two parts. "Likely in scope" lists the papers that pass assess(), each with the evidence
    found. Every other paper about a superconducting circuit goes in a folded "Probably not" list with the reason,
    so nothing is dropped silently. Papers already in bib/cvault.bib or bib/candidates.bib are left out."""
    qv = load_qv() if qv is None else qv
    likely, rest = [], []
    for ax in papers:
        aid = ax["id"]
        cand = {"zkey": None, "doi": (ax.get("doi") or "").lower(), "arxiv": aid,
                "ntitle": norm_title(ax["title"]), "f": {"author": " and ".join(ax["authors"]), "title": ax["title"]}}
        exact, possible = match([cand], qv)
        if exact:
            continue
        a = assess(ax["title"], ax.get("summary", ""))
        if a["likely"]:
            likely.append((a, aid, ax, possible))
        elif a["device"] or PLATFORM.search(ax["title"] + " " + ax.get("summary", "")):
            rest.append((a, aid, ax, possible))
    order = lambda r: (-r[0]["score"], r[1])
    likely.sort(key=order)
    rest.sort(key=order)
    today = dt.date.today().isoformat()
    suggest = lambda aid: FORM + "&" + urllib.parse.urlencode({"title": f"Suggest arXiv:{aid}",
                                                                "identifier": f"arXiv:{aid}"})
    match_note = lambda possible: f" Possible match with `{possible}`." if possible else ""
    lines = [f"New arXiv submissions in quant-ph and cond-mat.supr-con for the {days} days up to {today}: "
             f"{len(papers)} in total, {len(likely) + len(rest)} about superconducting circuits and not in Coherence "
             f"Vault yet. {len(likely)} look in scope from the title and abstract.", "",
             "Click **suggest** to open the suggestion form with the arXiv ID filled in. Submitting it adds the "
             "paper to the intake queue through a pull request. The reasons are the evidence the rules found in "
             "the abstract (`scripts/watch_arxiv.py`, `assess`).", "",
             f"### Likely in scope ({len(likely)})", ""]
    for a, aid, ax, possible in likely:
        authors = ", ".join(ax["authors"][:3]) + (" et al." if len(ax["authors"]) > 3 else "")
        lines.append(f"- [{ax['title']}](https://arxiv.org/abs/{aid}) ({authors}). "
                     f"Why: {'; '.join(a['reasons'])}. [suggest]({suggest(aid)}){match_note(possible)}")
    if not likely:
        lines.append("No paper passed the rules this time. The list below still holds every superconducting-circuit "
                     "paper.")
    if rest:
        lines += ["", f"<details><summary>Probably not in scope ({len(rest)}), with the reason for each. Check for "
                      "data in supplements</summary>", ""]
        lines += [f"- [{ax['title']}](https://arxiv.org/abs/{aid}). Not: {'; '.join(a['why_not'])}. "
                  f"[suggest]({suggest(aid)}){match_note(possible)}" for a, aid, ax, possible in rest]
        lines += ["", "</details>"]
    return "\n".join(lines) + "\n", len(likely) + len(rest)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--out", help="write the Markdown digest here instead of stdout")
    a = ap.parse_args()
    text, n = digest(fetch(a.days), a.days)
    if a.out:
        with open(a.out, "w") as fh:
            fh.write(text)
        print(f"{n} papers -> {a.out}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())

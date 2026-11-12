#!/usr/bin/env python3
"""Run an intake round end to end with code, so people and agents spend their effort only on reading papers.

A round is a named batch of new papers, for example `r5`. Its working files live in `.intake/<round>/` (never
committed): the ranking, the wave of chosen identifiers, the batch task files, and the prepared paper folders.

    python scripts/intake_round.py rank r5            # papers Coherence Vault cites most that it lacks, scored for fit
    python scripts/intake_round.py pick r5 --min-score 2   # write the wave from the ranking (edit it by hand after)
    python scripts/intake_round.py queue r5           # add the wave to bib/candidates.bib (OpenAlex first, fast)
    python scripts/intake_round.py prep r5            # batch files + paper folders, code only (intake_prep.py)
    python scripts/intake_round.py brief r5 1         # the prompt for the reader of batch 1
    python scripts/intake_round.py status r5          # done, skipped, waiting, per batch
    python scripts/intake_round.py skip r5 KEY "reason"   # log a paper the round cannot read (no open copy)
    python scripts/intake_round.py rename OLD NEW     # fix a provisional key everywhere before the move
    python scripts/intake_round.py move r5            # move finished entries into bib/cvault.bib, log them
    python scripts/intake_round.py finish             # repair, validate, citations, build, export, unit tests

Readers follow docs/INTAKE_QUICK.md. They write data/sources/<key>.yaml and one log row each, and never touch bib/,
schema/ or git. Everything else here is code. See docs/INTAKE_ROUNDS.md.
"""
from __future__ import annotations

import argparse
import collections
import csv
import datetime as dt
import io
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import openalex  # noqa: E402

PY = sys.executable
TODAY = dt.date.today().isoformat()
BATCH = 9


def rdir(name: str) -> Path:
    d = ROOT / ".intake" / name
    d.mkdir(parents=True, exist_ok=True)
    return d


def bib(fn: str) -> dict:
    """{key: {"doi", "eprint", "block"}} for a .bib file."""
    out = {}
    p = ROOT / fn
    if not p.exists():
        return out
    for b in re.split(r"\n(?=@)", p.read_text(encoding="utf-8")):
        m = re.match(r"@\w+\{([^,]+),", b)
        if m:
            f = lambda k: (re.search(rf"^\s*{k}\s*=\s*\{{(.*?)\}},?\s*$", b, re.M | re.I) or [None, ""])[1].strip()
            out[m.group(1)] = {"doi": f("doi").lower(), "eprint": re.sub(r"v\d+$", "", f("eprint")), "block": b.rstrip()}
    return out


def log_rows() -> list[dict]:
    return list(csv.DictReader(open(ROOT / "logs" / "intake_pass.csv", encoding="utf-8")))


def worker(name: str, n) -> str:
    return f"intake {name} batch {n}"


# ---------------------------------------------------------------- choosing papers
GOOD = r"measur|coheren|relaxation time|lifetime|quality factor|internal q|loss tangent|dielectric loss|two-level|\btls\b|" \
       r"quasiparticle|dephasing|\bt1\b|\bt2\b|resonator|transmon|fluxonium|flux qubit|cavit|fabricat|junction|qubit"
BAD = r"theor|quantization|paradigm|architecture|\bcodes?\b|pulses|outlook|state of play|engineer's guide|we propose|proposal|scheme|model\b|simulat|review|perspective|tutorial|algorithm|software|python|" \
      r"trapped.ion|ion trap|nv cent|diamond|spin qubit|quantum dot|photonic|optical|neutral atom|amplifier|paramp|" \
      r"textbook|lecture|introduction to|roadmap|benchmark(ing)? of gates"


def fit_score(title: str, abstract: str) -> int:
    t = f"{title} {abstract}".lower()
    good = len(set(re.findall(GOOD, t)))
    bad = len(set(re.findall(BAD, t)))
    return good - 2 * bad + (2 if re.search(r"\bwe (measure|report|demonstrate|fabricat|observe)", t) else 0)


DECLINED = ROOT / "logs" / "intake_declined.csv"   # works a coordinator decided are out of scope, so no round shows them again


def declined() -> set:
    if not DECLINED.exists():
        return set()
    return {r["doi"].lower() for r in csv.DictReader(open(DECLINED, encoding="utf-8"))}


def norm(t: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (t or "").lower())[:60]


def cmd_rank(a):
    """Rank works cited by Coherence Vault papers that are not in Coherence Vault (from the OpenAlex cache of scripts/citations.py)."""
    cache = ROOT / "data" / "citations" / "cache" / "openalex.json"
    if not cache.exists():
        sys.exit("no OpenAlex cache: run scripts/citations.py --no-s2 first")
    oa = json.loads(cache.read_text())
    known = {**bib("bib/cvault.bib"), **bib("bib/candidates.bib")}
    mine = set()
    for b in known.values():
        for d in (b["doi"], f"10.48550/arxiv.{b['eprint'].lower()}" if b["eprint"] else ""):
            if d and oa.get(d):
                mine.add(oa[d]["id"])
    cnt = collections.Counter()
    for k, b in bib("bib/cvault.bib").items():
        refs = set()
        for d in (b["doi"], f"10.48550/arxiv.{b['eprint'].lower()}" if b["eprint"] else ""):
            if d and oa.get(d):
                refs |= set(oa[d]["refs"])
        cnt.update(r for r in refs if r not in mine)
    top = [w for w, c in cnt.most_common(a.top) if c >= a.min_cites]
    works = openalex.works_by_ids(top, "id,doi,title,publication_year,authorships,type,abstract_inverted_index")
    dois = {b["doi"] for b in known.values() if b["doi"]} | declined()
    titles = {norm(t) for t in re.findall(r"^\s*title\s*=\s*\{(.*?)\},?\s*$",
                                          (ROOT / "bib/cvault.bib").read_text() + (ROOT / "bib/candidates.bib").read_text(), re.M)}
    rows = []
    for w in works:
        doi = (w.get("doi") or "").replace("https://doi.org/", "").lower()
        if not doi or doi in dois or norm(re.sub(r"[{}]", "", w.get("title") or "")) in titles \
                or w.get("type") not in ("article", "preprint", "letter"):
            continue
        au = w.get("authorships") or []
        last = au[-1]["author"]["display_name"] if au else ""
        rows.append({"cited_by_cvault": cnt[w["id"].rsplit("/", 1)[-1]], "fit": fit_score(w.get("title") or "", openalex.abstract(w)),
                     "year": w.get("publication_year"), "doi": doi, "last_author": last, "title": (w.get("title") or "")[:140]})
    rows.sort(key=lambda r: (-r["cited_by_cvault"], -r["fit"]))
    out = rdir(a.round) / "rank.tsv"
    with out.open("w", newline="") as f:
        wr = csv.DictWriter(f, fieldnames=list(rows[0]), delimiter="\t")
        wr.writeheader()
        wr.writerows(rows)
    print(f"{len(rows)} works not in Coherence Vault, cited at least {a.min_cites} times -> {out.relative_to(ROOT)}")
    print("fit >= 2 (likely experimental coherence or loss):", sum(r["fit"] >= 2 for r in rows))


def cmd_pick(a):
    """Write wave.txt (identifier, last author) from the ranking, best first. Edit it by hand before queueing."""
    rows = list(csv.DictReader(open(rdir(a.round) / "rank.tsv"), delimiter="\t"))
    pick = [r for r in rows if int(r["fit"]) >= a.min_score][:a.n]
    (rdir(a.round) / "picked.tsv").write_text("".join(f"{r['doi']}\t{r['title']}\n" for r in pick))
    (rdir(a.round) / "wave.txt").write_text("".join(f"{r['doi']} {r['last_author']}  # {r['title'][:80]}\n" for r in pick))
    print(f"{len(pick)} picked -> .intake/{a.round}/wave.txt. Delete the lines that are theory, reviews or other platforms.")


def wave(name: str) -> list[tuple[str, str]]:
    p = rdir(name) / "wave.txt"
    out = []
    for line in p.read_text().splitlines() if p.exists() else []:
        line = line.split("#")[0].strip()
        if line:
            ident, _, lab = line.partition(" ")
            out.append((ident, lab.strip()))
    return out


def cmd_queue(a):
    """Queue the wave. Lines deleted from the picked wave go to logs/intake_declined.csv, so they are never offered again."""
    import suggest
    kept = {i.lower() for i, _ in wave(a.round)}
    picked = rdir(a.round) / "picked.tsv"
    gone = [l.split("\t") for l in picked.read_text().splitlines()] if picked.exists() else []
    gone = [(d, t) for d, t in gone if d.lower() not in kept and d.lower() not in declined()]
    if gone:
        new = not DECLINED.exists()
        with open(DECLINED, "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            if new:
                w.writerow(["doi", "title", "reason", "round", "date"])
            for d, t in gone:
                w.writerow([d, t, a.reason, a.round, TODAY])
        print(f"{len(gone)} declined -> {DECLINED.relative_to(ROOT)}")
    for ident, lab in wave(a.round):
        r = suggest.suggest(ident, a.by, f"Intake round {a.round} (most cited by Coherence Vault): {lab}", "", False)
        print(ident, r["status"], r.get("message", "")[:120], flush=True)


# ---------------------------------------------------------------- batches and preparation
def todo(name: str) -> list[str]:
    cand = bib("bib/candidates.bib")
    logged = {r["citekey"] for r in log_rows()}
    notes = {}
    for k, b in cand.items():
        m = re.search(r"qv_suggestion_note\s*=\s*\{([^}]*)\}", b["block"])
        notes[k] = m.group(1) if m else ""
    return [k for k in cand if k not in logged and not (ROOT / "data" / "sources" / f"{k}.yaml").exists()
            and f"round {name} " in notes[k]]


def cmd_prep(a):
    import intake_prep
    cand = bib("bib/candidates.bib")
    keys = todo(a.round)
    labs = {i.lower(): l for i, l in wave(a.round)}
    d = rdir(a.round)
    entries = intake_prep.bib_entries()
    for n, i in enumerate(range(0, len(keys), a.size), 1):
        rows = keys[i:i + a.size]
        with open(d / f"batch{n}.md", "w") as f:
            f.write(f"# Batch {n}\nWorker name for the log: `{worker(a.round, n)}`.\n\n"
                    "| citekey | arXiv or DOI | lab | state |\n|---|---|---|---|\n")
            for k in rows:
                c = cand[k]
                f.write(f"| {k} | {c['eprint'] or c['doi']} | {labs.get(c['doi'], labs.get(c['eprint'], ''))} | to do |\n")
        for k in rows:
            c = cand[k]
            print(n, intake_prep.prep(k, c["eprint"] or c["doi"], "", "", worker(a.round, n), str(d / "prep"), entries), flush=True)
    print(f"{len(keys)} papers in {(len(keys) + a.size - 1) // a.size} batches under .intake/{a.round}/")


BRIEF = """You are a lean intake worker for Coherence Vault. Work in {root}. Python: {py}.

Read, in this order and nothing else up front: the "Non-negotiable rules" section of CLAUDE.md, then docs/INTAKE_QUICK.md
and docs/VOCAB_QUICK.md, then your task file {batch}.

Each paper's prepared folder is {prep}/<citekey>/ (paper.pdf, digest.md, figures.txt, skeleton.yaml, log.sh). Run
log.sh's command from {root}. A paper with no prep folder is not yours: leave it alone (no record, no log row).
Store printed tables and stated medians, list distribution figures under pending_figures, and do not read whole
supplements. Store signed values with their printed sign. Quote any value with a comma inside a {{...}} entry.

Follow INTAKE_QUICK exactly: digest first, open only what you need (paperkit grep, single pages, low-dpi crops), write
data/sources/<key>.yaml from the skeleton, validate with `grep -E "<key>|errors"`, log. A paper with no measured
coherence or loss of its own is logged skipped. Never run git, never edit bib/ or schema/. Report only reviewer flags
and vocabulary proposals, briefly, one line each."""


def cmd_brief(a):
    d = rdir(a.round)
    print(BRIEF.format(root=ROOT, py=PY, batch=d / f"batch{a.n}.md", prep=d / "prep"))


def cmd_status(a):
    log = {r["citekey"]: r for r in log_rows()}
    d = rdir(a.round)
    import intake_prep
    for p in sorted(d.glob("batch*.md")):
        _, rows = intake_prep.batch_keys(p)
        st = collections.Counter((log.get(k) or {}).get("status", "waiting") for k, *_ in rows)
        print(p.stem, dict(st))


def cmd_skip(a):
    subprocess.run([PY, "scripts/log_pass.py", "--log", "intake_pass", "record", "--citekey", a.key, "--status", "skipped",
                    "--worker", f"intake {a.round} coordinator", "--read", "none", "--version", "na", "--vor-confirmed", "na",
                    "--checked", "0", "--added", "none", "--tier", "na", "--flags", a.reason], cwd=ROOT, check=True)


def cmd_rename(a):
    """Rename a provisional (not yet moved) key in its record, series folder, candidates.bib and the intake log."""
    if a.old in bib("bib/cvault.bib"):
        sys.exit(f"{a.old} is already in bib/cvault.bib: keys there are permanent (CLAUDE.md rule 4)")
    src, dst = ROOT / "data/sources" / f"{a.old}.yaml", ROOT / "data/sources" / f"{a.new}.yaml"
    if src.exists():
        dst.write_text(re.sub(rf"\b{a.old}\b", a.new, src.read_text()))
        src.unlink()
    if (ROOT / "data/series" / a.old).exists():
        shutil.move(ROOT / "data/series" / a.old, ROOT / "data/series" / a.new)
    for fn in ("bib/candidates.bib", "logs/intake_pass.csv"):
        p = ROOT / fn
        p.write_text(re.sub(rf"\b{a.old}\b", a.new, p.read_text()))
    print(f"renamed {a.old} -> {a.new}")


# ---------------------------------------------------------------- moving and finishing
def field(block: str, name: str, value) -> str:
    value = str(value).replace("{", "(").replace("}", ")")
    if re.search(rf"^\s*{name}\s*=", block, re.M):
        return re.sub(rf"^(\s*{name}\s*=\s*)\{{.*?\}}", lambda m: m.group(1) + "{" + value + "}", block, count=1, flags=re.M)
    return block[:-1].rstrip().rstrip(",") + f",\n  {name:<20}= {{{value}}}\n}}"


def cmd_move(a):
    """Move every done or partial entry of the round from bib/candidates.bib to bib/cvault.bib, with qv_* provenance."""
    text = (ROOT / "bib/candidates.bib").read_text(encoding="utf-8")
    parts = re.split(r"\n(?=@)", text)
    head = parts[0] if not parts[0].startswith("@") else ""
    blocks = [p.rstrip() for p in parts if p.startswith("@")]
    qv_keys = set(bib("bib/cvault.bib"))
    log = {r["citekey"]: r for r in log_rows() if (r.get("worker") or "").startswith(f"intake {a.round} batch")}
    moved, keep = [], []
    for b in blocks:
        k = re.match(r"@\w+\{([^,]+),", b).group(1)
        r = log.get(k)
        if not r or r["status"] not in ("done", "partial") or k in qv_keys:
            keep.append(b)
            continue
        if not (ROOT / "data/sources" / f"{k}.yaml").exists():
            print(f"PROBLEM {k}: logged {r['status']} but data/sources/{k}.yaml is missing")
            keep.append(b)
            continue
        for name, val in (("qv_extracted_from", r["version"]), ("qv_extracted_read", r["read"]), ("qv_tier", r["tier"] or "B"),
                          ("qv_vor_checked", "yes" if r["vor_confirmed"] == "yes" else "no"), ("qv_curated", TODAY)):
            b = field(b, name, val)
        moved.append((k, b, r))
    print(f"move {len(moved)}, keep {len(keep)} in candidates.bib")
    if a.dry_run or not moved:
        return
    qv = ROOT / "bib/cvault.bib"
    qv.write_text(qv.read_text(encoding="utf-8").rstrip() + "\n\n" + "\n\n".join(b for _, b, _ in moved) + "\n", encoding="utf-8")
    (ROOT / "bib/candidates.bib").write_text((head.rstrip() + "\n\n" if head else "") + "\n\n".join(keep) + "\n", encoding="utf-8")
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\r\n")
    for k, _, r in moved:
        w.writerow([TODAY, k, "intake_extract", f"Claude (Claude Code, {r['worker']})", r["version"], r["tier"] or "B",
                    f"intake pass ({r['status']}); read: {r['read']}; added: {r.get('added', '')}"])
    with open(ROOT / "logs/curation_log.csv", "a", newline="") as f:
        f.write(out.getvalue())
    (rdir(a.round) / "moved_keys.txt").write_text("\n".join(k for k, _, _ in moved) + "\n")


def cmd_finish(a):
    steps = [[PY, "scripts/repair_split_values.py", "--write"], [PY, "scripts/validate.py"],
             [PY, "scripts/citations.py", "--no-s2"] if not a.offline else [PY, "scripts/citations.py", "--offline"],
             [PY, "scripts/build.py"], [PY, "scripts/vor_queue.py"], [PY, "scripts/export_web.py"]]
    steps += [["node", str(t)] for t in sorted((ROOT / "web" / "tests").glob("*.test.js"))]
    for s in steps:
        p = subprocess.run(s, cwd=ROOT, capture_output=True, text=True)
        tail = (p.stdout + p.stderr).strip().splitlines()[-1:] or [""]
        print(f"{'ok  ' if p.returncode == 0 else 'FAIL'} {' '.join(Path(x).name for x in s[1:])}: {tail[0][:110]}")
        if p.returncode:
            sys.exit(1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("rank"); s.add_argument("round"); s.add_argument("--top", type=int, default=600); s.add_argument("--min-cites", type=int, default=4)
    s = sub.add_parser("pick"); s.add_argument("round"); s.add_argument("--min-score", type=int, default=2); s.add_argument("-n", type=int, default=45)
    s = sub.add_parser("queue"); s.add_argument("round"); s.add_argument("--by", default="intake_round.py")
    s.add_argument("--reason", default="out of scope at pick: theory, review, method, or no coherence or loss data of its own")
    s = sub.add_parser("prep"); s.add_argument("round"); s.add_argument("--size", type=int, default=BATCH)
    s = sub.add_parser("brief"); s.add_argument("round"); s.add_argument("n", type=int)
    s = sub.add_parser("status"); s.add_argument("round")
    s = sub.add_parser("skip"); s.add_argument("round"); s.add_argument("key"); s.add_argument("reason")
    s = sub.add_parser("rename"); s.add_argument("old"); s.add_argument("new")
    s = sub.add_parser("move"); s.add_argument("round"); s.add_argument("--dry-run", action="store_true")
    s = sub.add_parser("finish"); s.add_argument("--offline", action="store_true")
    a = ap.parse_args()
    globals()[f"cmd_{a.cmd}"](a)


if __name__ == "__main__":
    main()

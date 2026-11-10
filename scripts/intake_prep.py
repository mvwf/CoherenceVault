#!/usr/bin/env python3
"""Prepare intake papers with code so workers spend tokens only on judgement.

For each paper this writes, under <out>/<citekey>/:
  paper.pdf        newest arXiv version (cached; arXiv is asked politely, 4 s apart)
  digest.md        captions, tables and number-bearing sentences, page-tagged (scripts/paperkit.py digest)
  figures.txt      each figure: page, vector or raster, guessed box (for paperkit crop and digitize/vecplot.py)
  skeleton.yaml    the record with everything mechanical filled in: citekey, curation block with the exact
                   version and SHA-256, tier, worker and date, and one commented pending_figures line per figure
  log.sh           the log_pass.py command with version, worker and date filled in
and prints one triage line per paper: digest size, tables, coherence sentences, and LOW-DATA when the paper
probably has no coherence or loss numbers of its own (a worker confirms from the digest alone and logs skipped).

  intake_prep.py ~/qvault-labs2-handoff/work/next_batch11.md --out ~/qvault-labs2-handoff/work/prep
  intake_prep.py --keys foo2024bar,baz2025qux --worker "intake labs2 batch 13" --out DIR
  intake_prep.py vocab > docs/VOCAB_QUICK.md      compact vocabulary (names, units, enum values), about 1/4 the size

Standard library plus poppler-utils. Run from the repository root.
"""
import argparse, datetime, hashlib, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paperkit  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def bib_entries():
    out = {}
    for fn in ("bib/candidates.bib", "bib/qvault.bib"):
        for e in re.split(r"\n(?=@)", open(os.path.join(ROOT, fn), encoding="utf-8").read()):
            m = re.match(r"@\w+\{([^,]+),", e)
            if not m:
                continue
            f = lambda k: (re.search(k + r"\s*=\s*\{(.*?)\},?\s*\n", e, re.S) or [None, ""])[1].replace("\n", " ").strip()
            out[m.group(1)] = {"eprint": re.sub(r"v\d+$", "", f("eprint")), "doi": f("doi"), "title": re.sub(r"[{}]", "", f("title")),
                               "author": f("author"), "year": f("year")}
    return out


def batch_keys(path):
    txt = open(path).read()
    worker = (re.search(r"Worker name for the log: `([^`]+)`", txt) or [None, ""])[1]
    rows = re.findall(r"^\| ([a-z][a-z0-9]+) \| ([^|]+) \| ([^|]*) \| ([^|]+) \|", txt, re.M)
    return worker, [(k, ident.strip(), lab.strip(), st.strip()) for k, ident, lab, st in rows if k != "citekey"]


def skeleton(key, version, sha, pages, worker, figs, lab, note):
    today = datetime.date.today().isoformat()
    fig_lines = "\n".join(f"# - {{figure: {lab_}, what: <data shown, or delete this line>}}   # p{p} {kind}"
                          for lab_, p, kind in figs) or "# (no figure captions found)"
    pi = f"\n# pi_lab: {note}" if note else ""
    return f"""# Q-Vault source record. Written in the intake pass (docs/INTAKE_PASS.md). See schema/schema.md.
# Prefilled by scripts/intake_prep.py: check the version line, then fill devices and measurements from digest.md.
citekey: {key}
institution: <from the affiliations in digest.md "Opening">{pi}
key_variable: <what the paper varies, one line>
curation:
  source_read: arXiv {version.split('v')[-1] and 'v' + version.split('v')[-1]} PDF (sha256 {sha[:8]}, {pages} pages), digest via scripts/paperkit.py plus <pages and figures opened>
  source_version: arXiv:{version}
  tier: B
  curated_by: Claude ({worker})
  curated_date: '{today}'
  human_verified: false
devices: []
measurements: []
# pending_figures (keep only data-bearing figures that are not digitized):
pending_figures: []
{fig_lines}
# lab hint from the search: {lab}
"""


def openalex_arxiv(doi):
    """arXiv ID that OpenAlex lists among the locations of a DOI's work, or "" (no contact details are sent)."""
    import json, urllib.request
    try:
        req = urllib.request.Request(f"https://api.openalex.org/works/doi:{doi}?select=locations",
                                     headers={"User-Agent": "citation-graph-script/1.0"})
        locs = json.load(urllib.request.urlopen(req, timeout=60)).get("locations") or []
    except Exception:
        return ""
    for l in locs:
        for u in (l.get("landing_page_url") or "", l.get("pdf_url") or ""):
            m = re.search(r"arxiv\.org/(?:abs|pdf)/([\w./-]+?)(?:v\d+)?(?:\.pdf)?$", u)
            if m:
                return m.group(1)
    return ""


def add_eprint(key, arx):
    """Record an arXiv ID found for a DOI-only candidate in bib/candidates.bib, as `eprint` + `archivePrefix`."""
    p = "bib/candidates.bib"
    t = open(p, encoding="utf-8").read()
    m = re.search(r"@\w+\{" + re.escape(key) + r",\n", t)
    if m and not re.search(r"\beprint\s*=", t[m.end():t.find("\n@", m.end()) if "\n@" in t[m.end():] else len(t)]):
        t = t[:m.end()] + f"  eprint              = {{{arx}}},\n  archivePrefix       = {{arXiv}},\n" + t[m.end():]
        open(p, "w", encoding="utf-8").write(t)


def prep(key, ident, lab, note, worker, out, bib):
    d = os.path.join(out, key)
    e = bib.get(key, {})
    arx = e.get("eprint") or (ident if re.match(r"^\d{4}\.\d{4,5}|^[a-z-]+/\d{7}", ident) else "")
    if not arx and e.get("doi"):
        arx = openalex_arxiv(e["doi"])        # many published papers list their arXiv copy in OpenAlex
        if arx:
            add_eprint(key, arx)
    if not arx:                                # no folder, so a worker never mistakes it for a prepared paper
        return f"{key}\tNO ARXIV ID (DOI only: {e.get('doi') or ident}); check for an open version by hand"
    os.makedirs(d, exist_ok=True)
    pdf = os.path.join(d, "paper.pdf")
    if not os.path.exists(pdf):
        cache = os.path.join(out, "_pdf")
        for attempt in range(4):
            try:
                import io, contextlib
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    paperkit.fetch(arx, cache)
                src = buf.getvalue().split("\t")[0].strip()
                break
            except (Exception, SystemExit) as ex:   # arXiv 429 or network: back off and retry
                if attempt == 3:
                    return f"{key}\tFETCH FAILED ({ex})"
                time.sleep(60)
        os.link(src, pdf) if not os.path.exists(pdf) else None
        time.sleep(4)
    cached = [f for f in os.listdir(os.path.join(out, "_pdf")) if f.startswith(arx.replace("/", "_"))]
    version = sorted(cached, key=lambda f: int(re.search(r"v(\d+)\.pdf$", f).group(1)))[-1][:-4].replace("_", "/")
    sha = hashlib.sha256(open(pdf, "rb").read()).hexdigest()
    pages = paperkit.npages(pdf)
    dg = paperkit.digest(pdf, 40)
    open(os.path.join(d, "digest.md"), "w").write(dg)
    ras = paperkit.raster_images(pdf)
    figs = []
    with open(os.path.join(d, "figures.txt"), "w") as f:
        for page, label, _, box, cap in paperkit.figure_boxes(pdf):
            kind = "raster" if ras.get(page) else "vector"
            figs.append((label.replace("Fig ", "Fig. "), page, kind))
            f.write(f"{label}\tp{page}\t{kind}\tbbox {box[0]:.0f},{box[1]:.0f},{box[2]:.0f},{box[3]:.0f}\t{paperkit.clip(cap, 160)}\n")
    sk = os.path.join(d, "skeleton.yaml")
    open(sk, "w").write(skeleton(key, version, sha, pages, worker, figs, lab, note))
    with open(os.path.join(d, "log.sh"), "w") as f:
        f.write(f'{sys.executable} scripts/log_pass.py --log intake_pass record --citekey {key} --status done '
                f'--worker "{worker}" --read "arXiv {version} PDF (sha256 {sha[:8]}), digest + <pages opened>" '
                f'--version arXiv:{version} --vor-confirmed na --checked <n> --added "<devices, measurements, series>" '
                f'--tier B --flags "<flags>"\n')
    coh = len(re.findall(r"^- ", dg.split("## Sentences with numbers: coherence")[1].split("\n## ")[0], re.M)) if "numbers: coherence" in dg else 0
    ntab = dg.count("\n### Table")
    low = "LOW-DATA" if coh < 3 and ntab == 0 else ""
    return f"{key}\t{version}\t{pages} p\tdigest {len(dg) // 1000} kB\ttables {ntab}\tcoherence sentences {coh}\t{low}"


def vocab_quick():
    import yaml
    v = yaml.safe_load(open(os.path.join(ROOT, "schema/vocab.yaml")))
    out = ["# Vocabulary, compact (generated by scripts/intake_prep.py vocab from schema/vocab.yaml; meanings there)", ""]
    for sec, val in v.items():
        if isinstance(val, dict):
            items = []
            for k, x in val.items():
                if isinstance(x, dict) and "units" in x:
                    items.append(f"{k}[{','.join(map(str, x['units']))}]")
                elif isinstance(x, dict) and x.get("type") == "enum":
                    items.append(f"{k}={'|'.join(map(str, x.get('values', [])))}")
                elif isinstance(x, dict) and "type" in x:
                    items.append(f"{k}:{x['type']}")
                else:
                    items.append(str(k))
            out.append(f"**{sec}**: " + "; ".join(items))
        elif isinstance(val, list):
            out.append(f"**{sec}**: " + ", ".join(map(str, val)))
        out.append("")
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("batch", nargs="?")
    ap.add_argument("--keys")
    ap.add_argument("--worker", default="")
    ap.add_argument("--out", default=os.path.expanduser("~/qvault-labs2-handoff/work/prep"))
    o = ap.parse_args()
    if o.batch == "vocab":
        sys.stdout.write(vocab_quick()); return
    bib = bib_entries()
    if o.batch:
        worker, rows = batch_keys(o.batch)
        worker = o.worker or worker
    else:
        if not o.worker:
            sys.exit("--keys needs --worker (the name the log rows will carry)")
        worker, rows = o.worker, [(k, "", "", "to do") for k in o.keys.split(",")]
    for k, ident, lab, st in rows:
        note = (re.search(r"`pi_lab: ([^`]+)`", st) or [None, ""])[1]
        print(prep(k, ident, lab, note, worker, o.out, bib), flush=True)


if __name__ == "__main__":
    main()

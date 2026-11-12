#!/usr/bin/env python3
"""Token-lean reading of a paper PDF for intake workers.

Reading a whole paper as text costs 30k-60k tokens and every rendered page image costs more. Most of that is
prose a record never uses. This tool prints only what a Coherence Vault record is built from, each line tagged with its
page, so a worker opens the full text or a page image only to confirm something specific.

  paperkit.py fetch 2409.04967 [--dir DIR]       newest arXiv PDF into DIR (cached), prints path and SHA-256
  paperkit.py digest paper.pdf [--max N]         captions, tables, and every sentence with a coherence, circuit,
                                                 fabrication or wiring number, page-tagged (typically 5-10 percent
                                                 of the full text)
  paperkit.py tables paper.pdf                   every table, column layout kept
  paperkit.py figures paper.pdf                  each figure: page, caption start, vector or raster, and the
                                                 caption box for `crop` and `scripts/digitize/vecplot.py`
  paperkit.py crop paper.pdf --fig 3 [--dpi 90]  render only that figure's area at low resolution (a small PNG
                                                 instead of whole pages at 150 dpi)
  paperkit.py crop paper.pdf --page 4 --bbox x0,y0,x1,y1   any region, in PDF points (y down)
  paperkit.py grep paper.pdf "T_?1|lifetime"     sentences matching a regex, page-tagged

Needs only the standard library plus poppler-utils (pdftotext, pdftoppm, pdfimages, pdfinfo). Nothing here
stores a value: the worker still reads each number at its stated location and records that location.
"""
import argparse, hashlib, html, os, re, subprocess, sys, urllib.request
from functools import lru_cache

# ---------------------------------------------------------------- patterns
NUM = r"[-−+]?\d+(?:[.,]\d+)?(?:\s*(?:±|\+/-|\\pm)\s*\d+(?:\.\d+)?)?(?:\s*[×x]\s*10\s*[-−]?\d+|[eE][-−+]?\d+)?"
UNIT = (r"(?:[nµμu]s|ms|ps|\bs\b|[kMG]Hz|Hz|mK|\bK\b|nm|µm|μm|um|mm|dB|dBm|%|ppm|fF|pF|nH|pH|Ω|ohm|"
        r"kΩ|nA|µA|μA|A/cm2|A/cm²|kA/cm|mT|µT|μT|G\b|photons?|rad/s|/s|s−1|s-1)")
HAS_VALUE = re.compile(NUM + r"\s*" + UNIT + r"|\b[QT]\w{0,6}\s*[=≈~∼>≥<≤]\s*" + NUM + r"|10\s*[-−]?\d\b|\d\s*×\s*10")
TOPICS = {
    "coherence": r"\bT\s*_?\s*[12]\b|T\s*_?\s*2\s*[*∗E]|T_?\{?2|T_?\{?1|T_?φ|\bT_?phi|T1|T2|coheren|relaxation|dephas|lifetime|"
                 r"decay|\bQ\s*_?\s*(?:i|int|c|l|0|TLS)\b|quality factor|internal Q|loss tangent|tan\s*δ|tanδ|"
                 r"\bloss\b|participation|quasiparticle|x_?qp|n_?qp|parity|Purcell|Γ|\bGamma|ramsey|echo|CPMG|"
                 r"thermal population|effective temperature|T_?eff|residual",
    "circuit": r"anharmonic|\bα\b|E_?J|E_?C|E_?L|\bχ|\bchi\b|\bκ|kappa|\bg\s*/\s*2\s*π|coupling|dispersive|"
               r"frequenc|resonator|readout|detuning|ZZ|Kerr|charge dispersion|junction|critical current|I_?c|R_?n",
    "fabrication": r"sputter|evaporat|deposit|anneal|etch|HF\b|BOE|piranha|substrate|sapphire|silicon|\bSi\b|"
                   r"tantalum|\bTa\b|niobium|\bNb\b|alumin|\bAl\b|TiN|NbTiN|granular|Dolan|Manhattan|bridge|"
                   r"oxid|liftoff|lift-off|resist|lithograph|thickness|film|wafer|clean|bake|mill",
    "wiring": r"attenuat|\bdB\b|HEMT|TWPA|JPA|amplifier|circulator|isolator|Eccosorb|filter|low-pass|"
              r"dilution|refrigerator|mixing chamber|\bmK\b|shield|cryoperm|mu-metal|coax|still|cold plate|4\s*K",
}
TOPIC_RE = {k: re.compile(v, re.I if k in ("fabrication", "wiring") else 0) for k, v in TOPICS.items()}
CAPTION = re.compile(r"^\s*(FIG(?:URE)?\.?|Fig\.|Figure|TABLE|Table|Extended Data Fig\.?)\s*([SA]?\s*\d+|[IVX]+|[SA]\s*[IVX]+)(?:[.:|]|\s+(?=[A-Z(]))")


def run(*cmd, binary=False):
    p = subprocess.run(cmd, capture_output=True)
    if p.returncode:
        sys.exit(f"{cmd[0]} failed: {p.stderr.decode(errors='replace')[:300]}")
    return p.stdout if binary else p.stdout.decode("utf-8", errors="replace")


@lru_cache(None)
def npages(pdf):
    return int(re.search(r"Pages:\s+(\d+)", run("pdfinfo", pdf)).group(1))


@lru_cache(None)
def page_text(pdf, n, layout=True):
    return run("pdftotext", *(["-layout"] if layout else []), "-f", str(n), "-l", str(n), pdf, "-")


def sentences(text):
    """Join wrapped lines (undoing hyphenation) and split into sentences."""
    t = re.sub(r"-\n\s*(?=[a-z])", "", text)
    t = re.sub(r"\s*\n\s*", " ", t)
    t = re.sub(r"\s{2,}", " ", t)
    parts = re.split(r"(?<=[.;])\s+(?=[A-Z(\[])", t)
    return [p.strip() for p in parts if 25 <= len(p.strip())]


def clip(s, n=320):
    return s if len(s) <= n else s[: n - 1] + "…"


# ---------------------------------------------------------------- captions and tables
def captions(pdf):
    """[(page, label, caption text)] from the non-layout text (captions are paragraphs)."""
    out, seen = [], set()
    for n in range(1, npages(pdf) + 1):
        lines = page_text(pdf, n, layout=False).split("\n")
        i = 0
        while i < len(lines):
            m = CAPTION.match(lines[i])
            if m:
                buf = [lines[i].strip()]
                j = i + 1
                while j < len(lines) and lines[j].strip() and not CAPTION.match(lines[j]) and len(" ".join(buf)) < 1500:
                    buf.append(lines[j].strip()); j += 1
                label = (m.group(1)[:3].upper().replace("FIG", "Fig") + " " + re.sub(r"\s", "", m.group(2)))
                text = re.sub(r"-\s(?=[a-z])", "", " ".join(buf))
                # A reference in running text ("Fig. 2 shows") is not a caption: captions end their first clause quickly
                running = re.match(r"^\S+\s*\S+\s+(shows|compares|presents|displays|depicts|summari[sz]es|illustrates|plots|gives|lists)\b", text)
                if not running and (label, n) not in seen and (len(buf) > 1 or len(text) > 60):
                    out.append((n, label, text)); seen.add((label, n))
                i = j
            else:
                i += 1
    return out


def _tabular(line):
    """A table row: column gaps (2+ spaces between tokens) or mostly numbers."""
    t = line.strip()
    if not t:
        return False
    gaps = len(re.findall(r"\S\s{2,}\S", t))
    toks = t.split()
    numeric = sum(bool(re.search(r"\d", w)) for w in toks) / len(toks)
    return gaps >= 2 or (numeric >= 0.4 and len(toks) >= 2) or (gaps >= 1 and len(toks) <= 6)


def _prose(line):
    t = line.strip()
    return len(re.findall(r"\b[a-z]{2,}\b", t)) >= 7 and not re.search(r"\S\s{3,}\S", t)


def tables(pdf):
    """[(page, label, rows)]: the tabular lines under (or above) each TABLE caption, cropped to its column."""
    out = []
    for n in range(1, npages(pdf) + 1):
        words = bbox_words(pdf, n)
        W, H = page_size(pdf, n)
        for k, w in enumerate(words):
            if not (k + 1 < len(words) and re.match(r"^([SA]?\d+|[IVX]+|[SA][IVX]+)[.:|]?$", words[k + 1][4])):
                continue
            nxt = words[k + 1][4]
            # A caption, not a reference in running text: "TABLE II." (APS) or "Table 1." / "Table 1:" / "Table 1 |"
            if not (w[4] == "TABLE" or (w[4] == "Table" and (nxt[-1] in ".:|" or (k + 2 < len(words) and words[k + 2][4] == "|")))):
                continue
            label = "Table " + words[k + 1][4].rstrip(".:")
            line = [v for v in words if abs(v[1] - w[1]) < 2.5]
            left_col = w[0] < W * 0.45
            full = left_col and max(v[2] for v in line) > W * 0.6 or not any(v[0] > W * 0.52 for v in words)
            x0, x1 = (20, W - 20) if full else ((20, W / 2 + 2) if left_col else (W / 2 - 2, W - 20))
            rows = []
            for y0, y1 in ((w[1] - 2, min(H, w[1] + 360)), (max(0, w[1] - 360), w[1] - 1)):   # below, then above
                txt = run("pdftotext", "-layout", "-f", str(n), "-l", str(n), "-x", str(int(x0)), "-y", str(int(y0)),
                          "-W", str(int(x1 - x0)), "-H", str(int(y1 - y0)), pdf, "-")
                lines = txt.split("\n") if y0 >= w[1] - 2 else txt.split("\n")[::-1]
                got, started, prose_run = [], False, 0
                for l in lines:
                    if not l.strip():
                        continue
                    if _tabular(l) and not _prose(l):
                        started, prose_run = True, 0
                        got.append(l.rstrip())
                    elif started:
                        prose_run += 1
                        if prose_run >= 2:
                            break
                rows = got if y0 >= w[1] - 2 else got[::-1]
                if len(rows) >= 2:
                    break
            if rows:
                ind = min(len(r) - len(r.lstrip()) for r in rows)
                out.append((n, label, "\n".join(r[ind:] for r in rows)))
    best = {}
    for n, label, block in out:            # one block per table: the one with the most numeric rows
        score = sum(bool(re.search(r"\d", l)) for l in block.split("\n"))
        if score >= 2 and (label not in best or score > best[label][0]):
            best[label] = (score, n, block)
    return [(n, label, block) for label, (_, n, block) in sorted(best.items(), key=lambda kv: kv[1][1])]


# ---------------------------------------------------------------- figures and crops
@lru_cache(None)
def bbox_words(pdf, n):
    """Words with boxes on page n: [(xmin, ymin, xmax, ymax, word)], PDF points, y down."""
    x = run("pdftotext", "-bbox", "-f", str(n), "-l", str(n), pdf, "-")
    return [(float(a), float(b), float(c), float(d), html.unescape(w))
            for a, b, c, d, w in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', x)]


@lru_cache(None)
def page_size(pdf, n):
    m = re.search(r"Page\s+%d size:\s+([\d.]+) x ([\d.]+)" % n, run("pdfinfo", "-f", str(n), "-l", str(n), pdf))
    return float(m.group(1)), float(m.group(2))


def raster_images(pdf):
    """{page: [(width_px, height_px)]} for real images (no masks, no tiny icons)."""
    out = {}
    for l in run("pdfimages", "-list", pdf).split("\n")[2:]:
        f = l.split()
        if len(f) > 4 and f[2] == "image" and int(f[3]) * int(f[4]) > 40000:
            out.setdefault(int(f[0]), []).append((int(f[3]), int(f[4])))
    return out


def figure_boxes(pdf):
    """[(page, label, caption_bbox, figure_bbox_guess, caption)] for each figure caption."""
    out = []
    for page, label, cap in captions(pdf):
        if not label.startswith(("Fig", "Ext")):
            continue
        words = bbox_words(pdf, page)
        num = re.sub(r"\D", "", label) or label.split()[-1]
        for k, w in enumerate(words):
            if re.match(r"^(FIG\.?|Fig\.?|FIGURE|Figure)$", w[4]) and k + 1 < len(words) and re.sub(r"\D", "", words[k + 1][4]) == num:
                x0 = w[0]
                W, H = page_size(pdf, page)
                two_col = x0 > W * 0.45 or any(v[0] > W * 0.52 and abs(v[1] - w[1]) < 3 for v in words)
                col = (W / 2, W - 30) if x0 > W * 0.45 else ((30, W / 2) if two_col and not _full_width(words, w, W) else (30, W - 30))
                # The figure sits above its caption: up to the nearest text line of the same column that is
                # wider than half the column (body text), or the top margin.
                above = [v for v in words if v[3] < w[1] - 2 and v[0] >= col[0] - 5 and v[2] <= col[1] + 5]
                body_bottom = _body_text_bottom(above, col)
                top = body_bottom + 2 if w[1] - body_bottom > 80 else 36.0   # too thin: the figure starts at the top margin
                fig = (col[0], top, col[1], w[1] - 2)
                out.append((page, label, (w[0], w[1], w[2], w[3]), fig, cap))
                break
    return out


def _full_width(words, w, W):
    line = [v for v in words if abs(v[1] - w[1]) < 2]
    return max(v[2] for v in line) > W * 0.6 if line else False


def _body_text_bottom(words, col):
    """Bottom of the lowest run of body text above the caption (lines of 8+ words spanning most of the column)."""
    rows = {}
    for v in words:
        rows.setdefault(round(v[1]), []).append(v)
    width = col[1] - col[0]
    body = [y for y, ws in rows.items() if len(ws) >= 8 and (max(v[2] for v in ws) - min(v[0] for v in ws)) > 0.8 * width]
    return max((max(v[3] for v in rows[y]) for y in body), default=40.0)


def crop(pdf, page, box, dpi, out):
    x0, y0, x1, y1 = box
    s = dpi / 72.0
    run("pdftoppm", "-f", str(page), "-l", str(page), "-r", str(dpi), "-x", str(int(x0 * s)), "-y", str(int(y0 * s)),
        "-W", str(int((x1 - x0) * s)), "-H", str(int((y1 - y0) * s)), "-png", "-singlefile", pdf, out)
    return out + ".png"


# ---------------------------------------------------------------- digest
def digest(pdf, maxn):
    pages = npages(pdf)
    full = sum(len(page_text(pdf, n, False)) for n in range(1, pages + 1))
    out = [f"# digest of {os.path.basename(pdf)}: {pages} pages, full text {full // 1000} kB",
           "Each line ends with its page. Confirm every number at its location before storing it.", ""]
    first = " ".join(sentences(page_text(pdf, 1, False))[:2])
    out += ["## Opening", f"- {clip(first, 500)}", ""]
    caps = captions(pdf)
    out.append("## Captions")
    out += [f"- {lab} [p{p}]: {clip(c, 240)}" for p, lab, c in caps] + [""]
    tabs = tables(pdf)
    if tabs:
        out.append("## Tables (layout kept)")
        for p, lab, block in tabs:
            cap = next((c for pp, l, c in caps if pp == p and re.sub(r"\W", "", l.upper()).endswith(re.sub(r"\W", "", lab.split()[-1].upper()))), "")
            out += [f"### {lab} [p{p}]: {clip(cap, 200)}", "```", block, "```"]
        out.append("")
    cap_text = {re.sub(r"\s+", " ", c)[:80] for _, _, c in caps}
    ref_pages = {n for n in range(2, pages + 1) if len(re.findall(r"^\s*\[\d+\]", page_text(pdf, n, False), re.M)) >= 12}
    seen, per = set(), {k: [] for k in TOPICS}
    for n in range(1, pages + 1):
        for s in sentences(page_text(pdf, n, False)):
            if s[:80] in cap_text or not HAS_VALUE.search(s) or re.match(r"^\[\d+\]", s) or n in ref_pages:
                continue
            key = re.sub(r"\W", "", s.lower())[:120]
            if key in seen:
                continue
            for k, rx in TOPIC_RE.items():
                if rx.search(s):
                    per[k].append(f"- {clip(s)} [p{n}]"); seen.add(key)
                    break
    for k, rows in per.items():
        if rows:
            out.append(f"## Sentences with numbers: {k} ({len(rows)})")
            out += rows[:maxn] + ([f"- … {len(rows) - maxn} more, use `grep`"] if len(rows) > maxn else []) + [""]
    figs = raster_images(pdf)
    out.append("## Figure pages: " + ", ".join(f"p{p} raster {len(v)}" for p, v in sorted(figs.items())) +
               ("; other figures are vector (digitize with scripts/digitize/vecplot.py)" if True else ""))
    text = "\n".join(out)
    return text + f"\n\n(digest {len(text) // 1000} kB = {100 * len(text) // max(full, 1)} percent of the full text)\n"


# ---------------------------------------------------------------- fetch
def fetch(arxiv_id, d):
    os.makedirs(d, exist_ok=True)
    base = re.sub(r"v\d+$", "", arxiv_id.replace("arXiv:", ""))
    have = sorted(f for f in os.listdir(d) if f.startswith(base.replace("/", "_")) and f.endswith(".pdf"))
    if have and re.search(r"v\d+$", arxiv_id) is None:
        path = os.path.join(d, have[-1])
    else:
        req = urllib.request.Request(f"https://arxiv.org/abs/{arxiv_id}", headers={"User-Agent": "paper-reader/1.0"})
        page = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")
        ver = arxiv_id if re.search(r"v\d+$", arxiv_id) else base + max(re.findall(r"/abs/" + re.escape(base) + r"(v\d+)", page) or ["v1"], key=lambda v: int(v[1:]))
        path = os.path.join(d, ver.replace("/", "_") + ".pdf")
        if not os.path.exists(path):
            req = urllib.request.Request(f"https://arxiv.org/pdf/{ver}", headers={"User-Agent": "paper-reader/1.0"})
            data = urllib.request.urlopen(req, timeout=120).read()
            if not data.startswith(b"%PDF"):
                sys.exit("arXiv did not return a PDF (rate limit?). Wait a minute and retry.")
            open(path, "wb").write(data)
    sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
    print(f"{path}\tsha256 {sha}\tversion arXiv:{os.path.basename(path)[:-4].replace('_', '/')}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("fetch"); a.add_argument("id"); a.add_argument("--dir", default=".")
    a = sub.add_parser("digest"); a.add_argument("pdf"); a.add_argument("--max", type=int, default=60)
    a = sub.add_parser("tables"); a.add_argument("pdf")
    a = sub.add_parser("figures"); a.add_argument("pdf")
    a = sub.add_parser("grep"); a.add_argument("pdf"); a.add_argument("pattern")
    a = sub.add_parser("crop"); a.add_argument("pdf"); a.add_argument("--fig"); a.add_argument("--page", type=int)
    a.add_argument("--bbox"); a.add_argument("--dpi", type=int, default=90); a.add_argument("--out")
    o = ap.parse_args()
    if o.cmd == "fetch":
        fetch(o.id, o.dir)
    elif o.cmd == "digest":
        sys.stdout.write(digest(o.pdf, o.max))
    elif o.cmd == "tables":
        for p, lab, block in tables(o.pdf):
            print(f"### {lab} [p{p}]\n{block}\n")
    elif o.cmd == "grep":
        rx = re.compile(o.pattern, re.I)
        for n in range(1, npages(o.pdf) + 1):
            for s in sentences(page_text(o.pdf, n, False)):
                if rx.search(s):
                    print(f"- {clip(s, 400)} [p{n}]")
    elif o.cmd == "figures":
        ras = raster_images(o.pdf)
        for page, label, cap_box, fig, cap in figure_boxes(o.pdf):
            kind = "raster" if ras.get(page) else "vector"
            print(f"{label}\tp{page}\t{kind}\tbbox {fig[0]:.0f},{fig[1]:.0f},{fig[2]:.0f},{fig[3]:.0f}\t{clip(cap, 110)}")
        print("(bbox = guessed figure area in PDF points, y down; check it with `crop` before digitizing)")
    elif o.cmd == "crop":
        if o.fig:
            hit = [f for f in figure_boxes(o.pdf) if re.sub(r"\D", "", f[1]) == re.sub(r"\D", "", o.fig)
                   and (("S" in o.fig.upper()) == ("S" in f[1].upper()))]
            if not hit:
                sys.exit(f"no caption found for figure {o.fig}; use --page and --bbox")
            page, box = hit[0][0], hit[0][3]
        else:
            page, box = o.page, tuple(float(v) for v in o.bbox.split(","))
        out = o.out or os.path.splitext(o.pdf)[0] + f"_p{page}_crop"
        path = crop(o.pdf, page, box, o.dpi, out)
        print(f"{path}\tpage {page}\tbbox {','.join(f'{v:.0f}' for v in box)}\t{o.dpi} dpi\t{os.path.getsize(path) // 1024} kB")


if __name__ == "__main__":
    main()

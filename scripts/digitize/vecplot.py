#!/usr/bin/env python3
"""Digitize a vector plot from a PDF page with no image reading: markers and axes come from the drawing itself.

Most arXiv figures made with matplotlib, Origin or Igor are vector graphics. Their markers are small filled or
stroked paths and their tick labels are text, so marker centres and axis calibration can be computed exactly.
This replaces looking at a rendered figure (thousands of tokens per image, and imprecise) with one command.

  vecplot.py paper.pdf PAGE [--bbox x0,y0,x1,y1] [--out PREFIX] [--lines] [--xlog|--xlin] [--ylog|--ylin]
             [--xcal "pt:val,pt:val"] [--ycal "pt:val,pt:val"]

  PAGE   1-based page number; --bbox restricts to one panel (PDF points, y down; get it from
         `scripts/paperkit.py figures` and narrow it to the panel, check with `paperkit.py crop --bbox`).

Writes PREFIX.csv (series, x, y, x_pt, y_pt, marker) and PREFIX.svg (the panel with every detected point
circled, for the reviewer), and prints a compact summary: axis calibration with its residual, then per series
the colour, marker size, point count and ranges. Axis calibration is automatic from the tick labels (snapped
to tick marks); give --xcal/--ycal (page-point:value pairs) when the labels cannot be read, for example
exponents drawn as separate glyphs in an unusual way.

Rules (CLAUDE.md): digitized points are tier C series with method digitized, never measurements. Keep the
command line in the record's `digitization.tool` and attach PREFIX.svg (or a PNG of it) to the pull request.
Standard library plus mutool and pdftoppm.
"""
import argparse, base64, math, os, re, subprocess, sys
from collections import defaultdict
from xml.etree import ElementTree as ET


def trace(pdf, page):
    p = subprocess.run(["mutool", "trace", pdf, str(page)], capture_output=True)
    if p.returncode:
        sys.exit("mutool trace failed: " + p.stderr.decode(errors="replace")[:200])
    # mutool emits some non-XML attribute content in rare fonts; keep it parseable
    return ET.fromstring(re.sub(rb"[\x00-\x08\x0b\x0c\x0e-\x1f]", b"", p.stdout))


def mat(s):
    return tuple(float(v) for v in s.split())


def apply(m, x, y):
    a, b, c, d, e, f = m
    return a * x + c * y + e, b * x + d * y + f


def colour(el):
    v = el.get("color", "")
    try:
        c = [float(t) for t in v.split()]
    except ValueError:
        return "#000000"
    if len(c) == 1:
        c = c * 3
    elif len(c) == 4:                                   # CMYK
        k = c[3]; c = [(1 - c[i]) * (1 - k) for i in range(3)]
    return "#" + "".join(f"{max(0, min(255, round(x * 255))):02x}" for x in c[:3])


def paths(root):
    """Yield (kind, colour, points, n_segments, closed) for every fill/stroke path in page coordinates (y down)."""
    for el in root.iter():
        if el.tag not in ("fill_path", "stroke_path"):
            continue
        m = mat(el.get("transform", "1 0 0 1 0 0"))
        pts, nseg, closed = [], 0, False
        for s in el:
            if s.tag in ("moveto", "lineto"):
                pts.append(apply(m, float(s.get("x")), float(s.get("y")))); nseg += 1
            elif s.tag == "curveto":
                for i in (1, 2, 3):
                    pts.append(apply(m, float(s.get(f"x{i}")), float(s.get(f"y{i}"))))
                nseg += 1
            elif s.tag == "closepath":
                closed = True
        if pts:
            yield el.tag[:-5], colour(el), pts, nseg, closed, float(el.get("linewidth", "0") or 0) * abs(m[0] or 1)


def glyph_words(root):
    """Text as words: [(text, x0, x1, y_baseline, size, superscript_flag_list)] in page coordinates, unrotated only."""
    glyphs = []
    for el in root.iter("fill_text"):
        m = mat(el.get("transform", "1 0 0 1 0 0"))
        for sp in el.iter("span"):
            trm = mat(sp.get("trm", "1 0 0 1"))
            if abs(trm[1]) > 1e-3 or abs(trm[2]) > 1e-3:
                continue                                 # rotated text (axis titles)
            size = abs(trm[0]) * math.hypot(m[0], m[1])
            for g in sp.iter("g"):
                x, y = apply(m, float(g.get("x")), float(g.get("y")))
                adv = float(g.get("adv", "0.5")) * size
                glyphs.append((x, y, size, adv, g.get("unicode", "")))
    glyphs.sort(key=lambda g: (round(g[1] / 2), g[0]))
    words = []
    for x, y, size, adv, u in glyphs:
        if words:
            w = words[-1]
            same_line = abs(w["y"] - y) < 0.6 * max(size, w["size"])
            sup = (w["y"] - y) > 0.2 * w["size"] and size < 0.9 * w["size"] and x - w["x1"] < 0.4 * w["size"]
            if (same_line or sup) and -0.5 < x - w["x1"] < 0.35 * max(size, w["size"]):
                w["t"] += ("^" if sup and "^" not in w["t"] else "") + u
                w["x1"] = x + adv
                continue
        words.append({"t": u, "x0": x, "x1": x + adv, "y": y, "size": size})
    return words


def value(tok):
    t = tok.replace("−", "-").replace("–", "-").replace("−", "-").replace(" ", "").replace(",", "")
    m = re.fullmatch(r"10\^?\^?([-+]?\d+)", t) if "^" in t else None
    if m:
        return 10.0 ** int(m.group(1)), True
    m = re.fullmatch(r"([-+]?(?:\d+\.?\d*|\.\d+))(?:[×x]10\^?([-+]?\d+))?", t)
    if m:
        v = float(m.group(1)) * (10.0 ** int(m.group(2)) if m.group(2) else 1)
        return v, False
    return None, False


def fit(pairs, log):
    """Least-squares map from page coordinate to value (in log10 when log). Returns (func, max residual in axis fraction)."""
    us = [u for u, _ in pairs]
    vs = [math.log10(v) if log else v for _, v in pairs]
    n = len(us); mu, mv = sum(us) / n, sum(vs) / n
    suu = sum((u - mu) ** 2 for u in us)
    if suu == 0:
        return None, 1e9
    k = sum((u - mu) * (v - mv) for u, v in zip(us, vs)) / suu
    span = (max(vs) - min(vs)) or 1
    res = max(abs(mv + k * (u - mu) - v) for u, v in zip(us, vs)) / span
    f = (lambda u: 10 ** (mv + k * (u - mu))) if log else (lambda u: mv + k * (u - mu))
    return f, res


def axis(words, ticks, axis_name, box, plot_box, force_log, cal):
    if cal:
        pairs = [(float(a), float(b)) for a, b in (p.split(":") for p in cal.split(","))]
        log = force_log if force_log is not None else False
        f, r = fit(pairs, log)
        return f, r, log, pairs, "manual"
    nums = []
    for w in words:
        v, is_pow = value(w["t"])
        if v is None:
            continue
        cx = (w["x0"] + w["x1"]) / 2
        cy = w["y"] - 0.33 * w["size"]
        if not (box[0] - 40 <= cx <= box[2] + 5 and box[1] - 5 <= cy <= box[3] + 25):
            continue
        nums.append((cx, cy, v, is_pow, w))
    groups = defaultdict(list)
    if axis_name == "x":       # labels on one row below the plot
        for n in nums:
            groups[round(n[1] / 3)].append(n)
        cand = [g for g in groups.values() if len(g) >= 3 and min(n[1] for n in g) > plot_box[3] - 2
                and min(n[0] for n in g) < plot_box[2] + 10 and max(n[0] for n in g) > plot_box[0] - 10]
        cand.sort(key=lambda g: (-len(g), min(n[1] for n in g)))
    else:                      # labels in one column left of the plot, right-aligned
        for n in nums:
            groups[round(n[4]["x1"] / 4)].append(n)
        span = plot_box[3] - plot_box[1]
        for k in list(groups):
            groups[k] = [n for n in groups[k] if plot_box[1] - 0.25 * span - 8 <= n[1] <= plot_box[3] + 0.25 * span + 8]
        cand = [g for g in groups.values() if len(g) >= 3 and max(n[4]["x1"] for n in g) < plot_box[0] + 2]
        cand.sort(key=lambda g: (-len(g), -max(n[4]["x1"] for n in g)))
    if not cand:
        return None, None, None, [], "no tick labels found"
    g = cand[0]
    pairs = []
    for cx, cy, v, is_pow, w in g:
        u = cx if axis_name == "x" else cy
        near = [t for t in ticks if abs(t - u) < 4]
        pairs.append((min(near, key=lambda t: abs(t - u)) if near else u, v))
    pairs.sort()
    any_pow = any(n[3] for n in g)
    if force_log is not None:
        log = force_log
    elif any_pow:
        log = True
    else:
        def robust(lg):
            r0 = fit(pairs, lg)[1]
            return min([r0] + [fit(pairs[:i] + pairs[i + 1:], lg)[1] for i in range(len(pairs))]) if len(pairs) >= 4 else r0
        lin_r = robust(False)
        log_r = robust(True) if all(v > 0 for _, v in pairs) else 1e9
        log = log_r < lin_r * 0.5
    f, r = fit(pairs, log)
    if r > 0.01 and len(pairs) >= 4:            # one stray label (another panel, a legend number): drop it
        best = min((fit(pairs[:i] + pairs[i + 1:], log)[1], i) for i in range(len(pairs)))
        if best[0] < 0.01:
            dropped = pairs[best[1]]
            pairs = pairs[:best[1]] + pairs[best[1] + 1:]
            f, r = fit(pairs, log)
            return f, r, log, pairs, f"tick labels, dropped stray label {dropped[1]}"
    return f, r, log, pairs, "tick labels" + (" snapped to ticks" if ticks else "")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("pdf"); ap.add_argument("page", type=int)
    ap.add_argument("--bbox"); ap.add_argument("--out")
    ap.add_argument("--lines", action="store_true", help="also output long stroked polylines (curves), downsampled")
    ap.add_argument("--emit", help="write Coherence Vault series files: 'S1=T1:us,S3=T2R:us' maps detected series to quantity:unit")
    ap.add_argument("--key", help="citekey, for --emit (files go to data/series/<key>/)")
    ap.add_argument("--fig", help="figure label for --emit, e.g. 'Fig. 5b'")
    ap.add_argument("--xvar", help="x variable and unit for --emit, e.g. freq:GHz (schema/vocab.yaml x_variables)")
    ap.add_argument("--device", default="D1", help="device id for --emit")
    ap.add_argument("--first-id", type=int, default=1, help="first series number for --emit (S<n>)")
    ap.add_argument("--min", type=float, default=1.2, help="smallest marker size in pt")
    ap.add_argument("--max", type=float, default=9.0, help="largest marker size in pt")
    for a in ("x", "y"):
        ap.add_argument(f"--{a}log", dest=f"{a}log", action="store_const", const=True)
        ap.add_argument(f"--{a}lin", dest=f"{a}log", action="store_const", const=False)
        ap.add_argument(f"--{a}cal")
    o = ap.parse_args()
    root = trace(o.pdf, o.page)
    box = tuple(float(v) for v in o.bbox.split(",")) if o.bbox else (0, 0, 1e5, 1e5)
    inside = lambda p, b=box: b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3]

    markers, curves, xt, yt, frame_lines = [], [], [], [], []
    for kind, col, pts, nseg, closed, lw in paths(root):
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        w, h = max(xs) - min(xs), max(ys) - min(ys)
        c = ((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2)
        if not inside(c):
            continue
        if kind == "stroke" and nseg <= 2 and len(pts) == 2:            # straight segment: tick or axis line
            if w < 0.3 and 1.0 < h < 8:
                xt.append(c[0])
            elif h < 0.3 and 1.0 < w < 8:
                yt.append(c[1])
            elif (w > 40 and h < 0.3) or (h > 40 and w < 0.3):
                frame_lines.append((min(xs), min(ys), max(xs), max(ys)))
            continue
        size = max(w, h) + (lw if kind == "stroke" else 0)
        if o.min <= size <= o.max and 0.35 < (w + 1e-6) / (h + 1e-6) < 2.8 and nseg <= 40 and (closed or kind == "fill" or nseg >= 3):
            shape = "round" if any(True for _ in []) else ("poly" if nseg <= 6 else "round")
            markers.append({"c": c, "col": col, "size": round(size, 1), "kind": kind, "shape": shape})
        elif kind == "stroke" and len(pts) >= 8 and max(w, h) > 15:
            curves.append((col, pts))

    # plot area: the axis frame if drawn, else the hull of the markers
    if markers:
        pb = (min(m["c"][0] for m in markers), min(m["c"][1] for m in markers), max(m["c"][0] for m in markers), max(m["c"][1] for m in markers))
    elif frame_lines:
        pb = (min(l[0] for l in frame_lines), min(l[1] for l in frame_lines), max(l[2] for l in frame_lines), max(l[3] for l in frame_lines))
    else:
        sys.exit("no markers found in this box; try --min/--max, a different --bbox, or --lines for curves")
    words = glyph_words(root)
    fx, rx, xlog, xpairs, xhow = axis(words, xt, "x", box, pb, o.xlog, o.xcal)
    fy, ry, ylog, ypairs, yhow = axis(words, yt, "y", box, pb, o.ylog, o.ycal)

    # series: colour + marker size (+ fill/stroke), merging duplicates drawn on top of each other (face + edge)
    series = defaultdict(list)
    for m in markers:
        key = f"{m['col']}_{m['size']}_{m['kind']}"
        if not any(math.dist(m["c"], q["c"]) < 0.35 for q in series[key]):
            series[key].append(m)
    # an edge drawn over a face of another colour is one marker: keep the series with more points at a shared centre
    keys = sorted(series, key=lambda k: -len(series[k]))
    for i, k in enumerate(keys):
        for k2 in keys[i + 1:]:
            series[k2] = [m for m in series[k2] if not any(math.dist(m["c"], q["c"]) < 0.5 for q in series[k])]
    series = {k: v for k, v in series.items() if v}

    # legend: a marker with a word right next to it (within 2 sizes, same height) and alone in its series row
    def legendish(m):
        return any(0 < w["x0"] - m["c"][0] < 3 * m["size"] + 6 and abs((w["y"] - 0.33 * w["size"]) - m["c"][1]) < 0.8 * w["size"]
                   and re.search(r"[A-Za-z]", w["t"]) for w in words)

    out = o.out or os.path.splitext(o.pdf)[0] + f"_p{o.page}_vec"
    print(f"# {o.pdf} page {o.page} bbox {box if o.bbox else 'whole page'}; plot area {tuple(round(v, 1) for v in pb)}")
    for name, f, r, log, pairs, how in (("x", fx, rx, xlog, xpairs, xhow), ("y", fy, ry, ylog, ypairs, yhow)):
        if f is None:
            print(f"# {name} axis: NOT CALIBRATED ({how}); pass --{name}cal 'pt:val,pt:val'")
        else:
            flag = "  CHECK" if r > 0.01 else ""
            print(f"# {name} axis: {'log' if log else 'linear'} from {how}, {len(pairs)} labels "
                  f"{[v for _, v in pairs]}, residual {r:.4f} of span{flag}")
    rows = []
    with open(out + ".csv", "w") as fh:
        fh.write("series,x,y,x_pt,y_pt,marker,legend_suspect\n")
        for sid, (k, ms) in enumerate(sorted(series.items(), key=lambda kv: -len(kv[1])), 1):
            col, size, kind = k.split("_")
            ms.sort(key=lambda m: m["c"][0])
            pts = [(fx(m["c"][0]) if fx else float("nan"), fy(m["c"][1]) if fy else float("nan"), m) for m in ms]
            leg = sum(legendish(m) for m in ms)
            for x, y, m in pts:
                fh.write(f"S{sid},{x:.6g},{y:.6g},{m['c'][0]:.2f},{m['c'][1]:.2f},{col} {size}pt {kind},{int(legendish(m))}\n")
            xs = [p[0] for p in pts if not legendish(p[2])]; ys = [p[1] for p in pts if not legendish(p[2])]
            rng = f"x {min(xs):.4g}..{max(xs):.4g}, y {min(ys):.4g}..{max(ys):.4g}" if xs else "only legend markers"
            print(f"S{sid}\t{col} {size}pt {kind}\t{len(ms)} points{f' ({leg} look like legend entries)' if leg else ''}\t{rng}")
            rows.append((sid, col, ms))
        if o.lines:
            for j, (col, pts) in enumerate(curves, 1):
                step = max(1, len(pts) // 60)
                for p in pts[::step]:
                    fh.write(f"L{j},{fx(p[0]) if fx else float('nan'):.6g},{fy(p[1]) if fy else float('nan'):.6g},{p[0]:.2f},{p[1]:.2f},{col} line,0\n")
            print(f"{len(curves)} curves written as L1..L{len(curves)} (downsampled to about 60 points each)")
    # overlay for review: the rendered panel with each detected point circled in its series colour
    vb = box if o.bbox else (pb[0] - 50, pb[1] - 30, pb[2] + 20, pb[3] + 40)
    dpi = 110; s = dpi / 72
    png = out + "_bg"
    subprocess.run(["pdftoppm", "-f", str(o.page), "-l", str(o.page), "-r", str(dpi), "-x", str(int(vb[0] * s)), "-y", str(int(vb[1] * s)),
                    "-W", str(int((vb[2] - vb[0]) * s)), "-H", str(int((vb[3] - vb[1]) * s)), "-png", "-singlefile", o.pdf, png], check=True)
    b64 = base64.b64encode(open(png + ".png", "rb").read()).decode()
    os.remove(png + ".png")
    W, H = vb[2] - vb[0], vb[3] - vb[1]
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]} {vb[1]} {W} {H}" width="{W * 2}" height="{H * 2}">',
           f'<image href="data:image/png;base64,{b64}" x="{vb[0]}" y="{vb[1]}" width="{W}" height="{H}"/>']
    for sid, col, ms in rows:
        for m in ms:
            svg.append(f'<circle cx="{m["c"][0]:.2f}" cy="{m["c"][1]:.2f}" r="{m["size"] / 2 + 1.2:.2f}" fill="none" stroke="magenta" stroke-width="0.4"/>')
        if ms:
            svg.append(f'<text x="{ms[0]["c"][0] + 3:.1f}" y="{ms[0]["c"][1] - 3:.1f}" font-size="5" fill="magenta">S{sid}</text>')
    for u, v in xpairs:
        svg.append(f'<line x1="{u:.2f}" y1="{pb[3]:.2f}" x2="{u:.2f}" y2="{pb[3] + 4:.2f}" stroke="cyan" stroke-width="0.6"/>')
    for u, v in ypairs:
        svg.append(f'<line x1="{pb[0] - 4:.2f}" y1="{u:.2f}" x2="{pb[0]:.2f}" y2="{u:.2f}" stroke="cyan" stroke-width="0.6"/>')
    svg.append("</svg>")
    open(out + ".svg", "w").write("\n".join(svg))
    print(f"wrote {out}.csv and {out}.svg (points circled in magenta, calibration ticks in cyan)")
    if o.emit:
        if not (o.key and o.fig and o.xvar and fx and fy):
            sys.exit("--emit needs --key, --fig, --xvar and both axes calibrated")
        xv, xu = o.xvar.split(":")
        d = os.path.join("data", "series", o.key); os.makedirs(d, exist_ok=True)
        cmd = "scripts/digitize/vecplot.py " + " ".join(a for a in sys.argv[1:] if True)
        by = {f"S{sid}": ms for sid, col, ms in rows}
        print("# YAML for the record's series list (check against the overlay, then paste):")
        for n, pair in enumerate(o.emit.split(","), o.first_id):
            src, qu = pair.split("="); q, u = qu.split(":")
            pts = sorted((fx(m["c"][0]), fy(m["c"][1])) for m in by[src] if not legendish(m))
            fn = f"S{n}.csv"
            with open(os.path.join(d, fn), "w") as fh:
                fh.write("x,value\n" + "".join(f"{x:.4g},{y:.4g}\n" for x, y in pts))
            print(f"""  - id: S{n}
    device: {o.device}
    kind: sweep
    quantity: {q}
    unit: {u}
    x: {{variable: {xv}, unit: {xu}}}
    columns: [x, value]
    points_file: {fn}
    method: digitized
    digitization: {{figure: {o.fig}, tool: "{cmd}", page: {o.page}}}
    data_location: {o.fig}
    notes: {len(pts)} markers read from the PDF vector drawing (series {src}, colour {rows[int(src[1:]) - 1][1]}); axes calibrated from tick labels.""")


if __name__ == "__main__":
    main()

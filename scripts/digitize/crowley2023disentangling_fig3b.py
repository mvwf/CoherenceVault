"""Digitize Crowley 2023 Fig. 3(b), QTLS,0 vs surface participation ratio, from the vector drawing.

The figure is vector graphics flattened into fragments, so markers are read geometrically. Every
circular-arc Bezier segment fixes its circle's centre (intersection of the normals at its two ends).
Arcs with the marker face radius (about 1.6 pt) or edge radius (about 2.4 pt) are clustered by centre,
and each cluster is labelled by majority vote of its fragment colours against the legend colours.
Axes are calibrated from the major tick marks in the same drawing stream.

Usage:  mutool trace crowley_vor.pdf 5 > p5.xml
        python -I scripts/digitize/crowley2023disentangling_fig3b.py p5.xml
"""
import math
import sys
from collections import Counter
from xml.etree import ElementTree as ET

FRAME = (224.71, 50.99, 546.03, 288.88)        # main axes, page points, y down
INSET = (423.97, 183.07, 531.08, 262.37)       # inset axes (duplicates of low-SPR points)
LEGEND = (224.7, 50.9, 305.0, 106.0)           # legend box including its lettering
X_TICKS = {314.30: -3.0, 532.35: -4.0}         # log10(SPR), the axis runs from high to low SPR
Y_TICKS = {278.66: 5.0, 175.04: 6.0, 71.41: 7.0}   # log10(QTLS,0)
LEGEND_COLOURS = {                             # face and edge colour of each legend marker
    "boe": [(0.2, 0.443, 0.678), (0.039, 0.325, 0.616)],
    "long_boe": [(0.6, 0.757, 0.835), (0.522, 0.714, 0.808)],
    "native": [(1.0, 0.6, 0.239), (1.0, 0.514, 0.094)],
    "triacid": [(0.302, 0.631, 0.302), (0.169, 0.565, 0.169)],
}
# Overlapping markers whose colour vote was checked against a 1200 dpi render. The vote is overridden
# only where the render shows it wrong.
OVERRIDES = {(383.00, 167.45): "long_boe",
             # Pair drawn 0.25 pt apart. The 2400 dpi render shows a BOE crescent above a Long BOE marker,
             # and the Long BOE marker on top tints the arcs of the BOE one.
             (531.43, 111.02): "boe", (531.43, 111.27): "long_boe"}


def paths(xml_path):
    for el in ET.parse(xml_path).getroot().iter("fill_path"):
        a, b, c, d, e, f = map(float, el.get("transform").split())
        T = lambda x, y: (a * x + c * y + e, b * x + d * y + f)
        col = tuple(float(v) for v in el.get("color", "").split())
        cur = None
        for s in el:
            if s.tag in ("moveto", "lineto"):
                cur = T(float(s.get("x")), float(s.get("y")))
            elif s.tag == "curveto":
                p1, p2, p3 = (T(float(s.get(f"x{i}")), float(s.get(f"y{i}"))) for i in (1, 2, 3))
                yield col, (cur, p1, p2, p3)
                cur = p3


def arc_centre(p0, p1, p2, p3):
    t0, t1 = (p1[0] - p0[0], p1[1] - p0[1]), (p3[0] - p2[0], p3[1] - p2[1])
    if math.hypot(*t0) < 1e-6 or math.hypot(*t1) < 1e-6:
        return None
    n0, n1 = (-t0[1], t0[0]), (-t1[1], t1[0])
    det = -n0[0] * n1[1] + n0[1] * n1[0]
    if abs(det) < 1e-9:
        return None
    s = ((p3[0] - p0[0]) * -n1[1] + (p3[1] - p0[1]) * n1[0]) / det
    c = (p0[0] + s * n0[0], p0[1] + s * n0[1])
    r0, r3 = math.dist(c, p0), math.dist(c, p3)
    return (c, (r0 + r3) / 2) if abs(r0 - r3) <= 0.02 * max(r0, 1e-9) else None


def inside(p, box):
    return box[0] <= p[0] <= box[2] and box[1] <= p[1] <= box[3]


def colour_class(col):
    if not col or min(col) > 0.95:
        return None
    dist, k = min((math.dist(col, rc), k) for k, rcs in LEGEND_COLOURS.items() for rc in rcs)
    return k if dist < 0.12 else "other"


def split_coincident(cl):
    """Split a cluster that holds two nearly coincident circles.

    Arc centres of one circle scatter by about 0.02 pt (coordinates are rounded in the PDF). A second
    dense mode more than 0.045 pt away with 30 or more arcs is a second marker drawn almost on top of
    the first. Smaller secondary modes (8 to 15 arcs) are short-arc jitter and stay merged.
    """
    arcs = cl["arcs"]
    dens = sorted(((sum(math.dist(c, c2) <= 0.025 for c2, _ in arcs), c) for c, _ in arcs), reverse=True)
    modes = []
    for n, c in dens:
        if n >= 30 and all(math.dist(c, m) > 0.045 for m in modes):
            modes.append(c)
    if len(modes) < 2:
        return [cl]
    parts = [{"c": m, "cols": [], "arcs": [], "split": True} for m in modes]
    for c, col in arcs:
        part = min(parts, key=lambda q: math.dist(q["c"], c))
        part["arcs"].append((c, col)); part["cols"].append(col)
    for q in parts:
        q["c"] = (sum(c[0] for c, _ in q["arcs"]) / len(q["arcs"]), sum(c[1] for c, _ in q["arcs"]) / len(q["arcs"]))
    return parts


def fit(ticks):
    (u0, v0), (u1, v1) = sorted(ticks.items())[0], sorted(ticks.items())[-1]
    k = (v1 - v0) / (u1 - u0)
    resid = max(abs(v0 + k * (u - u0) - v) for u, v in ticks.items())
    return (lambda u: v0 + k * (u - u0)), resid


def main(xml_path):
    arcs = []
    for col, seg in paths(xml_path):
        res = arc_centre(*seg)
        if res and (1.5 < res[1] < 1.7 or 2.25 < res[1] < 2.5) and inside(res[0], FRAME) \
                and not inside(res[0], INSET) and not inside(res[0], LEGEND):
            arcs.append((res[0], col))
    arcs.sort(key=lambda a: a[0][0])
    clusters = []
    for c, col in arcs:
        cl = next((k for k in clusters if math.dist(k["c"], c) < 0.25), None)
        if cl is None:
            cl = {"c": c, "cols": [], "arcs": []}
            clusters.append(cl)
        n = len(cl["arcs"]) + 1
        cl["c"] = ((cl["c"][0] * (n - 1) + c[0]) / n, (cl["c"][1] * (n - 1) + c[1]) / n)
        cl["cols"].append(col)
        cl["arcs"].append((c, col))
    # Markers have 36 or more arcs. Clusters of one or two arcs sit 0.65-0.9 pt from a marker and are
    # clipping fragments of it, not hidden markers.
    markers = [cl for cl in clusters if len(cl["cols"]) >= 30]
    markers = [m for cl in markers for m in split_coincident(cl)]
    xs, xres = fit(X_TICKS)
    ys, yres = fit(Y_TICKS)
    print(f"# {len(markers)} markers; x residual {xres:.4f} dec, y residual {yres:.4f} dec")
    rows = []
    for cl in markers:
        x, y = cl["c"]
        votes = Counter(colour_class(c) for c in cl["cols"])
        votes.pop(None, None)
        votes.pop("other", None)
        cls = votes.most_common(1)[0][0]
        key = (round(x, 2), round(y, 2))
        over = next((v for k, v in OVERRIDES.items() if math.dist(k, key) < 0.05), None)
        rows.append((10 ** xs(x), 10 ** ys(y), over or cls, x, y, dict(votes), over is not None, cl.get("split", False)))
    rows.sort(key=lambda r: (-float(f"{r[0]:.4g}"), -r[1]))   # same rounding as the stored p_MS
    for spr, q, cls, x, y, votes, over, split in rows:
        print(f"{spr:.4g}\t{q:.4g}\t{cls}\t{x:.2f}\t{y:.2f}\t{votes}{'  OVERRIDE' if over else ''}{'  SPLIT' if split else ''}")


if __name__ == "__main__":
    main(sys.argv[1])

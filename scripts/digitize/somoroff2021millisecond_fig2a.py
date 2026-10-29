"""Digitize Somoroff 2021 Fig. 2(a): T1 (blue squares) and T2* (red diamonds) vs loop index.
x positions are fixed by the loop index. y is found by matching an outline template at each index."""
import sys
import numpy as np
from PIL import Image

im = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)[:440]
r, g, b = im[..., 0], im[..., 1], im[..., 2]
blue = (b > 150) & (r < 120) & (g < 120)
red = (r > 170) & (g < 110) & (b < 110)
dark = (r < 90) & (g < 90) & (b < 90)
gray = (abs(r - g) < 12) & (abs(g - b) < 12) & (r > 195) & (r < 235)

# Axis calibration from the black tick marks on the frame. Left frame = column with the longest dark run.
H, W = dark.shape
xl = max(range(W // 4), key=lambda x: dark[:, x].sum())
yb = max(range(H // 2, H), key=lambda y: dark[y, :].sum())
yt = [y for y in range(H) if dark[y, xl - 12:xl - 2].sum() >= 7]          # left ticks point outward
xt = [x for x in range(xl + 3, W) if dark[yb + 3:yb + 12, x].sum() >= 7]    # bottom ticks point outward
def groups(v):
    out, cur = [], [v[0]]
    for a in v[1:]:
        if a - cur[-1] <= 2: cur.append(a)
        else: out.append(np.mean(cur)); cur = [a]
    return out + [np.mean(cur)]
yt, xt = groups(yt), groups(xt)
print("frame x", xl, "y", yb, "| y ticks", [round(v, 1) for v in yt], "| x ticks", [round(v, 1) for v in xt])
yvals = [2.0, 1.5, 1.0, 0.5][:len(yt)]
ay, by = np.polyfit(yt, yvals, 1)
ax, bx = np.polyfit(xt, [0, 10, 20, 30, 40, 50][:len(xt)], 1)
print(f"y: ms = {ay:.6f} px + {by:.4f}  resid {np.abs(np.polyval([ay, by], yt) - yvals).max():.4f} ms")
print(f"x: index = {ax:.6f} px + {bx:.4f}  resid {np.abs(np.polyval([ax, bx], xt) - np.arange(len(xt)) * 10).max():.3f}")

def outline(shape, s):
    """Pixel offsets (dy, dx) of a hollow square or diamond of half-size s."""
    pts = set()
    for t in range(-s, s + 1):
        if shape == "square":
            pts |= {(-s, t), (s, t), (t, -s), (t, s)}
        else:
            k = s - abs(t)
            pts |= {(t, k), (t, -k)}
    return np.array(sorted(pts))

def best_y(mask, x0, shape, s):
    off = outline(shape, s)
    # Exclude the central column, where the error bar runs, so the bar does not drag the match.
    off = off[np.abs(off[:, 1]) > 2]
    best = (-1, None)
    for y in range(s + 1, H - s - 1):
        ys, xs = y + off[:, 0], x0 + off[:, 1]
        ok = (xs >= 0) & (xs < W)
        # tolerate one-pixel line width by OR-ing a 3-row neighbourhood
        sc = (mask[ys[ok], xs[ok]] | mask[ys[ok] - 1, xs[ok]] | mask[ys[ok] + 1, xs[ok]]).mean()
        if sc > best[0]:
            best = (sc, y)
    return best

xs_idx = {i: int(round((i - bx) / ax)) for i in range(1, 49)}
for shape, mask, name in (("square", blue, "T1"), ("diamond", red, "T2R")):
    # choose the half-size that gives the highest mean match score
    sizes = range(8, 20)
    scores = {s: np.mean([best_y(mask, xs_idx[i], shape, s)[0] for i in range(1, 49, 4)]) for s in sizes}
    s = max(scores, key=scores.get)
    print(f"{name}: template {shape} half-size {s} px, mean score {scores[s]:.2f}")
    for i in range(1, 49):
        sc, y = best_y(mask, xs_idx[i], shape, s)
        print(f"  {name} {i:2d} px_y {y:4d} score {sc:.2f} value {np.polyval([ay, by], y):.3f} ms")

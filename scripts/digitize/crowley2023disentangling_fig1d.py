"""Digitize Crowley 2023 Fig. 1(d) from a 600 dpi crop: locate axis ticks and dark-purple marker centroids."""
import sys
import numpy as np
from PIL import Image

img = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)
H, W, _ = img.shape
r, g, b = img[..., 0], img[..., 1], img[..., 2]
black = (r < 60) & (g < 60) & (b < 60)

# Frame: the left axis is the column with the longest black run, the bottom axis the row with the longest run.
col_counts = black.sum(axis=0)
row_counts = black.sum(axis=1)
left = [x for x in range(W // 3) if col_counts[x] > 0.6 * H]
bottom = [y for y in range(H // 2, H) if row_counts[y] > 0.6 * W]
xl, yb = max(left), min(bottom)
print("left axis cols", min(left), max(left), "bottom axis rows", min(bottom), max(bottom))

# Ticks point inward. Bottom ticks: black columns just above the bottom axis. Left ticks: black rows right of the left axis.
def runs(mask1d):
    out, start = [], None
    for i, v in enumerate(list(mask1d) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i - 1)); start = None
    return out

def tick_len_x(x):
    n = 0
    while yb - 1 - n >= 0 and black[yb - 1 - n, x]:
        n += 1
    return n

def tick_len_y(y):
    n = 0
    while xl + 1 + n < W and black[y, xl + 1 + n]:
        n += 1
    return n

xt = [(a, b_, max(tick_len_x(x) for x in range(a, b_ + 1))) for a, b_ in runs(black[yb - 6, xl + 5:]) ]
xt = [((a + b_) / 2 + xl + 5, L) for a, b_, L in [(a, b_, max(tick_len_x(x + xl + 5) for x in range(a, b_ + 1))) for a, b_, _ in xt]]
yt = [((a + b_) / 2, max(tick_len_y(y) for y in range(a, b_ + 1))) for a, b_ in runs(black[:yb - 3, xl + 6])]
print("bottom ticks (px, length):", [(round(p, 1), L) for p, L in xt])
print("left ticks (px, length):", [(round(p, 1), L) for p, L in yt])

# Markers: dark purple, distinct from the light-purple fit line.
dark = (r > 80) & (r < 150) & (g < 90) & (b > 110) & (b < 200)
from collections import deque
seen = np.zeros_like(dark)
pts = []
for y0 in range(H):
    for x0 in range(W):
        if dark[y0, x0] and not seen[y0, x0]:
            q = deque([(y0, x0)]); seen[y0, x0] = True; pix = []
            while q:
                y, x = q.popleft(); pix.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < H and 0 <= xx < W and dark[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True; q.append((yy, xx))
            if len(pix) > 300:
                a = np.array(pix)
                # Use only the disc: rows whose dark width is not the thin error bar dominate, so take the
                # column centroid over all pixels and the row centroid as well. Error bars are symmetric.
                pts.append((a[:, 1].mean(), a[:, 0].mean(), len(pix)))
pts.sort()
print("markers (px_x, px_y, npix):")
for p in pts:
    print(f"  {p[0]:.1f} {p[1]:.1f} {p[2]}")

# ---- refine each marker with a circle fit to disc edge pixels that border white background
white = (r > 235) & (g > 235) & (b > 235)
lab = np.zeros((H, W), int)
seen = np.zeros_like(dark); k = 0
for y0 in range(H):
    for x0 in range(W):
        if dark[y0, x0] and not seen[y0, x0]:
            k += 1; q = deque([(y0, x0)]); seen[y0, x0] = True
            while q:
                y, x = q.popleft(); lab[y, x] = k
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < H and 0 <= xx < W and dark[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True; q.append((yy, xx))

# Tick calibration: x linear in log10, y linear in log10 using every left tick except the frame edges.
xm = np.array([238.0, 481.0, 723.5]); xv = np.array([-1.0, 2.0, 5.0])
ax_, bx_ = np.polyfit(xm, xv, 1)
ym = np.array([84.0, 163.0, 265.0, 408.0, 653.0, 690.0, 732.0, 779.0, 833.5])
yv = np.log10([5, 4, 3, 2, 1, 0.9, 0.8, 0.7, 0.6]) + 7
ay_, by_ = np.polyfit(ym, yv, 1)
print(f"x calib: log10(n) = {ax_:.6f} px + {bx_:.4f}, residual max {np.abs(np.polyval([ax_, bx_], xm) - xv).max():.4f} dec")
print(f"y calib: log10(Q) = {ay_:.6f} px + {by_:.4f}, residual max {np.abs(np.polyval([ay_, by_], ym) - yv).max():.4f} dec")

print("px_x_centroid px_x_circle px_y_centroid px_y_circle radius  n_bar  Qint")
for i in range(1, k + 1):
    a = np.argwhere(lab == i)
    if len(a) < 300:
        continue
    ys, xs = a[:, 0], a[:, 1]
    heights = {x: (xs == x).sum() for x in set(xs)}
    bar = np.median([heights[x] for x in (xs.min(), xs.min() + 1, xs.max() - 1, xs.max())])
    disc_cols = [x for x, h in heights.items() if h > bar + 4]
    edge = []
    for y, x in a:
        if min(disc_cols) <= x <= max(disc_cols) and heights[x] > bar + 4:
            if any(white[y + dy, x + dx] for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= y + dy < H and 0 <= x + dx < W):
                edge.append((x, y))
    e = np.array(edge, float)
    A = np.c_[2 * e[:, 0], 2 * e[:, 1], np.ones(len(e))]
    cx, cy, c = np.linalg.lstsq(A, (e ** 2).sum(1), rcond=None)[0]
    rad = np.sqrt(c + cx ** 2 + cy ** 2)
    n = 10 ** np.polyval([ax_, bx_], cx); Q = 10 ** np.polyval([ay_, by_], cy)
    print(f"{xs.mean():8.1f} {cx:8.1f} {ys.mean():8.1f} {cy:8.1f} {rad:6.1f}  {n:.3g}  {Q:.3g}")

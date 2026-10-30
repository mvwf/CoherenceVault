"""Digitize Yang 2026 Fig. 1(a): T1 of qubit 1 (dataset 3) against time over 72 hours, and count the
bars of the histogram in Fig. 1(c) as an independent check of the number of points.

Markers are filled orange circles, dark orange inside the shaded excursion. Error bars are a pale
orange and are left out by colour. Touching markers are split by area, using the median area of an
isolated marker, and k-means on the blob's pixels. Prints CSV (time_h, T1_us, n_in_blob) on stdout and
the calibration and checks on stderr.

  pdfimages -png -f 2 -l 2 yang_arxiv_v1.pdf im      # im-000.png, 2101 x 581 px
  python -I scripts/digitize/yang2026real_fig1a.py im-000.png > fig1a.csv
"""
import sys
from collections import deque

import numpy as np
from PIL import Image

im = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
H, W = r.shape
dark = (r < 80) & (g < 80) & (b < 80)
orange = (r >= 212) & (g >= 105) & (g <= 150) & (b <= 90)
deep = (r >= 145) & (r <= 185) & (g >= 60) & (g <= 100) & (b <= 45)
log = lambda *a: print(*a, file=sys.stderr)

# Frame of panel (a): its left edge is the longest dark column in the left quarter, its bottom edge the
# longest dark row in the lower half (restricted to panel (a), which ends before x = 1500).
PA = 1500
xl = max(range(W // 4), key=lambda x: dark[:, x].sum())
yb = max(range(H // 2, H), key=lambda y: dark[y, :PA].sum())
xr = max(range(xl + 500, PA), key=lambda x: dark[:yb, x].sum())
yt_ = min(range(H // 2), key=lambda y: -dark[y, xl:xr].sum())


def groups(v):
    out, cur = [], [v[0]]
    for a in v[1:]:
        if a - cur[-1] <= 2:
            cur.append(a)
        else:
            out.append(float(np.mean(cur)))
            cur = [a]
    return out + [float(np.mean(cur))]


def run_len(line):
    n = 0
    for v in line:
        if not v:
            break
        n += 1
    return n


# Ticks point inward. Major ticks are the longer ones.
# Count tick pixels a few pixels away from the frame line, whose thickness varies.
ylen = {y: int(dark[y, xl + 4:xl + 30].sum()) for y in range(yt_ + 6, yb - 5)}
xlen = {x: int(dark[yb - 14:yb, x].sum()) for x in range(xl + 6, xr - 5)}
ymaj = groups([y for y, n in ylen.items() if n >= 10])
xmaj = groups([x for x, n in xlen.items() if n >= 9])
log("frame", xl, xr, yt_, yb, "| y major ticks", [round(v, 1) for v in ymaj], "| x major ticks", [round(v, 1) for v in xmaj])
# The panel label "(a)" also has long dark rows next to the frame, so keep the four ticks at the bottom,
# which must be evenly spaced (1000, 800, 600, 400 us).
ymaj = ymaj[-4:]
assert np.ptp(np.diff(ymaj)) <= 2, ymaj
yv = [1000, 800, 600, 400]
xv = [10 * i for i in range(len(xmaj))]
ay, by = np.polyfit(ymaj, yv, 1)
ax, bx = np.polyfit(xmaj, xv, 1)
log(f"y: us = {ay:.5f} px + {by:.2f}, max resid {np.abs(np.polyval([ay, by], ymaj) - yv).max():.2f} us")
log(f"x: h = {ax:.6f} px + {bx:.4f}, max resid {np.abs(np.polyval([ax, bx], xmaj) - xv).max():.4f} h")

# Connected components of marker pixels inside the frame.
mask = (orange | deep)
mask[:, :xl + 3] = mask[:, xr - 2:] = False
mask[:yt_ + 3] = mask[yb - 2:] = False
seen = np.zeros_like(mask)
blobs = []
for y0, x0 in zip(*np.nonzero(mask)):
    if seen[y0, x0]:
        continue
    q, pix = deque([(y0, x0)]), []
    seen[y0, x0] = True
    while q:
        y, x = q.popleft()
        pix.append((y, x))
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not seen[yy, xx]:
                seen[yy, xx] = True
                q.append((yy, xx))
    blobs.append(np.array(pix, float))
areas = np.array([len(p) for p in blobs])
blobs = [p for p in blobs if len(p) >= 15]           # drop specks where an error bar crosses a marker edge
areas = np.array([len(p) for p in blobs])
a0 = float(np.median(areas))
log(f"{len(blobs)} blobs, single-marker area {a0:.0f} px")


def kmeans(p, k, it=30):
    c = p[np.linspace(0, len(p) - 1, k).astype(int)]
    for _ in range(it):
        lab = np.argmin(((p[:, None] - c[None]) ** 2).sum(-1), 1)
        c = np.array([p[lab == j].mean(0) if (lab == j).any() else c[j] for j in range(k)])
    return c


pts = []
for p in blobs:
    k = max(1, int(round(len(p) / a0)))
    for cy, cx in (kmeans(p, k) if k > 1 else [p.mean(0)]):
        pts.append((np.polyval([ax, bx], cx), np.polyval([ay, by], cy), k))
pts.sort()
log(f"{len(pts)} markers ({sum(1 for t in pts if t[2] > 1)} from split blobs)")

# Check: the histogram of Fig. 1(c) counts the same T1 values. Its bars are adjacent and of equal width,
# so read each bar's top at the centre of a fixed grid of bins and convert heights with the count ticks.
PX0 = 1700
hb = max(range(H // 2, H), key=lambda y: dark[y, PX0:].sum())
hl = PX0 + max(range(60), key=lambda x: dark[hb - 200:hb, PX0 + x].sum())
cy = groups([y for y in range(H // 2 - 40, hb - 5) if dark[y, hl + 4:hl + 22].sum() >= 8])[-2:]
ac, bc = np.polyfit(cy, [40, 20], 1)                  # the two long ticks above the frame are 40 and 20
ht = max(range(H // 2 - 80, int(cy[0])), key=lambda y: dark[y, hl:W - 20].sum())   # top frame of panel (c)
top = [ht + 2 + int(np.nonzero(orange[ht + 2:hb, x])[0].min()) if orange[ht + 2:hb, x].any() else hb
       for x in range(W)]
xs_bar = [x for x in range(hl + 4, W - 20) if top[x] < hb - 1]
x0, x1 = xs_bar[0], xs_bar[-1] + 1
lens = [len(list(grp)) for _, grp in __import__("itertools").groupby(top[x0:x1])]
w = float(np.median([n for n in lens if n >= 8 and n <= 14]))
nb = int(round((x1 - x0) / w))
w = (x1 - x0) / nb
counts = [max(0, int(round(np.polyval([ac, bc], top[int(x0 + (k + 0.5) * w)])))) for k in range(nb)]
log(f"histogram: count ticks {[round(v, 1) for v in cy]}, {nb} bars of {w:.2f} px, counts {counts}, total {sum(counts)}")
log(f"markers found {len(pts)}, histogram total {sum(counts)}")

print("time_h,T1_us,n_in_blob")
for t, v, k in pts:
    print(f"{t:.3f},{v:.1f},{k}")

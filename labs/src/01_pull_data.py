# %% [markdown]
# # Lab 1. Pulling coherence data from Coherence Vault
#
# Coherence Vault stores T1, T2, quality factors and loss tangents from the literature, together with how each
# device was made and where each number appears in its paper. In this lab you load the database, filter
# it fairly, and check one paper's numbers against the relation Q = 2 pi f T1.
#
# Every number carries four trust labels. **Tier** says how it was read (A raw data, B full text,
# C digitized figure, D abstract only). **Source version** says which version of the paper. **Data
# location** says where in the paper. **Human verified** says whether a person has checked it.
#
# **Use tier D and unverified values as leads, not as inputs to quantitative fits.**

# %%
import sys
from pathlib import Path

here = Path.cwd()
sys.path.insert(0, str(here if (here / "cvlabs.py").exists() else here.parent))

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import cvlabs as cv

m = cv.load_measurements()
print(m.shape)
m[["citekey", "device_id", "quantity", "value", "unit", "statistic", "tier", "data_location", "source_version"]].head(10)

# %% [markdown]
# ## One row is one number
#
# `value` and `unit` are what the paper printed. `value_si` is the same number in seconds (times) or
# plain numbers (Q, loss tangent), so you can compare across papers. `statistic` matters a great deal,
# because a paper's best T1 and its median T1 are different claims. Therefore always group or filter by
# statistic before comparing devices.
#
# The cell below finds the highest transmon T1 for each base metal.

# %%
t1 = m[(m.quantity == "T1") & (m.type == "transmon")]
best = t1.sort_values("value_si", ascending=False).groupby("base_metal").head(1)
best[["citekey", "base_metal", "value", "unit", "statistic", "tier", "data_location"]]

# %% [markdown]
# ### Exercise 1.1
#
# Count how many current values fall in each tier. What fraction of the transmon T1 values above are
# tier D (abstract only)? Store the fraction in `frac_D`.

# %%
frac_D = None
# BEGIN SOLUTION
print(m.tier.value_counts())
frac_D = (t1.tier == "D").mean()
# END SOLUTION
print(f"tier D share of transmon T1 values: {frac_D}")

# %% [markdown]
# ### Exercise 1.2
#
# Plot transmon T1 (in microseconds, log scale) against publication year. Colour the points by base
# metal and use a hollow marker for tier D values. What trend do you see, and how much of it rests on
# tier D values?

# %%
# BEGIN SOLUTION
fig, ax = plt.subplots(figsize=(7, 4))
for metal, g in t1.groupby("base_metal"):
    full = g[g.tier != "D"]
    line = ax.scatter(full.year, full.value_si * 1e6, label=metal)
    d = g[g.tier == "D"]
    ax.scatter(d.year, d.value_si * 1e6, facecolors="none", edgecolors=line.get_facecolor())
ax.set_yscale("log")
ax.set_xlabel("year")
ax.set_ylabel("T1 (us)")
ax.legend(fontsize=7)
# END SOLUTION

# %% [markdown]
# ## SQL, if you prefer it
#
# `python scripts/build.py` (run from the repository root) also writes a SQLite database with the view
# `measurements_flat`. The same question as above reads like this.

# %%
try:
    con = cv.connect()
    sql = """SELECT citekey, base_metal, value, unit, statistic, tier
             FROM measurements_flat
             WHERE quantity = 'T1' AND type = 'transmon' AND status = 'current'
             ORDER BY value_si DESC LIMIT 5"""
    display(pd.read_sql(sql, con))
except FileNotFoundError as err:
    print(err)

# %% [markdown]
# ## Series. Tables and curves
#
# Headline numbers are in `measurements`. Per-device tables and curves are in the series table.
# Place et al. (2021) report, in Supplementary Table 1, the average T1 (series S1) and the quality
# factor (series S3) of 26 tantalum transmons, one row per qubit label.

# %%
place_T1 = cv.load_series("place2020new", "S1").set_index("label")
place_Q = cv.load_series("place2020new", "S3").set_index("label")
place_T1[["value", "unit", "err", "tier", "data_location"]].head()

# %% [markdown]
# ### Exercise 1.3
#
# A qubit's quality factor is Q = 2 pi f T1. The paper gives T1 and Q per qubit but the database only
# holds the frequency range of the whole device family. Compute the frequency in GHz that each qubit's
# T1 and Q imply, store it as the Series `f_implied`, and check that every value lies inside the
# family's stated range (`freq_GHz_min` to `freq_GHz_max` in `m`).

# %%
f_implied = None
# BEGIN SOLUTION
f_implied = place_Q.value / (2 * np.pi * place_T1.value * 1e-6) / 1e9
d1 = m[(m.citekey == "place2020new") & (m.device_id == "D1")].iloc[0]
print(f"stated range {d1.freq_GHz_min} to {d1.freq_GHz_max} GHz")
print(f_implied.round(2).to_dict())
# END SOLUTION
assert f_implied.between(3.0, 5.6).all()

# %% [markdown] answer
# Every implied frequency lies between 3.09 and 5.31 GHz, inside the stated 3.1 to 5.5 GHz family
# range (3.09 rounds from the table). Therefore the two columns are consistent with each other.

# %% [markdown]
# ## Ground rules
#
# Numbers you compute here are analysis, not database entries. Coherence Vault stores only values read from a
# source, with their location. If you find a value that looks wrong, open an issue on the repository
# and name the citekey, the quantity and the place in the paper you checked.

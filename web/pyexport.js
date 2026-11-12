// Coherence Vault website: Python scripts and Jupyter notebooks made from the site, and the "Python and notebooks" page.
//
// The published site serves every built table as a plain CSV file (data/csv/, written by scripts/export_web.py), so a
// script can read the data straight from the web with pandas: no account, no clone, nothing but pandas, scipy and
// matplotlib. A comparison or curve on the Analyze page can be exported as a notebook that redoes exactly that
// analysis. The notebook's helper functions do the arithmetic of analyze-engine.js (medians, matched groups,
// bootstrap interval, Mann-Whitney, Spearman, Theil-Sen) with numpy and scipy, so it reproduces the page's numbers. The
// bootstrap runs the page's own seeded generator, so even its interval comes out the same.
"use strict";

const QVPy = (() => {
  // Where the CSV files are. A copy served over the web reads its own; a copy opened from disk reads the public site.
  const dataURL = () => (/^https?:$/.test(location.protocol) ? new URL("data/csv/", location.href.split("#")[0]).href
    : (window.QV_CONFIG?.dataURL || "https://mvwf.github.io/MARQUIS_Q_VAULT/data/csv/"));

  const sig3 = v => String(+Number(v).toPrecision(3));
  // A Python literal of a JS value (strings, numbers, booleans, null, arrays, plain objects).
  const lit = v => {
    if (v == null) return "None";
    if (typeof v === "boolean") return v ? "True" : "False";
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "float('nan')";
    if (Array.isArray(v)) return `[${v.map(lit).join(", ")}]`;
    if (typeof v === "object") return `{${Object.entries(v).map(([k, x]) => `${lit(k)}: ${lit(x)}`).join(", ")}}`;
    return JSON.stringify(String(v));
  };

  // Display units of the Analyze page, as {quantity: [unit, factor from SI]}.
  const displayDict = () => lit(Object.fromEntries(Object.entries(QVCompare.DISPLAY).map(([q, [u, f]]) => [q, [u, f]])));

  // ---------------------------------------------------------------- the cells every notebook starts with
  const setupCell = () => String.raw`# Coherence Vault data, read straight from the website. Every value is the number a paper printed.
# To read local copies instead (for example data/build in a clone of the repository), set CVAULT_DATA to that folder.
import os
import re
import numpy as np
import pandas as pd
from scipy import stats
import matplotlib.pyplot as plt

CVAULT_DATA = os.environ.get("CVAULT_DATA", ${lit(dataURL())})


def cvault_table(name):
    """One Coherence Vault table. Every column is text and a blank is "" (not stated), as on the website."""
    base = CVAULT_DATA if CVAULT_DATA.endswith("/") else CVAULT_DATA + "/"
    return pd.read_csv(base + name + ".csv", dtype=str, keep_default_na=False)


def num(column):
    """Text column to numbers; blanks become NaN."""
    return pd.to_numeric(column, errors="coerce")`;

  const helpersCell = () => String.raw`# The arithmetic of the website's Analyze page (web/analyze-engine.js), with numpy and scipy.
DISPLAY = ${displayDict()}  # quantity: (unit shown, factor from SI)
# Recorded variables that a paper changes on purpose across its own devices (sub-device attributes).
RECORDED = ${lit(Object.keys(EFFECT_VARS))}
LOWER_IS_BETTER = ${lit(QVAnalyze.LOWER_IS_BETTER)}


def per_device(pts, citekey, series_id):
    """The per-device values of one stored table, with a numeric column "value" in the unit shown (column "shown_unit")."""
    t = pts[(pts.citekey == citekey) & (pts.series_id == series_id) & (pts.kind == "per_device")
            & (pts.status == "current") & (pts.value_si != "") & ~pts.qualifier.isin([">", "<"])].copy()  # bounds are not values
    unit, factor = DISPLAY.get(t.quantity.iloc[0], ("", 1)) if len(t) else ("", 1)
    t["value"] = num(t.value_si) * factor
    t["shown_unit"] = unit
    return t[np.isfinite(t.value)]


NUMBER = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$")


def order_levels(levels):
    """"0" (not done) first, then numbers ascending, then text. The first level is the baseline."""
    def key(level):
        if level == "0":
            return (0, 0.0, "")
        if NUMBER.match(level):
            return (1, float(level), "")
        return (2, 0.0, level)
    return sorted(levels, key=key)


def _mulberry32(seed):
    """The website's seeded random numbers in [0, 1), so the bootstrap below draws exactly what the page draws."""
    state = seed & 0xFFFFFFFF

    def rand():
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = ((state ^ (state >> 15)) * (state | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return rand


def bootstrap_ratio(strata, reps=2000, seed=1):
    """95 % bootstrap interval of the median over strata of median(changed) / median(baseline). Each draw resamples
    the strata with replacement (a cluster bootstrap), then each drawn stratum's changed values and then its baseline
    values."""
    rand = _mulberry32(seed)
    pick = lambda xs: [xs[int(rand() * len(xs))] for _ in xs]
    draws = []
    for _ in range(reps):
        drawn = pick(strata)
        r = np.median([np.median(pick(list(b))) / np.median(pick(list(a))) for a, b in drawn])
        if np.isfinite(r):
            draws.append(r)
    return np.percentile(draws, [2.5, 97.5])


def mann_whitney(b, a):
    """Two-sided Mann-Whitney p, exact without ties for up to 50 values, as the website computes it."""
    both = np.concatenate([a, b])
    method = "exact" if len(np.unique(both)) == len(both) and len(both) <= 50 else "asymptotic"
    return stats.mannwhitneyu(b, a, alternative="two-sided", method=method).pvalue


def effect(t, variable, reps=2000, seed=1):
    """Every level of variable against the baseline level, inside one table, as the Analyze page does it.

    control: "only this changes" (no other recorded variable differs), "matched" (the ratio is the median over groups
    of devices that agree on every other recorded variable) or "confounded" (every changed device also differs in
    another recorded way, so the ratio mixes them). evidence: "clear" when the 95 % interval lies on one side of 1,
    "unresolved" when it includes 1, "few" when a level has fewer than 3 values or the interval has no width.
    """
    use = t[t[variable] != ""]
    levels = order_levels(list(use[variable].unique()))
    others = [c for c in RECORDED if c != variable and c in use and use[c].nunique() > 1]
    rows = []
    for level in levels[1:]:
        a = use.loc[use[variable] == levels[0], "value"].to_numpy()
        b = use.loc[use[variable] == level, "value"].to_numpy()
        pooled = np.median(b) / np.median(a)
        groups = [(g.loc[g[variable] == levels[0], "value"].to_numpy(), g.loc[g[variable] == level, "value"].to_numpy())
                  for _, g in use.groupby(others, sort=False)] if others else [(a, b)]
        groups = [(x, y) for x, y in groups if len(x) and len(y)]
        control = "only this changes" if not others else "matched" if groups else "confounded"
        ratio = np.median([np.median(y) / np.median(x) for x, y in groups]) if control == "matched" else pooled
        lo, hi = bootstrap_ratio(groups if control == "matched" else [(a, b)], reps, seed)
        quantity = t.quantity.iloc[0]
        better = (ratio < 1) if quantity in LOWER_IS_BETTER else (ratio > 1)
        rows.append({
            "variable": variable, "baseline": levels[0], "level": level, "n_baseline": len(a), "n_changed": len(b),
            "median_baseline": np.median(a), "median_changed": np.median(b), "ratio": ratio, "pooled_ratio": pooled,
            "ci_low": lo, "ci_high": hi, "mann_whitney_p": mann_whitney(b, a) if control != "matched" else np.nan,
            "control": control, "matched_groups": len(groups) if control == "matched" else 0,
            "also_varies": ", ".join(others),
            "direction": "within 10 %" if abs(np.log(ratio)) < np.log(1.1) else "better" if better else "worse",
            "evidence": "few" if min(len(a), len(b)) < 3 or not hi > lo else "confounded" if control == "confounded"
            else "clear" if lo > 1 or hi < 1 else "unresolved",
        })
    return pd.DataFrame(rows)


def against(t, x, logx=False):
    """A quantity against a design variable inside one table: Spearman rank correlation, and a Theil-Sen line
    of log10(value) against x (or log10 x), which a few outliers cannot tip."""
    s = t[(t[x] != "")].copy()
    s["x"] = num(s[x])
    s = s[(s.value > 0) & (s.x > 0 if logx else np.isfinite(s.x))]
    rho, p = stats.spearmanr(s.x, s.value)
    ts = stats.theilslopes(np.log10(s.value), np.log10(s.x) if logx else s.x)
    span = (np.log10(s.x.max()) - np.log10(s.x.min())) if logx else (s.x.max() - s.x.min())
    return {"n": len(s), "spearman_rho": rho, "spearman_p": p, "slope": ts.slope, "intercept": ts.intercept,
            "factor_across_range": 10 ** (ts.slope * span)}`;

  // ---------------------------------------------------------------- notebooks and scripts
  // cells: [["md", text] | ["code", text]]
  function notebook(cells) {
    const src = t => t.split("\n").map((l, i, a) => (i < a.length - 1 ? l + "\n" : l));
    return JSON.stringify({
      nbformat: 4, nbformat_minor: 4,
      metadata: { kernelspec: { name: "python3", display_name: "Python 3", language: "python" }, language_info: { name: "python" } },
      cells: cells.map(([kind, text]) => kind === "md" ? { cell_type: "markdown", metadata: {}, source: src(text) }
        : { cell_type: "code", metadata: {}, execution_count: null, outputs: [], source: src(text) }),
    }, null, 1);
  }
  // The same cells as a plain script in the "percent" format (# %%), which VS Code, Spyder and Jupytext run cell by
  // cell. The last line of a code cell is printed, as a notebook would show it.
  function script(cells) {
    return cells.map(([kind, text]) => {
      if (kind === "md") return "# %% [markdown]\n" + text.split("\n").map(l => (l ? "# " + l : "#")).join("\n");
      // A last line that is a bare expression (not indented, not a statement, no assignment before its first bracket)
      // is what a notebook would display, so the script prints it.
      const lines = text.split("\n");
      const last = lines[lines.length - 1];
      const head = last.split(/[(\[]/)[0].replace(/[=!<>]=/g, "");
      if (/^[A-Za-z_]/.test(last) && !/^(import|from|def|class|for|while|with|if|elif|else|try|return|print\(|plt\.|fig\.|ax\.)/.test(last) && !head.includes("="))
        lines[lines.length - 1] = `print(${last})`;
      return "# %%\n" + lines.join("\n");
    }).join("\n\n") + "\n";
  }
  const codeOf = cells => cells.filter(c => c[0] === "code").map(c => c[1]).join("\n\n\n") + "\n";

  // Buttons to take some cells away: a notebook, a script, the code on the clipboard, and the code itself.
  function panel(name, cells, { open = false, note } = {}) {
    const pre = h("pre.code.py-code", {}, codeOf(cells));
    return h("div.py-export", {},
      h("div.py-export-bar", {},
        h("span.py-export-title", {}, "Python"),
        h("button.secondary", { type: "button", onclick: () => download(`${name}.ipynb`, notebook(cells), "application/x-ipynb+json") }, "Notebook (.ipynb)"),
        h("button.secondary", { type: "button", onclick: () => download(`${name}.py`, script(cells), "text/x-python") }, "Script (.py)"),
        h("button.secondary", { type: "button", onclick: async () => toast(await copyText(codeOf(cells)) ? "Code copied" : "Copy failed, select the code below instead") }, "Copy code")),
      note ? h("p.small.muted", {}, note) : null,
      h("details", { open }, h("summary", {}, "Show the code"), pre));
  }

  // ---------------------------------------------------------------- recipes
  const intro = title => ["md", `# ${title}\n\nMade by the Coherence Vault website (${location.href.split("#")[0].replace(/[^/]*$/, "")}). ` +
    "Every value comes from a published paper, with its table or figure in `data_location`. Medians, ratios, intervals and tests " +
    "computed below are analysis, not values Coherence Vault stores.\n\nNeeds `pandas`, `numpy`, `scipy` and `matplotlib` " +
    "(`pip install pandas scipy matplotlib`)."];

  // One within-paper comparison of the Analyze page. e: an entry of allEffects() with its strength.
  function effectCells(e, label) {
    const { effect: ef, c, s } = e;
    const unit = QVCompare.displayUnit(e.quantity);
    return [
      intro(`${label.title}`),
      ["md", `${label.definition}\n\nThe website showed: ratio ×${sig3(c.ratio)}` +
        (s.ci ? `, 95 % interval ×${sig3(s.ci.lo)} to ×${sig3(s.ci.hi)}` : "") +
        (s.test ? `, Mann-Whitney p = ${String(+s.test.p.toPrecision(2))}` : "") + `, ${label.control}, evidence: ${s.evidence}.`],
      ["code", setupCell()],
      ["code", helpersCell()],
      ["md", `## The devices\n\nThe per-device ${e.quantity} values of table \`${e.sid}\` in \`${e.key}\` (${e.where}), with the recorded variables.`],
      ["code", `CITEKEY, SERIES, VARIABLE = ${lit(e.key)}, ${lit(e.sid)}, ${lit(e.variable)}\n\npts = cvault_table("cvault_series_points")\n` +
        `t = per_device(pts, CITEKEY, SERIES)\nshown = ["device_id", "label", VARIABLE] + [c for c in RECORDED if c != VARIABLE and t[c].nunique() > 1] + ["value", "data_location"]\n` +
        `print(f"{len(t)} values of {t.quantity.iloc[0]} in {t.shown_unit.iloc[0] or 'plain numbers'}")\nt[shown]`],
      ["md", `## The comparison\n\nEach level of \`${e.variable}\` against the baseline \`${ef.baseline}\`. \`ratio\` is the median of the changed devices over the median of the baseline ` +
        "devices, or, when other recorded variables also change, the median of that ratio over groups of devices that agree on them."],
      ["code", `res = effect(t, VARIABLE)\nres`],
      ["md", "## A picture\n\nEvery device is a dot, the bar is the median of its level."],
      ["code", String.raw`levels = order_levels(list(t.loc[t[VARIABLE] != "", VARIABLE].unique()))
fig, ax = plt.subplots(figsize=(7, 3.5))
rng = np.random.default_rng(0)
for i, level in enumerate(levels):
    v = t.loc[t[VARIABLE] == level, "value"]
    ax.scatter(i + rng.uniform(-0.12, 0.12, len(v)), v, alpha=0.75)
    ax.hlines(np.median(v), i - 0.25, i + 0.25, color="k")
ax.set_xticks(range(len(levels)), levels)
ax.set_xlabel(VARIABLE)
ax.set_ylabel(f"{t.quantity.iloc[0]} ({t.shown_unit.iloc[0]})" if t.shown_unit.iloc[0] else t.quantity.iloc[0])
if t.value.max() / t.value.min() > 30:
    ax.set_yscale("log")
ax.set_title(f"{CITEKEY}, table {SERIES}")
plt.tight_layout()
plt.show()`],
      ["md", "## Try next\n\n- Change `VARIABLE` to another recorded column, or `SERIES` to another table of the same paper (`pts[pts.citekey == CITEKEY].series_id.unique()`).\n" +
        "- `effect(t, VARIABLE, reps=10000)` for a steadier interval.\n- The recipe *Every comparison of one variable* on the website's Python page runs this over every paper."],
    ];
  }

  // A quantity against a design variable, one Theil-Sen line per table. tables: [[citekey, series_id]].
  function curveCells({ quantity, variable, label, logx, tables }) {
    return [
      intro(`${quantity} against ${label}`),
      ["md", `Inside each paper, ${quantity} of every device against ${label}, a number the paper states per device. Spearman's rank correlation says whether ` +
        `${quantity} rises or falls with it, and a Theil-Sen line of log10(${quantity}) against ${logx ? `log10(${variable})` : variable} says by how much.`],
      ["code", setupCell()],
      ["code", helpersCell()],
      ["code", `QUANTITY, X, LOGX = ${lit(quantity)}, ${lit(variable)}, ${lit(!!logx)}\nTABLES = ${lit(tables)}  # (citekey, series_id)\n\n` +
        String.raw`pts = cvault_table("cvault_series_points")
rows = []
fig, ax = plt.subplots(figsize=(7.5, 4.5))
for citekey, series in TABLES:
    t = per_device(pts, citekey, series)
    r = against(t, X, LOGX)
    rows.append({"citekey": citekey, "series_id": series, **r})
    s = t[t[X] != ""]
    x = num(s[X])
    ax.scatter(x, s.value, s=18, label=f"{citekey} ({series})")
    xs = np.linspace(np.log10(x.min()), np.log10(x.max())) if LOGX else np.linspace(x.min(), x.max())
    ax.plot(10 ** xs if LOGX else xs, 10 ** (r["intercept"] + r["slope"] * xs), lw=1)
ax.set_xscale("log" if LOGX else "linear")
ax.set_yscale("log")
ax.set_xlabel(X)
ax.set_ylabel(f"{QUANTITY} ({DISPLAY.get(QUANTITY, ('', 1))[0]})" if DISPLAY.get(QUANTITY) else QUANTITY)
ax.legend(fontsize=7)
plt.tight_layout()
plt.show()
pd.DataFrame(rows)`],
      ["md", "`factor_across_range` is how much the Theil-Sen line changes " + `${quantity} from the smallest to the largest ${variable} of that table.`],
    ];
  }

  // Every within-paper comparison of one variable, over the whole database.
  function everyEffectCells(variable, label, definition) {
    return [
      intro(`Every within-paper comparison of ${label}`),
      ["md", `${definition}\n\nFor every stored per-device table where \`${variable}\` takes two to six values, each value is compared with the baseline inside that table, ` +
        "the way the website's Analyze page does it. Then the comparisons are drawn as one forest plot."],
      ["code", setupCell()],
      ["code", helpersCell()],
      ["code", `VARIABLE = ${lit(variable)}\nOUTCOMES = ${lit(typeof OUTCOMES !== "undefined" ? OUTCOMES : [])}\n\n` + String.raw`pts = cvault_table("cvault_series_points")
pd_pts = pts[(pts.kind == "per_device") & (pts.status == "current") & pts.quantity.isin(OUTCOMES) & (pts.value_si != "")]
results = []
for (citekey, series), g in pd_pts.groupby(["citekey", "series_id"]):
    t = per_device(pts, citekey, series)
    n_levels = t.loc[t[VARIABLE] != "", VARIABLE].nunique()
    if 2 <= n_levels <= 6:
        res = effect(t, VARIABLE)
        res.insert(0, "quantity", t.quantity.iloc[0])
        res.insert(0, "series_id", series)
        res.insert(0, "citekey", citekey)
        results.append(res)
res = pd.concat(results, ignore_index=True) if results else pd.DataFrame()
cols = ["citekey", "series_id", "quantity", "baseline", "level", "n_baseline", "n_changed", "ratio", "ci_low", "ci_high",
        "mann_whitney_p", "control", "evidence"]
res[cols] if len(res) else "No table varies " + VARIABLE`],
      ["code", String.raw`# One row per comparison: the ratio and its 95 % interval, on a log scale. Grey: confounded or too few values.
if len(res):
    fig, ax = plt.subplots(figsize=(7.5, 0.32 * len(res) + 1.2))
    y = np.arange(len(res))[::-1]
    solid = res.evidence.isin(["clear", "unresolved"])
    ax.errorbar(res.ratio, y, xerr=[res.ratio - res.ci_low, res.ci_high - res.ratio], fmt="none",
                ecolor=np.where(solid, "C0", "0.7"))
    ax.scatter(res.ratio, y, c=np.where(solid, "C0", "0.7"), zorder=3)
    ax.axvline(1, color="k", lw=0.8)
    ax.set_xscale("log")
    ax.set_yticks(y, [f"{r.citekey} {r.quantity} ({r.series_id}): {r.baseline} to {r.level}" for r in res.itertuples()], fontsize=7)
    ax.set_xlabel("ratio of medians, changed / baseline")
    plt.tight_layout()
    plt.show()`],
      ["md", "## Reading it\n\n- A comparison is only as good as its control: *confounded* means every changed device also differs in another recorded way.\n" +
        "- *clear* means the bootstrap interval lies on one side of 1. With a handful of devices per level the interval is wide, so *unresolved* is common and honest.\n" +
        "- Ratios from different papers measure different devices and setups, so read agreement in direction, not an average."],
    ];
  }

  // One quantity across papers, grouped by a column of the tables.
  function groupCells(quantity, column, label) {
    return [
      intro(`${quantity} across papers, grouped by ${label}`),
      ["md", `Every current per-device ${quantity} in the tables, grouped by the column \`${column}\` (the website tidies some of these names, for example ` +
        "base metals, so its groups can be coarser). Each paper also gets one value per group, the median of its devices, so that a paper with many devices does not outweigh the others."],
      ["code", setupCell()],
      ["code", `QUANTITY, COLUMN = ${lit(quantity)}, ${lit(column)}\nunit, factor = ${lit(QVCompare.displayUnit(quantity))}, ${lit(QVCompare.toDisplay(quantity, 1))}\n\n` + String.raw`pts = cvault_table("cvault_series_points")
t = pts[(pts.kind == "per_device") & (pts.status == "current") & (pts.quantity == QUANTITY) & (pts.value_si != "") & ~pts.qualifier.isin([">", "<"])].copy()  # bounds are not values
t["value"] = num(t.value_si) * factor
t = t[t.value > 0]
t[COLUMN] = t[COLUMN].replace("", "not stated")
per_paper = t.groupby([COLUMN, "citekey"]).value.median().reset_index()
summary = per_paper.groupby(COLUMN).value.agg(papers="count", median="median").join(
    t.groupby(COLUMN).value.agg(values="count")).sort_values("median", ascending=False)
summary`],
      ["code", String.raw`fig, ax = plt.subplots(figsize=(7.5, 0.4 * len(summary) + 1.2))
for i, group in enumerate(summary.index[::-1]):
    v = per_paper.loc[per_paper[COLUMN] == group, "value"]
    ax.scatter(v, np.full(len(v), i), alpha=0.8)
ax.set_yticks(range(len(summary)), summary.index[::-1], fontsize=8)
ax.set_xscale("log")
ax.set_xlabel(f"{QUANTITY} ({unit}), one dot per paper" if unit else f"{QUANTITY}, one dot per paper")
plt.tight_layout()
plt.show()`],
      ["md", "Different labs differ in many ways one column does not capture, so a gap between groups is a lead to follow up, not a cause."],
    ];
  }

  function starterCells() {
    return [
      intro("Coherence Vault starter"),
      ["code", setupCell()],
      ["md", "## The tables\n\nEach row of `cvault_measurements` is one headline number of a paper, each row of `cvault_series_points` one point of a stored table or curve (for example T1 of each of 20 qubits). Both repeat the device and paper columns, so a table can be filtered on its own."],
      ["code", String.raw`names = ["cvault_measurements", "cvault_series_points", "cvault_devices", "cvault_sub_devices", "cvault_sources",
         "cvault_parameters", "cvault_setup_parts", "cvault_series_summary", "cvault_resources"]
tables = {name: cvault_table(name) for name in names}
pd.DataFrame({"rows": {n: len(d) for n, d in tables.items()}, "columns": {n: d.shape[1] for n, d in tables.items()}})`],
      ["md", "## Headline values\n\n`value` and `unit` are what the paper printed, `value_si` the same in SI units. Always look at `statistic`: a best T1 and a median T1 are different claims."],
      ["code", String.raw`m = tables["cvault_measurements"]
m = m[m.status == "current"].copy()
m["T1_us"] = num(m.value_si) * 1e6
t1 = m[(m.quantity == "T1") & (m.type == "transmon")]
t1.sort_values("T1_us", ascending=False)[["citekey", "device_id", "base_metal", "substrate", "T1_us", "statistic", "tier", "data_location"]].head(15)`],
      ["md", "## Per-device tables\n\nThe columns from `geometry` to `ej_ec` are what a paper changed or stated for each device (etch, surface treatment, film thickness, p_MS and so on)."],
      ["code", String.raw`p = tables["cvault_series_points"]
per = p[(p.kind == "per_device") & (p.status == "current")]
per.groupby(["citekey", "series_id", "quantity"]).size().sort_values(ascending=False).head(15)`],
    ];
  }

  return { dataURL, lit, notebook, script, codeOf, panel, effectCells, curveCells, everyEffectCells, groupCells, starterCells, setupCell, helpersCell };
})();


// ------------------------------------------------------------------ the page

route("python", main => {
  const files = Object.keys(QV.files).filter(p => p.startsWith("data/build/") && p.endsWith(".csv")).map(p => p.split("/").pop());
  const ONE_ROW = {
    "cvault_measurements.csv": "headline number of a paper (best, median, mean T1 and so on)",
    "cvault_series_points.csv": "point of a stored table or curve, joined with the device's recorded variables and fabrication",
    "cvault_series_summary.csv": "stored table or curve, with its count, minimum, median, mean and maximum",
    "cvault_devices.csv": "device entry of a paper: type, materials, qubit design, fabrication and packaging",
    "cvault_sub_devices.csv": "individual chip, qubit or cooldown, with the variables the paper changed",
    "cvault_sources.csv": "paper, with its version, tier and curation state",
    "cvault_parameters.csv": "circuit parameter (EJ, EC, chi, kappa and so on)",
    "cvault_setup_parts.csv": "part of a cryostat wiring line",
    "cvault_resources.csv": "link to code, data or a design file a paper published",
    "cvault_audit.csv": "finding of the consistency audit (scripts/audit.py)",
  };
  const rowsOf = f => { try { return QV.csv(`data/build/${f}`).length; } catch { return null; } };
  const base = QVPy.dataURL();
  const vars = Object.keys(EFFECT_VARS);
  const state = { v: "film_thickness_nm", q: "T1", col: "base_metal" };
  const recipeBox = h("div");
  const drawRecipes = () => {
    const pick = (name, options, label) => h("label", {}, label, " ", h("select", { onchange: e => { state[name] = e.target.value; drawRecipes(); } },
      options.map(([k, t]) => h("option", { value: k, selected: k === state[name] }, t))));
    const qs = [...new Set(QV.points.filter(p => p.kind === "per_device" && OUTCOMES.includes(p.quantity)).map(p => p.quantity))].sort();
    const cols = [["base_metal", "Base metal"], ["substrate", "Substrate"], ["type", "Device type"], ["junction_method", "Junction method"],
      ["qubit_capacitor_geometry", "Capacitor geometry"], ["fab_patterning_etch", "Base-metal etch"], ["fab_base_film_deposition", "Film deposition"],
      ["fab_packaging_enclosure_material", "Enclosure material"]].filter(([k]) => QV.points[0] && k in QV.points[0]);
    recipeBox.replaceChildren(
      h("article.panel.py-recipe", {}, h("h3", {}, "Start here: load the tables"),
        h("p", {}, "Loads every table, shows the best transmon T1 values with where each was printed, and lists the largest per-device tables."),
        QVPy.panel("cvault_starter", QVPy.starterCells())),
      h("article.panel.py-recipe", {}, h("h3", {}, "Every within-paper comparison of one variable"),
        h("p", {}, "The comparisons of the Analyze page for one variable, over every paper, with the ratio, its bootstrap interval, the Mann-Whitney test, the control and the evidence, and a forest plot."),
        h("div.compare-controls", {}, pick("v", vars.map(k => [k, EFFECT_VARS[k][0]]), "Variable")),
        h("p.small.muted", {}, VAR_INFO[state.v] || ""),
        QVPy.panel(`cvault_every_${state.v}`, QVPy.everyEffectCells(state.v, EFFECT_VARS[state.v][0], VAR_INFO[state.v] || ""))),
      h("article.panel.py-recipe", {}, h("h3", {}, "One quantity across papers, grouped by a column"),
        h("p", {}, "Like the Groups tab of the Analyze page: every per-device value, one median per paper in each group."),
        h("div.compare-controls", {}, pick("q", qs.map(k => [k, k]), "Quantity"), pick("col", cols, "Group by")),
        QVPy.panel(`cvault_${state.q}_by_${state.col}`, QVPy.groupCells(state.q, state.col, (cols.find(c => c[0] === state.col) || [, state.col])[1].toLowerCase()))));
  };
  drawRecipes();
  main.append(h("h1", {}, "Python and notebooks"),
    h("p.lede", {}, "Every table of this site is also a plain CSV file at a fixed web address, so a script or a Jupyter notebook can read the data straight from here. ",
      "You need pandas, scipy and matplotlib, and nothing else: no account and no copy of the repository."),
    h("section", {}, h("h2", {}, "Read a table"),
      h("pre.code", {}, `import pandas as pd\n\nBASE = "${base}"\nm = pd.read_csv(BASE + "cvault_measurements.csv", dtype=str, keep_default_na=False)\nm = m[m.status == "current"]\nm[(m.quantity == "T1") & (m.type == "transmon")]`),
      h("p.small.muted", {}, "Reading every column as text keeps a blank as \"\", which means the paper does not state it, and keeps labels such as 0 and 1 as they are stored. Convert the columns you compute with, ",
        "for example ", h("code", {}, "pd.to_numeric(m.value_si)"), ". ", h("code", {}, "value_si"), " is in SI units: seconds for times, plain numbers for quality factors and loss tangents.")),
    h("section", {}, h("h2", {}, "The tables"),
      h("div.table-wrap", {}, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "File"), h("th", {}, "One row per"), h("th", {}, "Rows"))),
        h("tbody", {}, files.map(f => h("tr", {}, h("td", {}, h("a", { href: base + f, download: f }, f)), h("td", {}, ONE_ROW[f] || ""), h("td.num", {}, String(rowsOf(f) ?? ""))))))),
      h("p.small.muted", {}, `These files are rebuilt from the records on every change, from commit ${QV.bundle.commit || "unknown"} (${QV.bundle.built}). The column `,
        h("code", {}, "data_location"), " says where in the paper each value is printed.")),
    h("section", {}, h("h2", {}, "Ready-made notebooks"),
      h("p", {}, "Each one downloads as a Jupyter notebook or as a script with ", h("code", {}, "# %%"), " cells (VS Code, Spyder and Jupytext run those cell by cell). ",
        "Every comparison and curve on the ", h("a", { href: "#/analyze" }, "Analyze page"), " also has a Python button that writes a notebook redoing exactly that analysis."),
      recipeBox),
    h("section.notice", {}, h("h2", {}, "Same numbers as the website"),
      h("p", {}, "The notebooks define small helper functions (", h("code", {}, "effect"), ", ", h("code", {}, "against"), ", ", h("code", {}, "mann_whitney"), ", ",
        h("code", {}, "bootstrap_ratio"), ") that do the arithmetic of the Analyze page with numpy and scipy. Medians, ratios, the Mann-Whitney test, Spearman's correlation and the ",
        "Theil-Sen line agree with the page, and the bootstrap runs the page's own seeded random numbers, so its interval matches too. Change ",
        h("code", {}, "seed"), " or ", h("code", {}, "reps"), " to see how much the interval moves.")));
});

# %% [markdown]
# # Lab 3. Fitting resonator quality factors
#
# A superconducting resonator stores microwave photons, and its internal quality factor Qi counts how
# many cycles the energy survives before the materials absorb it. Because the same materials go into
# qubits, resonators are the fastest way to measure loss. In this lab you fit Qi from a transmission
# sweep, see how the coupling to the feedline limits what you can learn, fit the photon-number
# dependence that two-level-system (TLS) defects cause, and finally extract a surface loss tangent from
# a published set of 112 resonators.
#
# Part A uses a **synthetic** vector network analyzer (`cv.simulate_s21_notch`) seeded with a real Qi.
# Parts B and C use real published curves.
#
# **Synthetic data is for practice only and never enters Coherence Vault.**

# %%
import sys
from pathlib import Path

here = Path.cwd()
sys.path.insert(0, str(here if (here / "cvlabs.py").exists() else here.parent))

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from scipy.optimize import curve_fit, least_squares
import cvlabs as cv

rng = np.random.default_rng(2026)

# %% [markdown]
# ## Part A. Fitting one transmission sweep
#
# A notch-type resonator hangs off a feedline. On resonance it absorbs or reflects part of the signal,
# so the transmission S21 dips. Three quality factors describe it. Qi is internal loss, Qc is leakage
# into the feedline, and the loaded Ql obeys 1/Ql = 1/Qi + 1/Qc. The line around the resonator adds a
# gain a, a phase alpha, and a cable delay tau. An impedance mismatch tilts the response by an angle phi.
# The full model (Probst et al., [Rev. Sci. Instrum. 86, 024706 (2015)](https://doi.org/10.1063/1.4907935),
# and Khalil et al., [J. Appl. Phys. 111, 054510 (2012)](https://doi.org/10.1063/1.3692073)) is
#
# S21(f) = a e^{i alpha} e^{-2 pi i f tau} [1 - (Ql/|Qc|) e^{i phi} / (1 + 2i Ql (f/fr - 1))]
#
# with 1/Qi = 1/Ql - cos(phi)/|Qc|.
#
# We seed the synthetic resonator with the lowest-power Qi of the tantalum resonator in Fig. 1(d) of
# Crowley et al. (2023), taken from Coherence Vault.

# %%
qi_curve = cv.load_series("crowley2023disentangling", "S1").sort_values("x")
Qi_true = qi_curve.value.iloc[0]
print(f"Qi at n = {qi_curve.x.iloc[0]:.3g} photons: {Qi_true:.3g} "
      f"({qi_curve.tier.iloc[0]}, {qi_curve.data_location.iloc[0]})")

fr, Qc_true, phi_true = 6.0e9, Qi_true, 0.2      # critically coupled, mild asymmetry
true = dict(fr=fr, Qi=Qi_true, Qc=Qc_true, phi=phi_true, a=0.7, alpha=1.3, tau=60e-9)
Ql_true = 1 / (1 / Qi_true + np.cos(phi_true) / Qc_true)
f = fr + np.linspace(-5, 5, 801) * fr / Ql_true
s21 = cv.simulate_s21_notch(f, **true, noise=0.01, rng=rng)

fig, ax = plt.subplots(1, 3, figsize=(12, 3.5))
ax[0].plot((f - fr) / 1e3, 20 * np.log10(abs(s21)))
ax[0].set(xlabel="f - fr (kHz)", ylabel="|S21| (dB)")
ax[1].plot((f - fr) / 1e3, np.unwrap(np.angle(s21)))
ax[1].set(xlabel="f - fr (kHz)", ylabel="phase (rad)")
ax[2].plot(s21.real, s21.imag, ".", ms=2)
ax[2].set(xlabel="Re S21", ylabel="Im S21", aspect="equal")
fig.tight_layout()

# %% [markdown]
# In the complex plane the resonance traces a circle. The cable delay winds the phase steadily with
# frequency, which you can see in the middle panel.
#
# Over a span of a few linewidths of a high-Q resonator, the delay rotates the phase by only a few
# milliradians. That is too little to fit, and the fit would trade it off against phi and bias Qi.
# Therefore experimenters calibrate the delay first on a wide sweep, far from any resonance, and hold it
# fixed. The cell below does that, with a 100 MHz span.

# %%
f_wide = np.linspace(fr - 150e6, fr - 50e6, 201)
s21_wide = cv.simulate_s21_notch(f_wide, **true, noise=0.01, rng=rng)
tau = -np.polyfit(f_wide, np.unwrap(np.angle(s21_wide)), 1)[0] / (2 * np.pi)
print(f"calibrated delay {tau * 1e9:.2f} ns (true {true['tau'] * 1e9:.0f} ns)")

# %% [markdown]
# ### Exercise 3.1
#
# 1. Write `s21_model(f, fr, Ql, Qc, phi, a, alpha, tau)`.
# 2. In `fit_s21`, remove the calibrated delay and make starting guesses. Take a and alpha from the
#    mean of the outer 10% of points on each side, fr from the minimum of |S21|, Ql from the width of
#    the dip, and Qc from its depth (min |S21| / a = 1 - Ql/Qc).
# 3. Fit fr, Ql, Qc, phi, a and alpha with `least_squares` on the stacked real and imaginary residuals,
#    holding tau fixed. Fit fr as an offset from your guess in kHz, and Ql and Qc as log10, because
#    optimizers dislike parameters that differ by 15 orders of magnitude.
# 4. Store the fitted Qi in `Qi_fit`.

# %%
def s21_model(f, fr, Ql, Qc, phi, a, alpha, tau):
    # BEGIN SOLUTION
    return (a * np.exp(1j * alpha) * np.exp(-2j * np.pi * f * tau)
            * (1 - (Ql / Qc) * np.exp(1j * phi) / (1 + 2j * Ql * (f / fr - 1))))
    # END SOLUTION


def qi_from(Ql, Qc, phi):
    return 1 / (1 / Ql - np.cos(phi) / Qc)


def fit_s21(f, s21, tau, fix_phi=None):
    """Return the best-fit (fr, Ql, Qc, phi, a, alpha, tau) with tau held at its calibrated value.

    Set fix_phi to hold phi at a value as well.
    """
    # BEGIN SOLUTION
    edge = np.r_[: len(f) // 10, len(f) - len(f) // 10: len(f)]
    flat = s21 * np.exp(2j * np.pi * f * tau)
    a0, alpha0 = np.mean(abs(flat[edge])), np.angle(np.mean(flat[edge]))
    mag = abs(flat)
    i0 = np.argmin(mag)
    fr0, depth = f[i0], mag[i0] / a0
    half = mag ** 2 < (a0 ** 2 + mag[i0] ** 2) / 2
    Ql0 = fr0 / (np.ptp(f[half]) + (f[1] - f[0]))
    Qc0 = Ql0 / max(1 - depth, 1e-3)

    def unpack(x):
        dfr, lQl, lQc, phi, a, alpha = x
        phi = fix_phi if fix_phi is not None else phi
        return fr0 + dfr * 1e3, 10 ** lQl, 10 ** lQc, phi, a, alpha, tau

    def resid(x):
        r = s21_model(f, *unpack(x)) - s21
        return np.r_[r.real, r.imag]

    x0 = [0, np.log10(Ql0), np.log10(Qc0), 0.0, a0, alpha0]
    sol = least_squares(resid, x0, x_scale="jac")
    return np.array(unpack(sol.x))
    # END SOLUTION


Qi_fit = None
# BEGIN SOLUTION
best = fit_s21(f, s21, tau)
Qi_fit = qi_from(*best[1:4])
fig, ax = plt.subplots()
ax.plot(s21.real, s21.imag, ".", ms=2, label="data")
fit_curve = s21_model(f, *best)
ax.plot(fit_curve.real, fit_curve.imag, "-", label="fit")
ax.set_aspect("equal")
ax.legend()
# END SOLUTION
print(f"Qi fit = {Qi_fit:.3g}, true {Qi_true:.3g}")

# %% [markdown]
# ### Exercise 3.2. How coupling limits what you learn
#
# Keep Qi fixed and vary Qc from Qi/30 to 30 Qi. For each Qc, simulate 20 sweeps (spanning +/- 5
# linewidths each time), fit them with your `fit_s21`, and record the relative spread of the fitted Qi.
# Store the ratios Qc/Qi in `ratios` and the spreads in `qi_spread`, then plot one against the other.

# %%
ratios, qi_spread = None, None
# BEGIN SOLUTION
ratios = np.array([1 / 30, 1 / 10, 1 / 3, 1, 3, 10, 30])
qi_spread = []
for r in ratios:
    p = dict(true, Qc=r * Qi_true)
    Ql = 1 / (1 / Qi_true + np.cos(phi_true) / p["Qc"])
    ff = fr + np.linspace(-5, 5, 801) * fr / Ql
    fits = [qi_from(*fit_s21(ff, cv.simulate_s21_notch(ff, **p, noise=0.01, rng=rng), tau)[1:4]) for _ in range(20)]
    qi_spread.append(np.std(fits) / Qi_true)
qi_spread = np.array(qi_spread)
print(dict(zip(ratios.round(3), qi_spread.round(4))))
plt.loglog(ratios, qi_spread, "o-")
plt.xlabel("Qc / Qi")
plt.ylabel("relative spread of fitted Qi")
# END SOLUTION

# %% [markdown] answer
# When Qc is much smaller than Qi (strong overcoupling), the linewidth is set almost entirely by Qc and
# Qi is a small correction, so its spread grows. When Qc is much larger (undercoupling), the dip is
# shallow and sinks into the noise. Qi is measured best between Qc = Qi/3 and Qc = 3 Qi, where the
# spread here is about 0.5%, against 2% at Qc = Qi/30 and 4% at Qc = 30 Qi. This is why
# high-Q resonator studies design Qc close to the Qi they expect.

# %% [markdown]
# ### Exercise 3.3. What if you ignore the asymmetry?
#
# Simulate a sweep with phi = 0.4 rad and fit it twice, once freely and once with `fix_phi=0`. Store
# the two Qi values in `Qi_free` and `Qi_phi0`. Which one is biased, and in which direction?

# %%
Qi_free = Qi_phi0 = None
# BEGIN SOLUTION
p = dict(true, phi=0.4)
Ql = 1 / (1 / Qi_true + np.cos(0.4) / p["Qc"])
ff = fr + np.linspace(-5, 5, 801) * fr / Ql
y = cv.simulate_s21_notch(ff, **p, noise=0.005, rng=rng)
Qi_free = qi_from(*fit_s21(ff, y, tau)[1:4])
Qi_phi0 = qi_from(*fit_s21(ff, y, tau, fix_phi=0.0)[1:4])
# END SOLUTION
print(f"free phi: Qi = {Qi_free:.3g}, phi fixed at 0: Qi = {Qi_phi0:.3g}, true {Qi_true:.3g}")

# %% [markdown]
# ## Part B. Qi depends on power
#
# At low power, TLS defects in the surfaces absorb photons. At high power they saturate and Qi rises.
# A common model (see the review by McRae et al.,
# [Rev. Sci. Instrum. 91, 091101 (2020)](https://doi.org/10.1063/5.0017378)) for temperatures well
# below hf/k is
#
# 1/Qi(n) = (1/Q_TLS0) / (1 + n/nc)^beta + 1/Q_other
#
# where n is the mean photon number, nc a saturation photon number, beta near 0.5 in the simplest TLS
# theory, and Q_other collects everything that does not saturate. The Crowley curve you used above holds
# Qi at ten photon numbers from 0.004 to 6.5 million.

# %%
qi_curve[["x", "value", "x_variable", "method", "tier", "data_location"]]

# %% [markdown]
# ### Exercise 3.4
#
# Fit the model to the curve. The points were digitized from a log-log figure, so their errors are
# roughly a constant fraction of Qi. Therefore fit log10(Qi) rather than Qi. Fit log10 of Q_TLS0, nc and
# Q_other so they stay positive, and bound beta between 0 and 1. Store the results in `Q_TLS0`, `nc`,
# `beta` and `Q_other`, and plot the data with the fitted curve.

# %%
Q_TLS0 = nc = beta = Q_other = None
# BEGIN SOLUTION
n, qi = qi_curve.x.values, qi_curve.value.values


def log_qi(n, lQ_tls, lnc, beta, lQ_other):
    return -np.log10(10 ** -lQ_tls / (1 + n / 10 ** lnc) ** beta + 10 ** -lQ_other)


popt, pcov = curve_fit(log_qi, n, np.log10(qi), p0=[6.8, 0, 0.3, 7.7],
                       bounds=([4, -4, 0, 5], [10, 8, 1, 10]))
Q_TLS0, nc, beta, Q_other = 10 ** popt[0], 10 ** popt[1], popt[2], 10 ** popt[3]
nn = np.logspace(-3, 7, 200)
plt.loglog(n, qi, "o", label="Crowley et al. Fig. 1(d), digitized")
plt.loglog(nn, 10 ** log_qi(nn, *popt), "-", label="TLS fit")
plt.xlabel("photon number")
plt.ylabel("Qi")
plt.legend()
# END SOLUTION
print(f"Q_TLS0 = {Q_TLS0:.3g}, nc = {nc:.3g}, beta = {beta:.2f}, Q_other = {Q_other:.3g}")

# %% [markdown]
# ### Exercise 3.5
#
# Refit with beta fixed at 0.5. How much does Q_TLS0 change, and does the curve still describe the
# data? Many papers report that beta is well below 0.5, which is attributed to interactions between
# TLS. Think about what fixing beta does to every number you would quote.

# %%
# BEGIN SOLUTION
popt5, _ = curve_fit(lambda n, a, b, d: log_qi(n, a, b, 0.5, d), n, np.log10(qi), p0=[6.8, 0, 7.7])
print(f"beta = 0.5: Q_TLS0 = {10 ** popt5[0]:.3g}, Q_other = {10 ** popt5[2]:.3g}")
plt.loglog(n, qi, "o")
plt.loglog(nn, 10 ** log_qi(nn, popt5[0], popt5[1], 0.5, popt5[2]), "-")
# END SOLUTION

# %% [markdown]
# ## Part C. From Q_TLS0 to a surface loss tangent
#
# Loss adds up over the materials the electric field passes through. Each region i holds a fraction p_i
# of the field energy (its participation) and has a loss tangent tan delta_i, so
#
# 1/Q_TLS0 = p_MS tan delta_MS + (bulk and other terms).
#
# A resonator with narrow gaps puts more field on the metal-substrate surface (larger p_MS). Therefore
# plotting 1/Q_TLS0 against p_MS for many resonators gives the surface loss tangent as the slope.
# Crowley et al. did exactly this for 112 resonators in Fig. 3(b), with four surface treatments.
# Coherence Vault holds those points (series S2) with p_MS and the treatment of each resonator.

# %%
tls = cv.load_series("crowley2023disentangling", "S2")
tls[["label", "value", "p_MS", "surface_treatment", "tier", "data_location"]].head()

# %% [markdown]
# ### Exercise 3.6
#
# Plot 1/Q_TLS0 against p_MS, one colour per surface treatment. Fit a straight line to each treatment
# and store the slopes in the dict `slopes`. Then compare your slopes with the surface loss tangents
# that Crowley et al. report in Table I, which you can pull from the measurements table (quantity
# `tan_delta`, data location `Table I (middle column)`).

# %%
slopes = None
# BEGIN SOLUTION
slopes = {}
fig, ax = plt.subplots()
x_line = np.linspace(0, tls.p_MS.max(), 50)
for treatment, g in tls.groupby("surface_treatment"):
    k, c = np.polyfit(g.p_MS, 1 / g.value, 1)
    slopes[treatment] = k
    pts = ax.plot(g.p_MS, 1 / g.value, "o", label=treatment)
    ax.plot(x_line, k * x_line + c, "-", color=pts[0].get_color())
ax.set(xlabel="p_MS", ylabel="1 / Q_TLS0")
ax.legend()

m = cv.load_measurements()
table1 = m[(m.citekey == "crowley2023disentangling") & (m.quantity == "tan_delta")
           & (m.data_location == "Table I (middle column)")]
print(table1[["value", "uncertainty", "notes"]].to_string())
# END SOLUTION
print({k: f"{v:.2e}" for k, v in slopes.items()})

# %% [markdown] answer
# The native-oxide slope (about 1.6e-3) matches Table I (1.59e-3) closely, and the BOE slope (about
# 7.5e-4) is near 8.1e-4. The long BOE and triacid slopes are poor, because those treatments cover a
# narrow range of p_MS with few points. The paper fits all treatments at once with a shared bulk term,
# using full power and temperature sweeps rather than digitized points.
#
# ### Exercise 3.7 (extension)
#
# Do the same joint fit. Use one slope per treatment and a single intercept shared by all, with
# `scipy.optimize.least_squares`. Do the long BOE and triacid slopes move toward Table I?
#
# ## Ground rules
#
# Your fitted Q_TLS0 and loss tangents are analysis of tier C data. They are useful for learning and for
# spotting mistakes, but they are never stored in Coherence Vault, which keeps only what the authors printed.

# %% [markdown]
# # Lab 2. Fitting T1
#
# T1 is the time a qubit takes to relax from its excited state to its ground state. To measure it, you
# excite the qubit with a pi pulse, wait a delay t, read it out, and repeat many times at each delay.
# The excited-state population then decays as exp(-t/T1). In this lab you fit such decays, learn how
# the choice of delays sets your precision, check that your error bars are honest, and then look at
# how a real T1 fluctuates over hours.
#
# Coherence Vault does not yet hold raw decay traces. Therefore Parts A and B use a **synthetic** instrument
# (`cv.simulate_t1`) seeded with a real T1 from the database, and Part C uses real published values.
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
from scipy.optimize import curve_fit
import cvlabs as cv

rng = np.random.default_rng(2026)

# %% [markdown]
# ## Part A. One T1 experiment
#
# We take the 12 h average T1 of the fluxonium of Somoroff et al. (2023) from Coherence Vault and use it as the
# "true" T1 of our synthetic qubit. Note that we read it from the database rather than typing it in.

# %%
m = cv.load_measurements()
ref = m[(m.citekey == "somoroff2021millisecond") & (m.quantity == "T1") & (m.statistic == "time_avg")].iloc[0]
print(ref[["value", "unit", "uncertainty", "statistic", "tier", "data_location", "source_version"]])

T1_true = ref.value_si * 1e6          # in us
delays = np.linspace(0, 4 * T1_true, 41)
n_shots = 500
p = cv.simulate_t1(T1_true, delays, n_shots=n_shots, rng=rng)

plt.plot(delays, p, "o")
plt.xlabel("delay (us)")
plt.ylabel("fraction read as excited")

# %% [markdown]
# The curve does not start at 1 or end at 0. Imperfect readout mixes the two states, so the data follow
#
# P(t) = A exp(-t/T1) + B
#
# with an amplitude A below 1 and an offset B above 0. Each point also carries shot noise, because it is
# the fraction of `n_shots` binary outcomes. Its standard deviation is sqrt(P (1 - P) / n_shots).
#
# A tempting shortcut is to take the logarithm and fit a straight line. The cell below shows why that is
# a poor idea. The offset B bends the line, and the noisy points near zero dominate it.

# %%
mask = p > 0
slope, _ = np.polyfit(delays[mask], np.log(p[mask]), 1)
print(f"log-linear fit: T1 = {-1 / slope:.0f} us, true value {T1_true:.0f} us")

# %% [markdown]
# ### Exercise 2.1
#
# Write the model `decay(t, A, T1, B)` and fit it with `scipy.optimize.curve_fit`. Give it starting
# guesses from the data (A from the first minus the last point, B from the last point, T1 from the
# delay where the curve has fallen to 1/e of its range). Weight each point by its shot noise, using
# `sigma=` and `absolute_sigma=True`. Store the fit result in `T1_fit` and its standard error in
# `T1_err`.

# %%
def decay(t, A, T1, B):
    # BEGIN SOLUTION
    return A * np.exp(-t / T1) + B
    # END SOLUTION


def shot_sigma(p, n_shots):
    # floor at one count so that points at exactly 0 or 1 keep a finite weight
    p = np.clip(p, 1 / n_shots, 1 - 1 / n_shots)
    return np.sqrt(p * (1 - p) / n_shots)


T1_fit, T1_err = None, None
# BEGIN SOLUTION
A0, B0 = p[0] - p[-1], p[-1]
T1_0 = delays[np.argmin(np.abs(p - (B0 + A0 / np.e)))]
popt, pcov = curve_fit(decay, delays, p, p0=[A0, T1_0, B0],
                       sigma=shot_sigma(p, n_shots), absolute_sigma=True)
T1_fit, T1_err = popt[1], np.sqrt(pcov[1, 1])
# END SOLUTION
print(f"T1 = {T1_fit:.0f} +/- {T1_err:.0f} us (true {T1_true:.0f} us)")

# %% [markdown]
# ### Exercise 2.2
#
# A fit is only as good as its residuals. Plot the normalized residuals (data minus model, divided by
# sigma) against delay and compute the reduced chi-squared, chi2 / (N - 3). Store it in `chi2_red`.
# A good model gives residuals with no visible structure and a reduced chi-squared near 1.

# %%
chi2_red = None
# BEGIN SOLUTION
resid = (p - decay(delays, *popt)) / shot_sigma(p, n_shots)
chi2_red = np.sum(resid ** 2) / (len(p) - 3)
plt.axhline(0, color="k", lw=0.5)
plt.plot(delays, resid, "o")
plt.xlabel("delay (us)")
plt.ylabel("normalized residual")
# END SOLUTION
print(f"reduced chi-squared = {chi2_red:.2f}")

# %% [markdown]
# ### Exercise 2.3. Where should the delays go?
#
# Your measurement time is fixed. Keep the total number of shots at 41 x 500 and vary only the longest
# delay, from 0.3 T1 to 10 T1 (41 evenly spaced delays each time). For each choice, repeat the
# synthetic experiment 50 times, fit each one, and record the spread (standard deviation) of the fitted
# T1 relative to the true T1. Plot that spread against the longest delay in units of T1.
#
# Store the longest delays (in units of T1) in `max_delays` and the relative spreads in `spread`.

# %%
max_delays, spread = None, None
# BEGIN SOLUTION
max_delays = np.array([0.3, 0.5, 1, 2, 3, 5, 10])
spread = []
for k in max_delays:
    t = np.linspace(0, k * T1_true, 41)
    fits = []
    for _ in range(50):
        y = cv.simulate_t1(T1_true, t, n_shots=n_shots, rng=rng)
        try:
            popt_k, _ = curve_fit(decay, t, y, p0=[0.9, T1_true, 0.1],
                                  sigma=shot_sigma(y, n_shots), absolute_sigma=True, maxfev=5000)
            fits.append(popt_k[1])
        except RuntimeError:
            pass
    spread.append(np.std(fits) / T1_true)
spread = np.array(spread)
plt.loglog(max_delays, spread, "o-")
plt.xlabel("longest delay / T1")
plt.ylabel("relative spread of fitted T1")
# END SOLUTION

# %% [markdown] answer
# Short scans cannot tell a slow decay from a large offset B, so the spread is large. Very long scans
# spend most of their shots on the flat tail, which carries no information about T1. The sweet spot is a
# longest delay of a few T1. Real experiments often space delays logarithmically for the same reason.

# %% [markdown]
# ### Exercise 2.4. Are your error bars honest?
#
# The covariance matrix gives each fit an error bar. If the error bars are honest, the "pull"
# (T1_fit - T1_true) / T1_err over many repeated experiments has a mean near 0 and a standard deviation
# near 1. Run 300 synthetic experiments with the delays of Part A, store the pulls in `pulls`, and plot
# their histogram.

# %%
pulls = None
# BEGIN SOLUTION
pulls = []
for _ in range(300):
    y = cv.simulate_t1(T1_true, delays, n_shots=n_shots, rng=rng)
    popt_i, pcov_i = curve_fit(decay, delays, y, p0=[0.9, T1_true, 0.1],
                               sigma=shot_sigma(y, n_shots), absolute_sigma=True)
    pulls.append((popt_i[1] - T1_true) / np.sqrt(pcov_i[1, 1]))
pulls = np.array(pulls)
plt.hist(pulls, bins=30)
plt.xlabel("pull")
# END SOLUTION
print(f"pull mean {np.mean(pulls):.2f}, standard deviation {np.std(pulls):.2f}")

# %% [markdown]
# ## Part B. Ramsey and T2 (extension)
#
# A Ramsey experiment (pi/2 pulse, wait, pi/2 pulse) measures the dephasing time T2. With the drive
# detuned from the qubit by delta, the population oscillates at delta inside a decaying envelope,
#
# P(t) = A exp(-t/T2) cos(2 pi delta t + phi) + B.
#
# ### Exercise 2.5
#
# Simulate a Ramsey experiment with `cv.simulate_ramsey`, using the 12 h average T2R of the same
# Somoroff fluxonium (read it from Coherence Vault) and a detuning of 5 kHz (0.005 MHz, since times are in us).
# Fit it, store the result in `T2_fit`, and check the physical bound T2 <= 2 T1 against `T1_true`.

# %%
T2_fit = None
# BEGIN SOLUTION
T2_true = m[(m.citekey == "somoroff2021millisecond") & (m.quantity == "T2R")
            & (m.statistic == "time_avg")].iloc[0].value_si * 1e6
detuning = 0.005
t_r = np.linspace(0, 3 * T2_true, 301)
y = cv.simulate_ramsey(T2_true, detuning, t_r, n_shots=n_shots, rng=rng)


def ramsey(t, A, T2, f, phi, B):
    return A * np.exp(-t / T2) * np.cos(2 * np.pi * f * t + phi) + B


popt_r, pcov_r = curve_fit(ramsey, t_r, y, p0=[-0.45, T2_true / 2, detuning, 0, 0.5],
                           sigma=shot_sigma(y, n_shots), absolute_sigma=True)
T2_fit = popt_r[1]
plt.plot(t_r, y, ".", t_r, ramsey(t_r, *popt_r), "-")
plt.xlabel("delay (us)")
# END SOLUTION
print(f"T2 = {T2_fit:.0f} us, 2 T1 = {2 * T1_true:.0f} us, bound satisfied: {T2_fit <= 2 * T1_true}")

# %% [markdown]
# The starting guess for the frequency matters a lot in a Ramsey fit. Try starting `f` 30% away from the
# true detuning and see what happens. In practice you take the guess from the peak of the data's
# Fourier transform.
#
# ## Part C. Real T1 fluctuates
#
# Somoroff et al. measured T1 and T2R 48 times over 12 hours (Fig. 2(a)). Coherence Vault holds those points,
# digitized from the figure (tier C). A fit gives one T1 with a small error bar, yet the T1 of a real
# qubit drifts from hour to hour, mostly because two-level-system defects wander in and out of
# resonance with it.

# %%
s1 = cv.load_series("somoroff2021millisecond", "S1")
s2 = cv.load_series("somoroff2021millisecond", "S2")
s1[["x", "value", "unit", "method", "tier", "data_location"]].head()

# %% [markdown]
# ### Exercise 2.6
#
# Plot T1 and T2R against repetition number. Compute the mean, the standard deviation and the standard
# error of the mean of the T1 points, storing them as `t1_mean`, `t1_std` and `t1_sem` (in ms). Compare
# them with the stated average (the value `ref` from Part A, 1.2 +/- 0.03 ms). Which of your numbers
# is closest to the stated uncertainty? Read the paper to find out what the +/- means.

# %%
t1_mean = t1_std = t1_sem = None
# BEGIN SOLUTION
plt.plot(s1.x, s1.value, "o-", label="T1")
plt.plot(s2.x, s2.value, "s-", label="T2R")
plt.xlabel("repetition")
plt.ylabel("time (ms)")
plt.legend()
t1_mean, t1_std = s1.value.mean(), s1.value.std()
t1_sem = t1_std / np.sqrt(len(s1))
# END SOLUTION
print(f"mean {t1_mean:.3f} ms, std {t1_std:.3f} ms, sem {t1_sem:.3f} ms")

# %% [markdown] answer
# The digitized points average about 1.15 ms with a spread of about 0.08 ms and a standard error of about
# 0.01 ms. The stated 0.03 ms sits between the two, which is why you must check how the paper defines it.
# The 4% gap between 1.15 and 1.2 ms is a useful reminder that digitized (tier C) points carry their own
# error. Therefore a tier C mean should never replace the value the authors printed.

# %% [markdown]
# ### Exercise 2.7. From T1 to Q
#
# T1 alone does not compare qubits at different frequencies, because loss per cycle is what reflects the
# materials. The quality factor Q = 2 pi f T1 does. Compute Q for the Somoroff fluxonium at its
# 0.163 GHz sweet spot (`freq_GHz_min` in `m`) and store it in `Q_flux`. Compare it with the Q values of
# the Place tantalum transmons (series S3 of `place2020new`). Which qubit loses less energy per cycle?

# %%
Q_flux = None
# BEGIN SOLUTION
f_flux = m[(m.citekey == "somoroff2021millisecond")].iloc[0].freq_GHz_min * 1e9
Q_flux = 2 * np.pi * f_flux * ref.value_si
Q_place = cv.load_series("place2020new", "S3").value
print(f"Place transmons: Q from {Q_place.min():.2e} to {Q_place.max():.2e}")
# END SOLUTION
print(f"fluxonium Q = {Q_flux:.2e}")

# %% [markdown] answer
# The fluxonium has a millisecond T1 but Q of about 1.2e6, because it oscillates only 0.163 billion
# times per second. The Place transmons have shorter T1 but Q from 1.8e6 to 7.1e6. Therefore every one of
# them loses less energy per cycle, and **a longer T1 is not by itself evidence of lower loss**.

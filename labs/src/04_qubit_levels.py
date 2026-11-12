# %% [markdown]
# # Lab 4. Qubit energy levels with scqubits
#
# A superconducting qubit is an anharmonic oscillator built from a Josephson junction and a capacitor (and, for a
# fluxonium, a large inductor). Three energies set everything: the Josephson energy EJ, the charging energy
# EC = e²/2C and, for a fluxonium, the inductive energy EL. In this lab you compute qubit spectra with
# [scqubits](https://scqubits.readthedocs.io) (Groszkowski and Koch, [Quantum 5, 583 (2021)](https://doi.org/10.22331/q-2021-11-17-583)),
# using the EJ, EC and EL that papers in Coherence Vault state, and compare the model with the frequencies the same papers
# measured.
#
# You will see why a transmon needs a large EJ/EC, what it pays for it in anharmonicity, and why a fluxonium at half
# a flux quantum has a qubit frequency of a few hundred MHz.
#
# **Model values you compute here are analysis. Coherence Vault stores only what a paper printed.**

# %%
import sys
from pathlib import Path

here = Path.cwd()
sys.path.insert(0, str(here if (here / "cvlabs.py").exists() else here.parent))

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import scqubits as scq
import cvlabs as cv

scq.settings.PROGRESSBAR_DISABLED = True
params = cv.load_parameters()
print(f"{len(params)} qubits and resonators in the parameter sheet, from {params.citekey.nunique()} papers")

# %% [markdown]
# ## Part A. One transmon from a paper
#
# The transmon Hamiltonian in the charge basis is H = 4EC (n − ng)² − EJ cos φ, where n counts Cooper pairs across
# the junction and ng is an offset charge set by stray fields. Paik et al. (2011) state EJ and EC for each of their 3D
# transmons in Table I, together with the measured qubit frequency. Load qubit J1 and build it in scqubits.

# %%
j1 = params[(params.citekey == "paik2011observation") & (params.label == "J1")].iloc[0]
print(j1[["EJ_GHz", "EC_MHz", "f01_GHz", "g_qr_MHz", "f_readout_GHz", "sources"]])

qubit = scq.Transmon(EJ=j1.EJ_GHz, EC=j1.EC_MHz / 1e3, ng=0.5, ncut=30)
E = qubit.eigenvals(evals_count=4)
f01, f12 = E[1] - E[0], E[2] - E[1]
print(f"model f01 = {f01:.4f} GHz (paper {j1.f01_GHz} GHz), anharmonicity = {(f12 - f01) * 1e3:.1f} MHz")

# %% [markdown]
# **Exercise A1.** The transmon approximation says f01 ≈ √(8 EJ EC) − EC and α ≈ −EC. Compute both for J1 and say how
# far each is from the exact scqubits result.

# %%
# BEGIN SOLUTION
EJ, EC = j1.EJ_GHz, j1.EC_MHz / 1e3
f01_approx = np.sqrt(8 * EJ * EC) - EC
print(f"approximate f01 {f01_approx:.4f} GHz, off by {(f01_approx / f01 - 1) * 100:.2f} %")
print(f"approximate alpha {-EC * 1e3:.0f} MHz vs exact {(f12 - f01) * 1e3:.1f} MHz, off by {(-EC / (f12 - f01) - 1) * 100:.1f} %")
# END SOLUTION

# %% [markdown]
# ## Part B. Why EJ/EC is large
#
# The offset charge ng drifts in time, so a qubit whose frequency depends on ng dephases. Plot the lowest levels
# against ng for a few values of EJ/EC at a fixed EC. scqubits sweeps a parameter for you.

# %%
fig, axes = plt.subplots(1, 4, figsize=(14, 3.4), sharey=False)
ng_list = np.linspace(0, 1, 101)
for ax, ratio in zip(axes, [1, 5, 20, 50]):
    tmon = scq.Transmon(EJ=ratio * 0.25, EC=0.25, ng=0.0, ncut=30)
    spec = tmon.get_spectrum_vs_paramvals("ng", ng_list, evals_count=4, subtract_ground=False)
    ax.plot(ng_list, spec.energy_table - spec.energy_table.min())
    ax.set_title(f"EJ/EC = {ratio}")
    ax.set_xlabel("ng")
axes[0].set_ylabel("energy (GHz)")
plt.tight_layout()

# %% [markdown]
# **Exercise B1.** The charge dispersion of the 0-1 transition is how far f01 moves between ng = 0 and ng = 0.5. With
# EC = 250 MHz, find the smallest EJ/EC for which it is below 10 kHz. Plot the dispersion against EJ/EC on a log axis.

# %%
# BEGIN SOLUTION
def dispersion(ratio, EC=0.25):
    f = []
    for ng in (0.0, 0.5):
        e = scq.Transmon(EJ=ratio * EC, EC=EC, ng=ng, ncut=30).eigenvals(evals_count=2)
        f.append(e[1] - e[0])
    return abs(f[0] - f[1])

ratios = np.geomspace(2, 120, 60)
disp = np.array([dispersion(r) for r in ratios])
first = ratios[np.argmax(disp < 10e-6)]
print(f"charge dispersion drops below 10 kHz at EJ/EC of about {first:.0f}")
plt.figure(figsize=(5, 3.4))
plt.semilogy(ratios, disp * 1e3)
plt.axhline(1e-2, ls="--", c="gray")
plt.xscale("log")
plt.xlabel("EJ / EC")
plt.ylabel("charge dispersion of f01 (MHz)")
# END SOLUTION

# %% [markdown]
# **Exercise B2.** The price of a large EJ/EC is a small anharmonicity, which limits how fast a gate can be without
# leaking to level 2. Plot α/EC against EJ/EC, and add every transmon in Coherence Vault that states α, EC and EJ/EC (or EJ).
# Many papers print |α|, so plot −|α|/EC for the data.

# %%
# BEGIN SOLUTION
alpha_over_ec = []
for r in ratios:
    e = scq.Transmon(EJ=r * 0.25, EC=0.25, ng=0.5, ncut=30).eigenvals(evals_count=3)
    alpha_over_ec.append(((e[2] - e[1]) - (e[1] - e[0])) / 0.25)
tmons = params[params.type.isin(["transmon", "xmon", "merged_element_transmon"])
               & params.anharmonicity_MHz.notna() & params.EC_MHz.notna()
               & (params.EJ_EC_x.notna() | params.EJ_GHz.notna())].copy()
tmons["ratio"] = tmons.EJ_EC_x.fillna(tmons.EJ_GHz / (tmons.EC_MHz / 1e3))
plt.figure(figsize=(5, 3.4))
plt.semilogx(ratios, alpha_over_ec, label="scqubits")
plt.scatter(tmons.ratio, -tmons.anharmonicity_MHz.abs() / tmons.EC_MHz, c="C1", label="Coherence Vault", zorder=3)
plt.xlabel("EJ / EC")
plt.ylabel("α / EC")
plt.legend()
print(tmons[["citekey", "device_id", "label", "ratio", "EC_MHz", "anharmonicity_MHz"]])
# END SOLUTION

# %% [markdown] answer
# Deep in the transmon regime α/EC approaches −1 (slightly below it at finite EJ/EC), so a transmon with
# EC = 250 MHz has |α| of about 250 to 300 MHz. Below EJ/EC of about 10 the bands bend with ng and the anharmonicity
# is no longer set by EC alone. Three Coherence Vault transmons qualify so far (burnett2019decoherence D1 and D2,
# weides2011coherence), and all three sit close to the curve. Joshi et al. state EC but estimate it from |α|, so
# their qubits would land at −1 by construction: read how a parameter was obtained before comparing it.

# %% [markdown]
# ## Part C. Fluxonium
#
# A fluxonium adds a superinductance EL in parallel with a small junction:
# H = 4EC n² + EL φ²/2 − EJ cos(φ − 2π Φext/Φ0). Nguyen et al. (2019) fit EJ, EC and EL for nine devices and state
# the qubit frequency at half a flux quantum (Table I).

# %%
nguyen = params[params.citekey == "nguyen2018high"][["label", "EJ_GHz", "EC_MHz", "EL_GHz", "f01_GHz", "T1_us"]]
nguyen["EC_GHz"] = nguyen.EC_MHz / 1e3
print(nguyen)

# %% [markdown]
# **Exercise C1.** For every device, compute f01 at Φext = Φ0/2 with `scq.Fluxonium(EJ, EC, EL, flux=0.5, cutoff=120)`
# and compare with the stated f01. Which device disagrees most, and by how much?

# %%
# BEGIN SOLUTION
model = []
for _, row in nguyen.iterrows():
    fl = scq.Fluxonium(EJ=row.EJ_GHz, EC=row.EC_GHz, EL=row.EL_GHz, flux=0.5, cutoff=120)
    e = fl.eigenvals(evals_count=2)
    model.append(e[1] - e[0])
nguyen["f01_model"] = model
nguyen["diff_%"] = (nguyen.f01_model / nguyen.f01_GHz - 1) * 100
print(nguyen[["label", "f01_GHz", "f01_model", "diff_%"]].round(4))
# END SOLUTION

# %% [markdown]
# **Exercise C2.** Plot the spectrum of device A against flux from 0 to 1, and the potential with its wavefunctions at
# half flux (`plot_evals_vs_paramvals` and `plot_wavefunction` do most of the work). Explain in two sentences why f01
# is so low at half flux.

# %%
# BEGIN SOLUTION
a = nguyen.iloc[0]
fl = scq.Fluxonium(EJ=a.EJ_GHz, EC=a.EC_GHz, EL=a.EL_GHz, flux=0.5, cutoff=120)
fig, axes = plt.subplots(1, 2, figsize=(11, 3.6))
fl.plot_evals_vs_paramvals("flux", np.linspace(0, 1, 81), evals_count=5, subtract_ground=True, fig_ax=(fig, axes[0]))
fl.plot_wavefunction(which=[0, 1, 2], mode="real", fig_ax=(fig, axes[1]))
plt.tight_layout()
# END SOLUTION

# %% [markdown] answer
# At half flux the potential has two degenerate wells at φ ≈ ±π, and the two lowest states are the symmetric and
# antisymmetric combinations of the states in those wells. Their splitting comes from tunnelling through the barrier,
# which is exponentially small in √(EJ/EC), so f01 is a few hundred MHz while f12 is several GHz. Nguyen's fits
# reproduce their own f01 within 1 % for eight of the nine devices and within 2.2 % for device H, a good check that
# the stored EJ, EC and EL are the ones the paper used.

# %% [markdown]
# ## Going further
#
# The [Coherence Vault website](https://mvwf.github.io/MARQUIS_Q_VAULT/#/levels) has an interactive version of Parts A to C
# that runs in the browser. It solves the same Hamiltonians and is tested against scqubits. Try loading other devices
# there, then come back and check a surprising one here.

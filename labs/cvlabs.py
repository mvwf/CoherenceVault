"""Helpers for the Coherence Vault student labs.

Two kinds of helpers live here.

* Loaders read the database tables that `scripts/build.py` writes to `data/build/`. They return pandas
  DataFrames with the same columns as the CSV files, so anything you learn here also works on the CSVs
  directly.
* Simulators produce SYNTHETIC measurement data (T1 decays, Ramsey fringes, resonator S21 sweeps) with
  realistic noise. Coherence Vault does not yet hold raw traces, so the labs seed the simulators with real
  Coherence Vault values and ask you to recover them. Synthetic data is for practice only and never enters the
  database.

The fitting itself is left to you in the notebooks.
"""
from __future__ import annotations

import sqlite3
from pathlib import Path

import numpy as np
import pandas as pd


# ---------------------------------------------------------------- loading the database

def repo_root() -> Path:
    """Return the Coherence Vault checkout that contains this file."""
    for parent in Path(__file__).resolve().parents:
        if (parent / "data" / "build" / "cvault_measurements.csv").exists():
            return parent
    raise FileNotFoundError("Could not find data/build/ above labs/. Run the labs from a Coherence Vault clone.")


def _build_dir() -> Path:
    return repo_root() / "data" / "build"


def load_measurements(current_only: bool = True) -> pd.DataFrame:
    """One row per headline number, joined with its device and paper.

    `current_only` drops values that a later version of the paper superseded.
    """
    df = pd.read_csv(_build_dir() / "cvault_measurements.csv")
    if current_only:
        df = df[df["status"] == "current"].reset_index(drop=True)
    return df


def load_series(citekey: str | None = None, series_id: str | None = None,
                current_only: bool = True) -> pd.DataFrame:
    """One row per point of a per-device table or a curve (for example Qi vs photon number)."""
    df = pd.read_csv(_build_dir() / "cvault_series_points.csv")
    if current_only:
        df = df[df["status"] == "current"]
    if citekey is not None:
        df = df[df["citekey"] == citekey]
    if series_id is not None:
        df = df[df["series_id"] == series_id]
    return df.reset_index(drop=True)


def load_parameters() -> pd.DataFrame:
    """One row per qubit or resonator with its stored circuit parameters and coherence side by side.

    Columns carry their unit in the name (f01_GHz, anharmonicity_MHz, EJ_GHz, EC_MHz, EL_GHz, EJ_EC_x, ...). Only
    values a paper printed are here, and the `sources` column says where each row's numbers are.
    """
    return pd.read_csv(_build_dir() / "cvault_parameters.csv")


def load_sources() -> pd.DataFrame:
    """One row per paper, with its tier, version and whether a person has verified it."""
    return pd.read_csv(_build_dir() / "cvault_sources.csv")


def load_sub_devices() -> pd.DataFrame:
    """One row per chip, cooldown or table row that a paper reports separately."""
    return pd.read_csv(_build_dir() / "cvault_sub_devices.csv")


def connect() -> sqlite3.Connection:
    """Open the SQLite build of the database (tables plus the views measurements_flat and series_points_flat)."""
    path = _build_dir() / "cvault.sqlite"
    if not path.exists():
        raise FileNotFoundError(f"{path} is not built yet. From the repository root run: python scripts/build.py")
    con = sqlite3.connect(path)
    if not con.execute("SELECT 1 FROM sqlite_master WHERE name = 'measurements_flat'").fetchone():
        con.close()
        raise FileNotFoundError(f"{path} is empty or stale. From the repository root run: python scripts/build.py")
    return con


# ---------------------------------------------------------------- synthetic instruments

def simulate_t1(T1: float, delays: np.ndarray, n_shots: int = 1000, pi_fidelity: float = 0.99,
                readout_fidelity: tuple[float, float] = (0.97, 0.92),
                rng: np.random.Generator | None = None) -> np.ndarray:
    """SYNTHETIC T1 experiment: pi pulse, wait, single-shot readout, repeated `n_shots` times per delay.

    Returns the fraction of shots read as "excited" at each delay. The readout fidelities
    (F_g, F_e) mix the ground and excited state, so the curve is A exp(-t/T1) + B with A < 1 and B > 0,
    and each point carries binomial (shot) noise. `delays` and `T1` must share a unit.
    """
    rng = np.random.default_rng() if rng is None else rng
    delays = np.asarray(delays, dtype=float)
    p_e = pi_fidelity * np.exp(-delays / T1)
    f_g, f_e = readout_fidelity
    p_read_e = f_e * p_e + (1 - f_g) * (1 - p_e)
    return rng.binomial(n_shots, p_read_e) / n_shots


def simulate_ramsey(T2: float, detuning: float, delays: np.ndarray, n_shots: int = 1000,
                    readout_fidelity: tuple[float, float] = (0.97, 0.92),
                    rng: np.random.Generator | None = None) -> np.ndarray:
    """SYNTHETIC Ramsey experiment with exponential dephasing and a drive detuned by `detuning`.

    Units are consistent pairs, for example T2 and delays in us with detuning in MHz.
    """
    rng = np.random.default_rng() if rng is None else rng
    delays = np.asarray(delays, dtype=float)
    p_e = 0.5 * (1 - np.exp(-delays / T2) * np.cos(2 * np.pi * detuning * delays))
    f_g, f_e = readout_fidelity
    p_read_e = f_e * p_e + (1 - f_g) * (1 - p_e)
    return rng.binomial(n_shots, p_read_e) / n_shots


def simulate_s21_notch(freqs: np.ndarray, fr: float, Qi: float, Qc: float, phi: float = 0.0,
                       a: float = 1.0, alpha: float = 0.0, tau: float = 0.0, noise: float = 0.0,
                       rng: np.random.Generator | None = None) -> np.ndarray:
    """SYNTHETIC complex transmission of a resonator side-coupled to a feedline (notch geometry).

    Uses the model of Probst et al., Rev. Sci. Instrum. 86, 024706 (2015):

        S21 = a e^{i alpha} e^{-2 pi i f tau} [1 - (Ql/|Qc|) e^{i phi} / (1 + 2i Ql (f/fr - 1))]

    with 1/Ql = 1/Qi + cos(phi)/|Qc|. `Qc` is |Qc|, `phi` is the impedance-mismatch angle (rad),
    `a` and `alpha` the line's gain and phase, `tau` the cable delay (in 1/[freq] units, so seconds
    when `freqs` is in Hz). `noise` is the standard deviation of complex Gaussian noise added to each
    point, relative to `a`.
    """
    rng = np.random.default_rng() if rng is None else rng
    freqs = np.asarray(freqs, dtype=float)
    Ql = 1.0 / (1.0 / Qi + np.cos(phi) / Qc)
    resonator = 1 - (Ql / Qc) * np.exp(1j * phi) / (1 + 2j * Ql * (freqs / fr - 1))
    s21 = a * np.exp(1j * alpha) * np.exp(-2j * np.pi * freqs * tau) * resonator
    if noise:
        s21 = s21 + a * noise * (rng.standard_normal(freqs.size) + 1j * rng.standard_normal(freqs.size)) / np.sqrt(2)
    return s21

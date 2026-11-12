# labs

These are hands-on notebooks that teach students to pull coherence data from Coherence Vault and to fit T1 and resonator quality factors. Each lab mixes worked examples with exercises, and every exercise is built on real numbers from the database.

**Start with Lab 1, then do Labs 2, 3 and 4 in any order.**

| Lab | What students do | Data | Time |
|---|---|---|---|
| [1. Pulling data](01_pull_data.ipynb) | Load and filter the database, read the trust labels, check Q = 2πfT1 on a published table | Headline values, Place et al. Supplementary Table 1 | 45 min |
| [2. Fitting T1](02_fit_T1.ipynb) | Fit decays, choose delays, test error bars with pulls, fit Ramsey T2, compare T1 drift with a stated average, convert T1 to Q | Synthetic decays seeded with Somoroff et al. T1, their 48 repeated T1 and T2R values | 90 min |
| [3. Fitting resonator Q](03_fit_resonator_Q.ipynb) | Calibrate cable delay, fit S21 circles, see how coupling limits Qi, fit TLS power dependence, extract a surface loss tangent | Synthetic S21 seeded with Crowley et al. Qi, their Qi vs photon number and 112-resonator Q_TLS0 vs p_MS | 2 h |
| [4. Qubit energy levels](04_qubit_levels.ipynb) | Build transmons and fluxonium in [scqubits](https://scqubits.readthedocs.io) from stored EJ, EC and EL, compare the model with measured f01, see why EJ/EC is large and what it costs in anharmonicity | Paik et al. Table I, Nguyen et al. Table I, every Coherence Vault transmon with α, EC and EJ/EC | 75 min |

## Set up

The labs need a few more packages than the database scripts. From the repository root, run

```bash
python3 -m venv .venv-labs && source .venv-labs/bin/activate
pip install -r labs/requirements.txt
python scripts/build.py          # only needed for the SQL cell in Lab 1
jupyter lab labs/
```

The notebooks find the database themselves, so open them from inside a clone of this repository.

## Synthetic data and real data

Coherence Vault does not yet hold raw measurement traces. Therefore the fitting exercises use simulators in [`cvlabs.py`](cvlabs.py) that produce realistic T1 decays, Ramsey fringes and resonator sweeps, with shot noise, readout errors, cable delay and impedance mismatch. Each simulator is seeded with a value read from the database, so students recover a real number. The later parts of each lab then use real published curves.

The real curves include points digitized from figures (tier C). Lab 2 shows why this matters, because the mean of the digitized T1 points is 4% below the value the authors printed.

**Numbers that students compute in these labs are analysis and never enter Coherence Vault, which stores only what a source printed.**

## For instructors

Each lab is written once, as a plain Python file in [`src/`](src/), and a script turns it into two notebooks. Students get `labs/NN_*.ipynb`, with each solution replaced by `# YOUR CODE HERE`. Instructors get `labs/solutions/NN_*.ipynb`, which also holds the discussion answers. Remove the `solutions/` folder from the copy you hand out if students should not see it.

To change a lab, edit its source and rebuild.

```bash
python labs/tools/build_notebooks.py           # rewrite both notebooks
python labs/tools/build_notebooks.py --check   # what CI runs
```

Editing the source rather than the notebook keeps pull requests readable. CI ([`.github/workflows/labs.yml`](../.github/workflows/labs.yml)) checks that the notebooks match their sources and runs every solution notebook from start to finish, so a change to the database that breaks a lab shows up in the pull request.

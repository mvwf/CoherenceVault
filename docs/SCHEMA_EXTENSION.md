# Schema extension for per-device data, curves and fits

Draft of 2026-10-29, for review before the Stream A extraction pipeline is built. Every existing record
stays valid because each new block is optional.

**Status.** `conditions`, `series` and `pending_figures` are implemented in `schema/vocab.yaml`,
`validate.py`, `build.py` and `vor_queue.py`, and documented in `schema/schema.md`, which is the
reference for the record format. `fits` and `design` (sections 5 and 6) are still proposals. The
decisions in section 10 were taken on 2026-10-29 as proposed.

## 1. Why now

The current schema stores one number per device population and statistic, for example "median T1 over
17 transmons". However, most coherence papers report far more than that. They give a table of every
qubit, a histogram of T1 over time, Qi against photon number for each resonator, or a TLS model fit with
its parameters. Today those either go into `notes` as free text or are dropped. Because the extraction
pipeline will read hundreds of papers, every paper read with the current schema would have to be read
again later to recover them. **Extend the schema before scaling extraction, so that each paper is read
once.**

The extension serves four questions the summary values cannot answer.

1. How wide is the spread across devices from one process, and not only the best device?
2. How does loss depend on photon number, temperature and frequency, so that TLS and quasiparticle
   contributions can be compared across labs?
3. Which model parameters (F tan delta, n_c, beta, Q_other) did each paper fit, and to which data?
4. Under which conditions was each number measured, in a form a query can filter on?

## 2. What is added

| Block | Lives in | Holds | Replaces |
| --- | --- | --- | --- |
| `conditions` | any measurement, series or fit | temperature, photon number, frequency, power, pulse count as typed fields | free text in `notes` |
| `series` | new list in the source file | many values of one quantity, either one per sub-device or swept against a variable | dropped tables and figures |
| `fits` | new list in the source file | a named model, the series it was fitted to, and its parameters | `fit_parameter` measurements with no grouping |
| `design` | any device | designed or simulated parameters (EJ, EC, participation ratios, geometry) | free text in device `notes` |

The existing `measurements` list keeps its role. It holds the headline values a paper states, such as
best and median, exactly as written. A series never replaces those values. When a paper gives both a
median and the table it came from, Q-Vault stores both, and `build.py` can check that they agree.

## 3. Conditions

A `conditions` mapping may be added to any measurement, series or fit. Every key is optional, and only
conditions the source states are recorded.

```yaml
conditions:
  temperature_mK: 10         # mixing chamber, unless notes say otherwise
  photon_number: 1           # mean intracavity photon number, n-bar
  freq_GHz: 4.52
  power_dBm: -140            # at the device, as the source states it
  n_pulses: 128              # for T2CPMG and T2DD
  flux_Phi0: sweet_spot      # sweet_spot, or a value in units of Phi_0
```

The allowed keys and their units go in a new `conditions` section of `schema/vocab.yaml`, so the
validator can reject a misspelled key. **Typed conditions turn "measured near single-photon power"
from a note into a filter.**

## 4. Series

A series is a list of points for one quantity on one device entry. There are two kinds.

* `per_device` points are labelled with the paper's own name for each sub-device (Q1, R3, "chip B").
  This is the form for a table of every qubit.
* `sweep` points carry the value of an independent variable `x`. This is the form for Qi against photon
  number, T1 against frequency or time, or Q against temperature.

```yaml
series:
  - id: S1
    device: D2                       # device entry this series belongs to
    kind: sweep                      # sweep or per_device
    quantity: Qi                     # see section 7 for why this is not Qi_SP or Qi_HP
    unit: '1'
    x: {variable: photon_number, unit: '1'}
    label: R3                        # optional, which sub-device of D2 was swept
    columns: [x, value, err]         # err is optional, in the unit of value
    points:                          # illustrative values, not data
      - [0.8, 1.1e6, 0.1e6]
      - [12, 1.6e6, 0.1e6]
      - [2.1e5, 4.9e6, 0.3e6]
    method: digitized                # table, text or digitized
    digitization: {figure: Fig. 3b, tool: WebPlotDigitizer 4.7, axis_check: 'x and y ticks within 2%',
                   pdf_sha256: 77c1..., page: 5}
    conditions: {temperature_mK: 15}
    data_location: Fig. 3b
    source_version: VoR
    status: current
    notes: free text
```

A `per_device` series uses `columns: [label, value, err]` and leaves out `x`. Each label must be listed
in the device entry's new optional `labels` list, so that T1 and T2 series for the same qubits can be
joined.

Large series do not belong inline. A series with more than 200 points, for example T1 against time
over a week, goes in `data/series/<citekey>/<series id>.csv` with the same columns and is referenced by
`points_file`. The CSV is still L0 data, so it is in git and reviewed in the pull request.

### Provenance per series

* `method: table` or `text` means the points were read as printed. They count as Tier B.
* `method: digitized` means the points were read off a figure. They count as Tier C, and a
  `digitization` block is required, so that a reviewer can repeat the digitization on the same page of
  the same PDF.
* The record's `curation.tier` keeps describing what was read. `build.py` writes the tier per point,
  so that a query can exclude digitized points.

**A digitized point is never stored as a measurement, and a value from a table is never marked as
digitized.**

## 5. Fits

A fit groups the parameters of one model, so that parameters fitted together are not read separately.
It may point at a Q-Vault series. When the paper reports a fit without showing the data, it has no
series and the parameters stand alone.

```yaml
fits:
  - id: F1
    device: D2
    model: tls_power                 # schema/vocab.yaml fit_models
    series: [S1]                     # optional, the data the paper fitted
    fitted_by: source                # source (the paper's fit) or qvault (refit, Tier A only)
    params:                          # illustrative values, not data
      F_tan_delta_TLS: {value: 7.0e-7, err: 0.5e-7, unit: '1'}
      n_c: {value: 40, unit: '1'}
      beta: {value: 0.38, unit: '1'}
      Q_other: {value: 5.2e6, unit: '1'}
    conditions: {temperature_mK: 15}
    data_location: Table II
```

The first fit models, with their required and optional parameters, are proposed as follows.

| Model | Equation family | Parameters |
| --- | --- | --- |
| `tls_power` | 1/Qi = F tan delta / (1 + n/n_c)^beta + 1/Q_other | F_tan_delta_TLS, n_c, beta, Q_other |
| `tls_temperature` | adds tanh(h f / 2 k T) | F_tan_delta_TLS, Q_other, T_ref_mK |
| `tls_frequency_shift` | resonance shift with temperature | F_tan_delta_TLS |
| `mattis_bardeen` | kinetic inductance and qp loss with temperature | Tc_K, Delta_ueV, alpha_kinetic |
| `participation_loss` | 1/Q = sum of p_i tan delta_i | p_MA, p_SA, p_MS, p_bulk, tan_delta_MA, tan_delta_SA, tan_delta_MS, tan_delta_bulk |
| `qp_tunneling` | parity switching or T1 with qp density | x_qp, Gamma_parity |

**Keeping only what the paper fitted, and refitting only when raw data exists, keeps Tier B honest.**
A Q-Vault refit is Tier A, needs the raw data as an asset (see `docs/DATABASE_PLAN.md`), and sets
`fitted_by: qvault`.

## 6. Design parameters

Participation ratios and Hamiltonian parameters are what make losses in different geometries
comparable. Therefore a device may carry a `design` mapping, with values the source states either as
designed or as simulated.

```yaml
design:
  EJ_GHz: {value: 15.2}
  EC_GHz: {value: 0.21}
  p_SA: {value: 1.1e-3, method: simulated, data_location: Supplement Table S2}
  center_width_um: {value: 10}
  gap_um: {value: 6}
```

Measured values never go here. A measured EC, for example, is still a measurement.

## 7. Vocabulary changes

New quantities. `Qi` and `Qc` are needed for a sweep, because there the photon number is in `x` and
the `_SP`, `_LP` and `_HP` suffixes no longer apply. The existing `Qi_SP`, `Qi_LP` and `Qi_HP` stay as
they are for headline values.

| Quantity | Unit | Meaning |
| --- | --- | --- |
| `Qi` | 1 | Resonator internal Q at the condition given by `x` or `conditions` |
| `Qc` | 1 | Resonator coupling Q |
| `Gamma1` | 1/us, 1/s | Relaxation rate, for papers that report rates rather than times |
| `Gamma_phi` | 1/us, 1/s | Pure dephasing rate |
| `F_tan_delta_TLS` | 1 | TLS loss at zero power and temperature, with filling factor |
| `n_c` | 1 | Critical photon number of the TLS saturation fit |
| `beta` | 1 | Saturation exponent of the TLS fit |
| `Q_other` | 1 | Power-independent loss term of the TLS fit |
| `p_MA`, `p_SA`, `p_MS`, `p_bulk` | 1 | Participation ratios of the interfaces and of the bulk |
| `Tc` | K | Superconducting critical temperature of the film |

New controlled lists are `series_kinds` (`sweep`, `per_device`), `series_methods` (`table`, `text`,
`digitized`), `series_columns`, `x_variables` (`photon_number`, `power`, `temperature`, `freq`,
`time`, `flux`, `n_pulses`, `delay`) each with allowed units, and `conditions`. Of the quantities above,
`Qi`, `Qc`, `Gamma1` and `Gamma_phi` are implemented. The fit and design quantities and `fit_models`
come with sections 5 and 6.

## 8. Validator and build

`validate.py` gains these checks.

* Every series point has the number of entries its `columns` list declares, and every value is a number.
* `per_device` labels exist in the device's `labels` list. `sweep` series have an `x` with a known
  variable and unit.
* `method: digitized` requires a `digitization` block.
* A fit's series ids exist, and its parameters match the model's list in the vocabulary.
* The T2 <= 2 T1 check also runs label by label, when T1 and T2 series of the same device share labels.
  A violation is an error, as it is today.
* When a record has both a stated median and the `per_device` series it came from, a disagreement over
  5% is a warning, because rounding and excluded devices are common.

`build.py` adds these tables to `qvault.sqlite` and the CSV views. The first two are implemented.

| Table | One row per | Main columns |
| --- | --- | --- |
| `series_points` | point | citekey, series_id, device_id, label, quantity, x_variable, x, x_si, value, value_si, err, method, tier, status, plus condition columns |
| `series_summary` | per_device series | n, n_qualified, min, median, mean and max in SI, marked derived |
| `fits` | fit | citekey, fit_id, device_id, model, fitted_by, series ids |
| `fit_params` | parameter | citekey, fit_id, param, value, err, unit |

The `measurements` table also gains one column per condition.

Derived summaries, such as the median or spread of a `per_device` series, are computed in the build
and labelled as derived, never written back into the YAML.

## 9. What changes for curators

The `/curate` skill gains one step after the headline values. For each table in the paper and the
supplement, store it as a series. For each figure that carries data not in a table, either digitize it
or record it under `pending_figures` with its location, so that it shows up in `logs/vor_queue.csv`
as a `digitize` task. **Recording that a figure exists is cheap, and it means no figure is forgotten
even when it is not digitized at once.**

## 10. Decisions (taken 2026-10-29 as proposed)

1. **Scope of digitizing.** Digitize every data-bearing figure now, or record `pending_figures` and
   digitize only the high-value ones (Qi against photon number, T1 distributions) at first. The second
   is proposed.
2. **Digitization tool.** WebPlotDigitizer by hand gives the best control. An automated digitizer
   driven by Claude is faster but needs a person to check each figure. A mix is proposed, with Claude
   proposing points and the reviewer checking them against the figure in the pull request.
3. **Inline limit.** 200 points before a series moves to a CSV file.
4. **Gamma versus T.** Store rates as rates when the paper reports rates (proposed), or convert them
   to times at extraction.
5. **Order of work.** Implement the vocabulary and validator for `conditions` and `series` first, then
   pilot them on 3 seed papers with rich tables (for example a resonator paper with Qi against photon
   number, a per-qubit T1 table, and a fluxonium paper with a T1 against frequency sweep) before
   writing `fits` and `design`.

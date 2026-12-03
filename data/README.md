# data

This folder is the database. People edit the records in `sources/`. The tables in `build/` are generated from them and never edited by hand.

**To browse the data, open a CSV in [`build/`](build/). To see where a number came from, open its paper's record in [`sources/`](sources/).**

## `sources/`, one record per paper

Each file is named after the paper's citekey (first author, year, first title word), for example [`place2020new.yaml`](sources/place2020new.yaml). A record has four parts.

| Part | What it says |
|---|---|
| `curation` | Which version of the paper was read (journal version or an arXiv version), the tier, who curated it and whether a person has verified it |
| `devices` | What was measured: device type, base metal, substrate, junction, frequency range and how many devices. `sub_devices` lists individual chips or cooldowns, with fabrication details such as surface treatment or etch |
| `measurements` | The headline numbers. Each has a quantity (T1, T2E, Qi, tan_delta and others), a value and unit, a statistic (best, median, mean and others) and a `data_location` such as "Table I" |
| `series` | Lists of points, for example Qi at each photon number or T1 for each of 20 devices. A digitized figure also names the tool and settings used |

A short example of one measurement:

```yaml
- device: D1
  quantity: T1
  value: 0.36
  unit: ms
  statistic: best
  data_location: Main text, Device 18
```

The full format is in [`schema/schema.md`](../schema/schema.md), and the allowed words are in [`schema/vocab.yaml`](../schema/vocab.yaml).

## `build/`, the generated tables

`scripts/build.py` flattens all records into these tables. Each row also repeats the device and paper details, so that a table can be filtered on its own.

| File | One row per |
|---|---|
| [`cvault_measurements.csv`](build/cvault_measurements.csv) | headline number |
| [`cvault_sources.csv`](build/cvault_sources.csv) | paper |
| [`cvault_sub_devices.csv`](build/cvault_sub_devices.csv) | individual chip or cooldown |
| [`cvault_series_points.csv`](build/cvault_series_points.csv) | point in a series |
| [`cvault_series_summary.csv`](build/cvault_series_summary.csv) | series, with its count, minimum, median, mean and maximum |

`cvault.sqlite` holds the same tables as a database for the query website. It is rebuilt locally and not stored in git.

The published website also serves these tables as plain files at `https://mvwf.github.io/CoherenceVault/data/csv/<name>.csv`, so a script can read them without a copy of the repository. Its Python page has ready-made notebooks.

Values are stored in the unit the paper used. The column `value_si` converts them to SI units, so that numbers from different papers can be sorted together. Rates are the one exception to a plain unit change. For `Gamma1` and `Gamma_phi`, `value_si` is the decay rate 1/T in 1/s, so a rate the paper printed as Gamma/2pi is multiplied by 2 pi. The column `basis` says which kind of number a `Gamma1`, `Gamma_phi`, `tan_delta` or `EJ` row is (a decay rate or Gamma/2pi, a whole-mode or intrinsic loss tangent, a whole SQUID's EJ or one junction's), see "Bases" in [`schema/schema.md`](../schema/schema.md).

# Coherence Vault record schema

A Coherence Vault record is one YAML file per source in `data/sources/<citekey>.yaml`. The bibliographic
facts about the source live only in `bib/cvault.bib` under the same citekey. Keeping them apart
means the citation can be corrected (for example when a preprint is published) without touching
any extracted numbers, and the numbers can be corrected without touching the citation.

## Source file

```yaml
citekey: place2020new            # must equal the file name and a key in bib/cvault.bib
institution: Princeton University
pi_lab: Houck                    # optional: whose lab the paper is from, shown as "Place et al. (Houck lab)".
                                 # Defaults to the last author's family name; set it when the last author is not
                                 # the PI (consortium lists, alphabetical order) or two groups share the work
                                 # ("Houck and de Leon").
key_variable: Base metal Ta vs Nb # what the paper varied, in a few words
curation:
  source_read: Published full text (PMC)   # what was actually read
  source_version: VoR                      # VoR, or arXiv:XXXX.XXXXXvN
  tier: B                                  # A, B, C or D, see schema/vocab.yaml
  curated_by: Claude (seed batch, claude.ai session)
  curated_date: '2026-10-29'
  human_verified: false                    # set true only after a person checks every number
devices:
  - id: D1                                 # unique within this file
    type: transmon                         # schema/vocab.yaml device_types
    architecture: 2D
    base_metal: Ta
    base_metal_phase: alpha
    substrate: c-plane sapphire
    junction_stack: Al/AlOx/Al
    junction_method: Manhattan
    freq_GHz_min: 3.1
    freq_GHz_max: 5.5
    n_devices: 17
    notes: free text
measurements:
  - device: D1
    quantity: T1                           # schema/vocab.yaml quantities
    value: 0.36
    unit: ms
    statistic: best                        # schema/vocab.yaml statistics
    qualifier: '>'                         # optional, one of > < ~
    uncertainty: 0.01                      # optional, same unit as value
    data_location: Main text, Device 18    # where in the source the number is
    source_version: VoR                    # optional, defaults to curation.source_version
    status: current                        # optional, current (default) or superseded
    labels: ['18']                         # optional, which sub-devices (device labels) the value covers
    n: 17                                  # optional, how many devices a median, mean or range covers
    per_device_statistic: time_avg         # optional, what each device contributes to a median or mean
    notes: free text
```

`n` and `per_device_statistic` make a population statistic exact. For example "the mean over 45 qubits of
each qubit's maximum Q" is `statistic: mean`, `n: 45`, `per_device_statistic: max_single`, while the mean of
the same qubits' time-averaged Q is a different number with `per_device_statistic: time_avg`. Without them two
such values look like duplicates, and a stated median over 14 devices is compared with a table that lists only 5.

## Conditions

Any measurement or series may carry a `conditions` mapping with the conditions the source states.
Every key is optional, and the allowed keys are listed under `conditions` in `schema/vocab.yaml`.

```yaml
conditions:
  temperature_mK: 10         # mixing chamber unless notes say otherwise
  photon_number: 1           # mean intracavity photon number
  freq_GHz: 4.52
  power_dBm: -140            # at the device, as the source states it
  n_pulses: 128              # integer, for T2CPMG and T2DD
  flux_Phi0: sweet_spot      # a number in units of Phi_0, or sweet_spot
```

## Bases

Some quantities hold numbers of different kinds under one name, so a measurement or series of these quantities must
carry a `basis` that says which kind it is. The allowed values are listed under `bases` in the quantity's
`schema/vocab.yaml` entry, and the validator rejects a missing or unknown basis and a basis on any other quantity.
When neither the record notes nor the source say, write `basis: unstated`. Never guess.

| Quantity | Basis | The stored number is |
| --- | --- | --- |
| `Gamma1`, `Gamma_phi` | `decay_rate` | the decay rate Gamma = 1/T itself (printed in 1/s or rad/s, or defined as 1/T1, or 1/T2 - 1/(2 T1)) |
| | `decay_rate_over_2pi` | Gamma/2pi, an ordinary frequency (printed as Gamma/2pi = 1.2 MHz, or Gamma = 2pi x 1.2 MHz), so 1/T = 2 pi x value |
| | `unstated` | a rate in Hz, kHz or MHz whose 2 pi convention the source does not give |
| `tan_delta` | `mode` | the loss of a whole mode, or one channel's share of it, with no participation divided out (F delta_TLS, 1/Q_TLS0, low-power 1/Qi, 1/(omega T1)). Comparable with 1/Q |
| | `intrinsic` | the loss tangent of one material, layer, interface, junction barrier or circuit element, with its participation divided out (interface and bulk substrate loss tangents, an oxide delta0, a fluxonium 1/Q_cap) |
| | `unstated` | the source does not say |
| `EJ` | `element` | the EJ of the device's whole Josephson element: a single junction, or a SQUID's EJ1 + EJ2, EJmax, tuning range or effective EJ at a stated flux |
| | `per_junction` | the EJ of one junction of a SQUID or of a loop or array of several junctions (EJ1, EJ2, the large junctions of a flux qubit, a SNAIL junction) |
| | `unstated` | the source does not say |

```yaml
- {device: D1, quantity: Gamma1, basis: decay_rate_over_2pi, value: 1.1946, unit: 1/us, statistic: single, data_location: Appendix C 3}
- {device: D1, quantity: EJ, basis: per_junction, value: 2.465, unit: GHz, statistic: reported, data_location: Sec. II A, notes: Smaller SQUID junction (JJ1).}
```

The basis classifies a number and never changes it. Therefore adding or correcting a basis is a notes-type change,
logged in `logs/curation_log.csv` and not in `logs/version_log.csv`. Two per-junction EJ of one SQUID stay two rows. Their sum is
not stored, because it is a computed value, but a note may give it as the curator's check.

**What the build does with it.** `build.py` writes a `basis` column in `cvault_measurements.csv`,
`cvault_series_points.csv` and `cvault_series_summary.csv`. For `Gamma1` and `Gamma_phi`, `value_si` (and
`uncertainty_si`, `err_si` and the summary statistics) is the decay rate 1/T in 1/s: a `decay_rate_over_2pi` value is
multiplied by 2 pi, a `decay_rate` value is converted as it is, and an `unstated` value stays as printed, which is the
decay rate or 1/(2 pi) of it. Filter on `basis` before comparing an unstated rate with 1/T1. A `tan_delta` comparison
should keep `mode` and `intrinsic` apart, because they differ by the participation ratio (up to 10^9 across the
database). The parameter sheet (`cvault_parameters.csv`) puts only `element` values in its EJ cell, so a SQUID whose
paper gives only EJ1 and EJ2 has an empty EJ cell rather than one junction's value.

**Why a field and not new quantities.** A single `basis` field changes no quantity name, so every existing query on
`tan_delta`, `Gamma1` or `EJ` still finds all its rows and can then split them, and the website needs no change. New
quantities such as `tan_delta_intrinsic` or `EJ1`/`EJ2` would have split each family across names and left the old
name with mixed meaning for rows nobody reclassified. A junction label or condition would have covered EJ only. The
same field also covers the next quantity whose meaning depends on a convention, by adding `bases` to its vocabulary entry.

## Series

A series holds many values of one quantity on one device entry, either one per sub-device
(`per_device`) or swept against an independent variable (`sweep`). Store every table and every
digitized curve as a series. Keep the headline values the paper states (best, median) as measurements
too, because the validator compares them.

```yaml
devices:
  - id: D1
    type: transmon
    sub_devices:                    # the paper's sub-devices, needed by per_device series
      - label: Q1                   # the paper's name for it, unique in this device
        physical: chip3-Q1          # optional, the same physical device across thermal cycles
        cooldown: 1                 # optional, only when the source numbers the cooldowns
        attributes: {geometry: double_pad, piranha_clean: true, spr: 6.4e-4}   # schema/vocab.yaml sub_device_attributes
      - label: Q2
        physical: chip3-Q2
        attributes: {geometry: double_pad, piranha_clean: false}
      - label: Q3
series:
  - id: S1                          # unique within this file
    device: D1
    kind: per_device                # per_device or sweep, schema/vocab.yaml series_kinds
    quantity: T1
    unit: us
    statistic: time_avg             # optional, default single
    columns: [label, value, err]    # from schema/vocab.yaml series_columns, value always required
    points:
      - [Q1, 212, 9]
      - [Q2, 187, 12]
      - [Q3, 240, null]             # null leaves an optional column empty
    method: table                   # table, text or digitized
    data_location: Table S2
    conditions: {temperature_mK: 10}
    source_version: VoR             # optional, defaults to curation.source_version
    status: current                 # optional, current (default) or superseded
    notes: free text
  - id: S2
    device: D1
    kind: sweep
    label: Q2                       # optional, which sub-device was swept
    quantity: T1
    unit: us
    x: {variable: freq, unit: GHz}  # schema/vocab.yaml x_variables
    columns: [x, value]
    points_file: S2.csv             # data/series/<citekey>/S2.csv with header "x,value"
    method: digitized
    digitization: {figure: Fig. 4b, tool: WebPlotDigitizer 4.7, page: 6}
    data_location: Fig. 4b
pending_figures:                    # data-bearing figures not digitized yet, each becomes a digitize task
  - {figure: Fig. 5, what: Qi vs photon number for 8 resonators}
```

Points are written either inline (up to 200) or in a CSV file under `data/series/<citekey>/` whose
header equals `columns`. A `qualifier` column takes `>`, `<`, `~` or an empty value. Digitized points
are Tier C in the build whatever the record tier, and `method: table` or `text` points take the
record tier.

A device may give a plain `labels: [Q1, Q2]` list instead of `sub_devices` when the source says nothing
that tells the sub-devices apart. It cannot give both. Attributes come only from
`sub_device_attributes` in `schema/vocab.yaml`, each with a type (boolean, number, text, or enum). Leave
an attribute out when the source does not state it, and set a boolean to `false` only when the source
says so, for example a blank cell in a table of process flags. `build.py` writes every sub-device to
`cvault_sub_devices.csv` and joins its attributes onto each of its series points, so a query can
compare, for example, T1 with and without a piranha clean.

## Qubit design and fabrication

A device may carry a `qubit` mapping (qubit device types only) and a `fabrication` mapping (any device).
Both describe the whole device entry in the paper's own terms, and both need a `data_location`, because a
process step is a fact read from the paper just like a number. A difference between sub-devices (one etch
for some devices, another for the rest) stays in the sub-device `attributes`, and the block leaves that
field out and explains it in `details`. Leave out anything the paper does not state. The fields and their
allowed values are `qubit_fields` and `fabrication_sections` in `schema/vocab.yaml`.

```yaml
devices:
  - id: D1
    type: transmon
    qubit:
      tunability: fixed_frequency        # fixed_frequency, flux_tunable, gate_tunable, mixed
      junction_config: single_junction   # single_junction, symmetric_squid, asymmetric_squid, ...
      capacitor_geometry: double_pad
      readout: planar_resonator
      purcell_filter: true
      data_location: Supplementary Note 1
    fabrication:
      data_location: Methods (Tantalum deposition and lithography)
      source_version: VoR                # optional, defaults to curation.source_version
      facility: Princeton MNFC
      substrate: {material: sapphire, orientation: c-plane, thickness_um: 530, preparation: [piranha, oxygen_plasma]}
      base_film: {material: Ta, phase: alpha, deposition: sputter, deposition_temp_C: 500, thickness_nm: 200}
      patterning: {lithography: laser_direct_write, etch: wet}
      junction: {stack: Al/AlOx/Al, method: manhattan, lithography: ebeam, deposition: ebeam_evaporation,
                 ion_clean: true, oxidation: 15 min at 200 mbar}
      post_treatment: {steps: [solvent_clean, piranha]}
      packaging: {enclosure_material: al_coated_cu, magnetic_shield: true, ir_shielding: true, wirebonded: true}
      notes: free text
```

Every section also takes `details`, free text in the paper's words for recipes, tools and settings.
`deposition_temp_C` takes a number or `room_temperature`. A `list` field takes several values in order.
`build.py` writes each field as a column (`qubit_tunability`, `fab_base_film_deposition`, ...) of
`cvault_devices.csv`, `measurements_flat` and `series_points_flat`. `vor_queue.py` lists a `fabrication`
task for every record that has a device without a fabrication block or a qubit without a qubit block.

### Circuit fields and the resonator block

The website draws a circuit schematic of each qubit and resonator device from its record (`web/schematic.js`). For that,
the `qubit` block takes optional circuit fields (allowed values in `schema/vocab.yaml`, `qubit_fields`):
`readout_resonator` (quarter- or half-wave CPW, CPW of unstated length, lumped LC, 3D cavity), `readout_coupling`,
`feedline_coupling`, `readout_port` (hanger, inline transmission, reflection), `purcell_filter_type`, `drive_line`,
`drive_line_filter`, `flux_bias` (on-chip line, external coil, or both), `ground_connection` (floating or grounded),
`qubits_per_resonator`, `coupler`, `readout_cavities`, and for flux qubits `n_loop_junctions` and `small_junction_ratio`.
`junction_config` also takes `squid` when the source does not say whether the SQUID is symmetric.

Resonator and cavity devices (types `resonator_*`, `cavity_3d`) take an optional `resonator` block with `kind`,
`feedline_coupling`, `port`, the lumped capacitor and inductor, `n_per_feedline`, CPW dimensions and `data_location`.
When one device entry mixes resonator kinds, the sub-devices carry `resonator_kind`.

Read these fields from the device figure (circuit schematic, micrograph, layout) and the methods, and cite them in
`data_location`. Leave a field out when the source does not show or say it: the schematic then draws that part dashed and
labelled "not stated", rather than guessing. In particular an on-chip flux line is drawn only when `flux_bias` says so.

## Josephson junctions

Junctions measured on their own (test structures, witness junctions) are devices of type
`josephson_junction`, and arrays are `junction_array`. Their numbers use the junction quantities in
`schema/vocab.yaml` (`Rn`, `RA`, `Ic`, `Jc`, `gap_voltage`, `Rn_RSD`, `Ic_RSD`, `RA_RSD`, `JJ_area_sd`,
`Rn_change`), and their process goes in the same `fabrication` block, mostly its `junction` section. A
per-junction table is a `per_device` series whose sub-devices carry `junction_area_um2`. Aging is
`Rn_change` in percent, negative for a decrease, with `conditions: {days_after_fab: 146}`. It is the one
kind of value that may be negative, because its vocabulary entry says `signed: true`.

## Measurement setups

The cryostat wiring goes in an optional top-level `setups` list, one entry per wiring the paper draws or
describes. The website draws a cryostat diagram from it, so every paper's wiring looks the same.

```yaml
setups:
- id: W1
  devices: [D1]                      # device ids measured in this setup (required)
  fridge: Bluefors XLD400 or LD400
  base_temperature_mK: 10            # only a single stated number; a range goes in details
  shielding: [magnetic_shield, ir_shield]
  data_location: Supplement Section S3, Figure S2   # required
  source_version: VoR                # when it differs from curation.source_version
  details: anything else in the paper's words
  lines:
  - role: input                      # input (drive and readout on one line), drive, readout_input, output, flux, pump, other
    label: IN                        # the line's name in the figure
    stated_attenuation_dB: 66        # the paper's own total, often the only number given
    parts:                           # in signal order: room temperature to sample, or sample up for output
    - {stage: 4K, part: attenuator, dB: 10, model: XMA 2082-6418-10-CRYO}
    - {stage: mxc, part: lowpass_filter, cutoff_GHz: 12}
    - {stage: sample, part: ir_filter}
```

Stages are `room_temperature`, `50K`, `4K`, `still`, `cold_plate`, `mxc`, `sample` and `not_stated`, and
parts are listed under `setup_parts` in `schema/vocab.yaml`. A part has `count` for identical parts in a
row, `optional: true` when it is used in only some measurements, and `gain_dB` for a stated amplifier gain.
Isolation of an isolator goes in `details`, so that `dB` on a line is always attenuation or coupling.
When a figure draws parts between plate lines, say in `details` how you assigned them to stages. Sums such
as the total of the listed attenuators are drawn by the website and never stored. `build.py` writes one row
per part to `cvault_setup_parts.csv` (table `setup_parts`), and `vor_queue.py` lists a `setup` task for
every record with a measured device that is in no setup.

The `qubit` block also takes stated design dimensions (`pad_length_um`, `pad_width_um`, `pad_gap_um`,
`n_array_junctions`), which label the website's design sketch. Dimensions that differ between sub-devices
go in their attributes instead.

## Rules the validator enforces

* Required source keys are `citekey`, `curation`, `devices` and `measurements`.
* Required device keys are `id` and `type`.
* `qubit` and `fabrication` blocks use only vocabulary fields and values, and each needs a `data_location`. A `qubit` block is allowed only on qubit device types.
* Values must be positive, except for quantities marked `signed: true`.
* Required measurement keys are `device`, `quantity`, `value`, `unit`, `statistic` and `data_location`. `data_location` must not be empty, in measurements and in series.
* Every quantity, unit, statistic, qualifier and tier must come from `schema/vocab.yaml`.
* A `bound` statistic must carry a qualifier.
* A measurement or series of a quantity with `bases` in the vocabulary (`Gamma1`, `Gamma_phi`, `tan_delta`, `EJ`) needs a `basis` from that list, and no other quantity takes one (see "Bases").
* Physics check. For each device, the largest T2-type value (`T2R`, `T2E`, `T2CPMG`, `T2DD`, `T2`) with statistic `best`, `max_single` or `single` must not exceed twice the largest T1 with the same statistics, when both exist. A violation is an error.
* Consistency check. When a device has a single frequency and both T1 and Q with the same statistic, Q must match 2 pi f T1 within 25%. A mismatch is a warning.
* The tier in the YAML must match `qv_tier` in the `.bib` entry.
* Conditions use only keys from the vocabulary, with numbers (an integer for `n_pulses`, or
  `sweet_spot` for `flux_Phi0`).
* Required series keys are `id`, `device`, `kind`, `quantity`, `unit`, `columns`, `method` and
  `data_location`, plus exactly one of `points` or `points_file`. A sweep needs `x` and an `x` column.
  A per_device series needs a `label` column and no `x`.
* Every point has one entry per column, a positive `value`, and a numeric `x`. Every label is listed in
  the device's `labels`, and a per_device series uses each label once.
* `method: digitized` needs `digitization.figure` and `digitization.tool`.
* Physics check per label. In per_device T1 and T2-type series of the same device and statistic
  (`single`, `best`, `max_single`, `time_avg`), T2 must not exceed 2 T1 for any shared label. A
  violation is an error.
* Consistency check. A stated `median` or `mean` that differs by more than 5% from the per_device
  series of the same device and quantity is a warning.
* Every `pending_figures` entry needs `figure` and `what`.
* Every sub-device has a unique `label`, only the keys `label`, `physical`, `cooldown`, `attributes` and
  `notes`, a positive integer `cooldown`, and attributes of the right vocabulary type.
* A measurement's optional `labels` must be device labels. The median and mean check then uses only
  those points of the series.
* A value with a comma inside a one-line `{...}` entry must be quoted, because YAML ends a plain value at the comma and
  reads the rest as extra keys. The validator rejects keys an entry does not allow.
* Numbers in exponent form need a decimal point and a signed exponent (`6.57e+6`, `8.0e-4`), because
  PyYAML follows YAML 1.1 and reads `6.57e6` as text. The validator says so when it sees one.

## Circuit parameters

The Hamiltonian and readout parameters of a qubit are ordinary quantities, stored as measurements (one value)
or per_device series (a table with one row per qubit), exactly like T1. The quantities are `f01`,
`anharmonicity`, `EJ`, `EC`, `EL`, `EJ_EC`, `C_sigma`, `L_J`, `f_readout`, `f_res`, `kappa`, `chi`, `two_chi`,
`kappa_ext`, `kappa_int`, `g_qr`, `g_qq`, `zz`, `T1_purcell`, `T_eff` and `P_excited` (meanings and units in `schema/vocab.yaml`).

* Frequencies and couplings are ordinary frequencies. "kappa/2pi = 1.2 MHz" and "kappa = 2pi x 1.2 MHz" are
  both `kappa` 1.2 MHz. Energies are E/h in MHz or GHz.
* `chi` is half the resonator shift between the qubit in g and in e (H = chi a^dag a sigma_z). When the paper
  states the full shift, or defines its chi as the full shift (H = chi a^dag a |e><e|), store `two_chi`. The
  audit compares both with the transmon dispersive formula, which catches a factor-of-two slip.
* `anharmonicity`, `chi`, `two_chi` and `zz` are signed. `chi`, `two_chi` and `zz` keep the paper's sign.
  `anharmonicity` is always f12 - f01, whatever the paper's own definition. When the paper defines alpha as
  f01 - f12, or its Hamiltonian fixes the sign (a term -(K/2) q^dag2 q^2 with K printed positive gives f12 - f01 = -K,
  and -K q^dag2 q^2 gives -2K), store -|alpha| and say so in notes. A transmon self-Kerr (chi_qq, K_q) that equals
  f12 - f01 under the paper's Hamiltonian is stored as `anharmonicity`. Only a bare magnitude, with no definition,
  Hamiltonian or stated sign, stays positive, with a note.
* A parameter table such as "Table I, device parameters" becomes one per_device series per column, sharing
  the device's labels, so that each qubit's f01, alpha, f_readout, kappa, chi and T1 line up.
* A value the paper computes (a Purcell limit, a simulated EC) is stored as the paper states it, with
  `statistic: reported` and a note saying it is simulated or designed. A value you would have to compute is not.

`build.py` pivots every stored parameter and coherence value into `data/build/cvault_parameters.csv` (SQL table
`parameters`), one row per qubit or resonator. Only stored values appear there, together with the sub-device
`mode_freq_GHz` and `ej_ec` attributes, and its `sources` column says where each row's numbers are. Its EJ cell takes only values with `basis: element`, never one junction of a SQUID.

## Design files, code and data

An optional top-level `resources` list links what a paper makes available: layout files, design code,
simulations, raw data, analysis code and fabrication recipes. Only the link is stored, never the files.

```yaml
resources:
- id: R1
  kind: layout                      # schema/vocab.yaml resource_kinds
  availability: open                # open, on_request or restricted
  url: https://zenodo.org/records/1234567
  license: CC-BY-4.0                # as the repository states it, or not_stated
  devices: [D1]                     # optional, when the files do not cover every device
  description: GDS of the qubit chip and the resonator test chip
  data_location: Data availability statement
```

An open resource needs an https `url`, and a link points to a repository or landing page, not to a PDF.
"Available from the authors on request" is `availability: on_request` with no url. `build.py` writes
`data/build/cvault_resources.csv`.

## The audit

`scripts/audit.py` (run by `build.py`) asks whether the stored numbers agree with each other and with the
physics that links them, which the validator does not. It compares Q with 2 pi f T1 label by label, orders a
resonator's low-power and high-power Qi against its fitted Q_TLS0 and Q_other, refits every Qi versus photon
number sweep with the TLS model, checks stated medians and means against their tables, and flags implausible
values, ambiguous duplicates and unversioned `source_version` entries. It writes `data/build/cvault_audit.csv`.
A finding is a lead, so a curator opens the paper, then fixes the record or adds a row to
`logs/audit_reviewed.csv` that says why the finding is expected. Values the audit computes appear only in its
findings, never in the database.

## Never overwrite a number

If a later version of a paper reports a different value, keep the old measurement and set its
`status: superseded`. Then add a new measurement with the new `source_version`, and log the change
in `logs/version_log.csv`. The history of a number is part of its provenance.

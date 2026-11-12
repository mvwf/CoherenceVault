# Circuit parameter pass

This pass reads every record's paper once more, for its circuit parameters, its readout and its design files.
The coherence numbers are already in Coherence Vault. What was missing are the numbers that tell a reader what kind of
circuit produced them: the qubit frequency, anharmonicity, EJ and EC, the readout resonator frequency,
linewidth, dispersive shift and coupling, the Purcell limit and the thermal population, plus links to layout
files, code and raw data. Before this pass most of those sat in free-text notes, where no query can reach them.

**Every value comes from the open copy in the lab library, at a stated location, exactly as the paper prints it.**

## What to read

Use the version the record already names in `curation.source_version`, from
`python scripts/library.py path <citekey>`. Copy the PDF to local scratch before running `pdftotext -layout`,
because the CIFS share is slow. Open sources only (CLAUDE.md rule 7). Look in this order, because parameters
cluster in a few places:

1. Device parameter tables (often "Table I", or a supplementary table per qubit).
2. The methods or supplement section on the device or the measurement setup.
3. Figure captions of the device image and the readout spectroscopy.
4. The data availability and code availability statements, for `resources`.

## What to store

* A table with one row per qubit becomes one per_device series per column (f01, anharmonicity, f_readout,
  kappa, chi, g_qr ...), with the device's existing labels. Add labels or sub-devices only when the table
  names qubits the record does not list yet.
* A single stated value is a measurement. A range ("anharmonicity -200 to -300 MHz") is a `min` and a `max`.
* A typical or design value is `statistic: typical`, and a simulated or designed value says so in `notes`.
* Keep the paper's convention. `chi` is half the g-e shift and `two_chi` the full shift (see
  `schema/schema.md`, Circuit parameters). If the paper's convention is unclear, store the value under the
  quantity whose meaning it states and write the paper's definition in `notes`.
* Frequencies the paper gives as omega/2pi, or as 2pi x value, are stored as the value in MHz or GHz.
* When prose in `notes` or `regime` already holds a parameter, store it as a value and leave the prose.
* `resources`: every link the paper gives to layouts, code, simulations or data, with the license if the
  repository states one, or `availability: on_request` when the paper says so. Never download into the repo.

Leave out what the paper does not state, and never compute a parameter from others (no EJ from f01 and EC).

## After each record

```bash
python scripts/validate.py && python scripts/build.py && python scripts/audit.py --only <citekey>
python scripts/log_pass.py --log params_pass record --citekey <citekey> --status done --worker "params pass" \
    --read "<file> (sha <first 8>)" --version <version> --vor-confirmed na \
    --added "series S12-S16 (f01, alpha, f_readout, kappa, chi), resources R1" --flags "<anything odd>"
```

Every audit warning for the record is either fixed against the paper or explained in `logs/audit_reviewed.csv`.
`status` is `done` when the paper was searched for every item above, `partial` when some is left, and
`skipped` with a reason (for example a resonator paper with no qubit). Commit records in batches on one branch.
The open work is the list of records without a row in `logs/params_pass.csv`, which `vor_queue.py` lists as
`parameters` tasks.

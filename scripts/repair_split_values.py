#!/usr/bin/env python3
"""Repair values that YAML split at a comma inside a one-line {...} entry.

In a flow mapping such as `- {figure: Fig. 3a, b, what: T1 vs time}`, an unquoted comma ends the value, so YAML
reads `figure: Fig. 3a` and a stray key `b`. The text after the comma is lost from the value and turns into keys
that nothing reads. This script finds measurements and pending_figures entries with keys their section does not
allow, rebuilds each cut value from the exact original characters (value plus the stray fragments after it) and
writes it back double-quoted. Nothing else on the line changes, and the record keeps every number as written.

    python scripts/repair_split_values.py            # report what would change
    python scripts/repair_split_values.py --write    # rewrite the records

validate.py rejects unknown keys in these sections, so a new case is caught when the record is written.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate import ENTRY_KEYS as ALLOWED  # noqa: E402


def repair_line(body: str, allowed: set) -> str | None:
    """body is the `{...}` text. Returns the repaired text, or None when nothing needs repair."""
    node = yaml.compose(body)
    if not isinstance(node, yaml.MappingNode):
        return None
    pairs = node.value
    if all(isinstance(k, yaml.ScalarNode) and k.value in allowed for k, _ in pairs):
        return None
    groups = []                                   # [known key node, value node, last node of the value]
    for k, v in pairs:
        if isinstance(k, yaml.ScalarNode) and k.value in allowed:
            groups.append([k, v, v])
        elif not groups:
            raise ValueError(f"stray key before any known key: {k.value!r}")
        else:
            groups[-1][2] = v if not (isinstance(v, yaml.ScalarNode) and v.value == "" and v.tag.endswith("null")
                                      and v.start_mark.index == v.end_mark.index) else k
    edits = []
    for k, v, last in groups:
        if last is v:
            continue
        if not isinstance(v, yaml.ScalarNode) or v.style not in (None, ""):
            raise ValueError(f"cut value of {k.value!r} is not a plain scalar")
        raw = re.sub(r"\s*\n\s*", " ", body[v.start_mark.index:last.end_mark.index]).rstrip()
        edits.append((v.start_mark.index, last.end_mark.index, json.dumps(raw, ensure_ascii=False)))
    for a, b, text in reversed(edits):            # splice only the cut values, the rest stays byte for byte
        body = body[:a] + text + body[b:]
    return body


def flow_items(lines):
    """Yield (first line, last line) of each `- {...}` list item, which may run over several lines."""
    i = 0
    while i < len(lines):
        if re.match(r"^\s*-\s+\{", lines[i]):
            j, depth = i, 0
            while j < len(lines):
                depth += lines[j].count("{") - lines[j].count("}")
                if depth <= 0:
                    break
                j += 1
            yield i, j
            i = j + 1
        else:
            i += 1


def main() -> int:
    write = "--write" in sys.argv
    files = sorted((ROOT / "data" / "sources").glob("*.yaml"))
    changed = problems = 0
    for f in files:
        lines = f.read_text(encoding="utf-8").split("\n")
        dirty = False
        sections, section = [], None
        for line in lines:
            top = re.match(r"^(\w+):", line)
            section = top.group(1) if top else section
            sections.append(section)
        for i, j in reversed(list(flow_items(lines))):
            if sections[i] not in ALLOWED:
                continue
            block = "\n".join(lines[i:j + 1])
            m = re.match(r"^(\s*-\s+)(\{.*\})(\s*)$", block, re.S)
            if not m:
                continue
            try:
                new = repair_line(m.group(2), ALLOWED[sections[i]])
            except (ValueError, yaml.YAMLError) as e:
                print(f"{f.stem}:{i + 1}: not repaired ({e})")
                problems += 1
                continue
            if new is None:
                continue
            before, after = yaml.safe_load(m.group(2)), yaml.safe_load(new)
            for key in after:                     # every number and every untouched value stays the same
                if key in before and not isinstance(after[key], str) and after[key] != before[key]:
                    raise SystemExit(f"{f.stem}:{i + 1}: {key} changed, stopping")
            if set(map(str, after)) - ALLOWED[sections[i]]:
                print(f"{f.stem}:{i + 1}: still has unknown keys after repair")
                problems += 1
                continue
            lines[i:j + 1] = (m.group(1) + new + m.group(3)).split("\n")
            dirty = True
            changed += 1
            if not write:
                print(f"{f.stem}:{i + 1}\n  - {m.group(2)}\n  + {new}")
        if dirty and write:
            f.write_text("\n".join(lines), encoding="utf-8")
    print(f"{changed} entries {'repaired' if write else 'to repair'}, {problems} need a hand fix")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

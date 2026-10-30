"""Turn the lab sources in labs/src/*.py into student and solution notebooks.

The sources use the "percent" cell format that VS Code, Spyder and jupytext understand:

    # %% [markdown]        starts a markdown cell (each line starts with "# ")
    # %%                   starts a code cell
    # %% [markdown] answer starts a markdown cell that only the solution notebook gets

Inside a code cell, the lines between "# BEGIN SOLUTION" and "# END SOLUTION" are kept in the solution
notebook and replaced by "# YOUR CODE HERE" in the student notebook.

    python labs/tools/build_notebooks.py           # writes labs/NN_*.ipynb and labs/solutions/NN_*.ipynb
    python labs/tools/build_notebooks.py --check   # exit 1 if a notebook is out of date with its source

Edit the sources, never the notebooks, so that pull requests show readable diffs.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import nbformat

LABS = Path(__file__).resolve().parents[1]
SRC = LABS / "src"


def parse(text: str) -> list[tuple[str, bool, str]]:
    """Return (cell_type, solution_only, source) triples."""
    cells, kind, only, lines = [], None, False, []

    def flush():
        if kind is not None:
            body = "\n".join(lines).strip("\n")
            if body:
                cells.append((kind, only, body))

    for line in text.splitlines():
        if line.startswith("# %%"):
            flush()
            header = line[4:].strip()
            kind = "markdown" if header.startswith("[markdown]") else "code"
            only = kind == "markdown" and header.endswith("answer")
            lines = []
        elif kind == "markdown":
            lines.append(line[2:] if line.startswith("# ") else line.lstrip("#"))
        elif kind is not None:
            lines.append(line)
    flush()
    return cells


def student_code(source: str) -> str:
    out, inside = [], False
    for line in source.splitlines():
        stripped = line.strip()
        if stripped == "# BEGIN SOLUTION":
            inside = True
            out.append(line.replace("# BEGIN SOLUTION", "# YOUR CODE HERE"))
        elif stripped == "# END SOLUTION":
            inside = False
        elif not inside:
            out.append(line)
    return "\n".join(out)


def solution_code(source: str) -> str:
    return "\n".join(l for l in source.splitlines() if l.strip() not in ("# BEGIN SOLUTION", "# END SOLUTION"))


def notebook(cells, solution: bool) -> nbformat.NotebookNode:
    nb = nbformat.v4.new_notebook()
    nb.metadata = {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"},
                   "language_info": {"name": "python"}}
    for kind, only, body in cells:
        if only and not solution:
            continue
        if kind == "markdown":
            nb.cells.append(nbformat.v4.new_markdown_cell(body))
        else:
            nb.cells.append(nbformat.v4.new_code_cell(solution_code(body) if solution else student_code(body)))
    for i, cell in enumerate(nb.cells):
        cell["id"] = f"cell-{i:03d}"
    return nb


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="only report notebooks that are out of date")
    args = ap.parse_args()

    stale = []
    for src in sorted(SRC.glob("*.py")):
        cells = parse(src.read_text())
        for solution, folder in ((False, LABS), (True, LABS / "solutions")):
            target = folder / f"{src.stem}.ipynb"
            text = nbformat.writes(notebook(cells, solution)) + "\n"
            if args.check:
                if not target.exists() or target.read_text() != text:
                    stale.append(target)
            else:
                folder.mkdir(exist_ok=True)
                target.write_text(text)
                print(f"wrote {target.relative_to(LABS.parent)}")
    if stale:
        for t in stale:
            print(f"out of date: {t.relative_to(LABS.parent)}")
        print("Run python labs/tools/build_notebooks.py and commit the notebooks.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

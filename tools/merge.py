#!/usr/bin/env python3
"""Add records to the data files by id (replacing same ids), so rounds accumulate.

    python3 tools/merge.py patch.json      # {"sources": [...], "leads": [...], ...}

If the result would break a rule of the archive, nothing is written.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from agentic_family_tree import Archive, RuleBroken  # noqa: E402

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    if not (ROOT / "data" / "config.json").is_file():
        sys.exit("There is no archive in data/ yet: start one with tools/new.py")
    patch = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    try:
        Archive.open(ROOT).merge(patch)
    except (RuleBroken, ValueError) as problem:
        sys.exit(f"Nothing was written:\n{problem}")
    print("Added: " + ", ".join(f"{len(items)} {name}" for name, items in patch.items()))

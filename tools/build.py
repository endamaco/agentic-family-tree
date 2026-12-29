#!/usr/bin/env python3
"""Check the archive against its rules, then build the site.

    python3 tools/build.py             # your archive in data/, or the invented example if there is none
    python3 tools/build.py example     # an archive kept in another folder
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from agentic_family_tree.build import RuleBroken, build  # noqa: E402

if __name__ == "__main__":
    try:
        built = build(ROOT, *sys.argv[1:2])
    except RuleBroken as broken:
        sys.exit(f"The archive breaks its own rules; nothing was built:\n{broken}")
    print(f"Built: {len(built['people'])} people, {len(built['events'])} events, "
          f"{len(built['artifacts'])} artifacts, {len(built['leads'])} leads.")

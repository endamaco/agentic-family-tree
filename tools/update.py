#!/usr/bin/env python3
"""Bring improvements from the public project into your private copy. Your data is never touched.

    python3 tools/update.py                      # show what would change
    python3 tools/update.py --apply              # write it, for you to test and commit
    python3 tools/update.py --apply --take FILE  # for this file, drop my changes and take the new one

Files you changed are merged line by line. If a change of yours and a new one touch the same lines, nothing
at all is written and the files are listed: write a path in engine-keep.txt to keep yours, or pass it to --take.
Read what arrives before you run it: it is a program, and it will run on your computer.
"""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = "https://github.com/endamaco/agentic-family-tree.git"
MARK = ".engine-version"
YOURS = ("data/", "media/")


class Stop(Exception):
    pass


def git(root, *args, check=True):
    done = subprocess.run(["git", "-C", str(root), *args], capture_output=True)
    if check and done.returncode:
        raise Stop(f"git {args[0]}: {done.stderr.decode(errors='replace').strip()}")
    return done


def listed(text):
    return [line.strip() for line in text.splitlines() if line.strip() and not line.startswith("#")]


def inside(path, entries):
    return any(path == e or (e.endswith("/") and path.startswith(e)) for e in entries)


def engine_files(root, commit):
    """path -> (content id, mode), for the files that engine.txt of that commit names."""
    entries = listed(git(root, "show", f"{commit}:engine.txt").stdout.decode())
    files = {}
    for row in git(root, "ls-tree", "-r", "-z", commit).stdout.decode().split("\0"):
        if not row:
            continue
        about, path = row.split("\t", 1)
        mode, _, blob = about.split()
        if inside(path, entries) and not inside(path, YOURS) and mode in ("100644", "100755"):
            files[path] = (blob, mode)
    return files


def merge_text(mine, base, new):
    """The three versions as one, or None when they clash."""
    if b"\0" in mine + base + new:
        return None
    with tempfile.TemporaryDirectory() as folder:
        names = []
        for name, content in (("mine", mine), ("base", base), ("new", new)):
            (Path(folder) / name).write_bytes(content)
            names.append(str(Path(folder) / name))
        done = subprocess.run(["git", "merge-file", "-p", *names], capture_output=True)
    return done.stdout if done.returncode == 0 else None


def last_update(root, commit):
    """The version this copy started from: the one written down, or the last one the two histories share."""
    mark = root / MARK
    if mark.is_file():
        base = mark.read_text(encoding="utf-8").strip()
        if git(root, "cat-file", "-e", f"{base}^{{commit}}", check=False).returncode:
            raise Stop(f"{MARK} names {base[:12]}, which the public project does not have")
        return base
    shared = git(root, "merge-base", "HEAD", commit, check=False)
    return shared.stdout.decode().strip() or None


def plan(root, commit, take=()):
    """(path -> new content, or None to delete; path -> mode; clashes)"""
    base_commit = last_update(root, commit)
    new = engine_files(root, commit)
    base = engine_files(root, base_commit) if base_commit else {}
    keep_file = root / "engine-keep.txt"
    keep = listed(keep_file.read_text(encoding="utf-8")) if keep_file.is_file() else []

    def content(entry):
        return git(root, "cat-file", "blob", entry[0]).stdout if entry else None

    changes, clashes = {}, []
    for path in sorted(set(new) | set(base)):
        if inside(path, keep):
            continue
        here = root / path
        if here.is_symlink():
            clashes.append(path)
            continue
        mine = here.read_bytes() if here.is_file() else None
        before, after = content(base.get(path)), content(new.get(path))
        if mine == after:
            continue
        if inside(path, take):
            changes[path] = after
        elif base_commit and before == after:
            continue
        elif mine == before:
            changes[path] = after
        elif None not in (mine, before, after) and (together := merge_text(mine, before, after)) is not None:
            changes[path] = together
        else:
            clashes.append(path)
    return changes, {p: new[p][1] for p in changes if p in new}, clashes


def write(root, commit, changes, modes):
    for path, content in changes.items():
        here = root / path
        if content is None:
            here.unlink()
            continue
        here.parent.mkdir(parents=True, exist_ok=True)
        here.write_bytes(content)
        here.chmod(0o755 if modes.get(path) == "100755" else 0o644)
    (root / MARK).write_text(commit + "\n", encoding="utf-8")


def update(root, source=PUBLIC, ref="main", take=(), apply=False):
    root = Path(root)
    if git(root, "status", "--porcelain").stdout:
        raise Stop("There are changes not yet committed. Commit them first, so that you can always go back.")
    git(root, "fetch", "--no-tags", source, ref)
    commit = git(root, "rev-parse", "FETCH_HEAD").stdout.decode().strip()
    changes, modes, clashes = plan(root, commit, take)
    if clashes:
        raise Stop("Nothing was written. These files changed both here and in the public project:\n  "
                   + "\n  ".join(clashes))
    if apply:
        write(root, commit, changes, modes)
    return commit, changes


if __name__ == "__main__":
    ask = argparse.ArgumentParser(description="Bring improvements from the public project into your copy.")
    ask.add_argument("--from", dest="source", default=PUBLIC, help="address of the public project")
    ask.add_argument("--ref", default="main", help="branch or tag to take")
    ask.add_argument("--take", action="append", default=[], metavar="FILE", help="take the new version of this file or folder/")
    ask.add_argument("--apply", action="store_true", help="write the changes")
    a = ask.parse_args()
    try:
        version, found = update(ROOT, a.source, a.ref, a.take, a.apply)
    except Stop as problem:
        sys.exit(str(problem))
    for name, text in found.items():
        print(("remove " if text is None else "write  ") + name)
    if not found:
        print("Already up to date.")
    elif a.apply:
        print(f"Updated to {version[:12]}. Now run the checks in AGENTS.md, then commit.")
    else:
        print("Nothing written yet. To write it: python3 tools/update.py --apply")

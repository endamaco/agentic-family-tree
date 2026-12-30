#!/usr/bin/env python3
"""Raise the version, tag it and publish the release notes. Run by .github/workflows/release.yml.

The labels on the merged pull requests choose the number: "major", "minor", or none for a patch.
A version written by hand in the package and not yet tagged is released as it is.
"""
import json
import os
import re
import subprocess
from pathlib import Path

VERSION_FILE = "agentic_family_tree/__init__.py"
REPO = "endamaco/agentic-family-tree"
VERSION = re.compile(r'^__version__ = "(\d+\.\d+\.\d+)"$', re.M)
BUMP = re.compile(r"Version \d+\.\d+\.\d+")


def next_version(current, pulls):
    major, minor, patch = map(int, current.split("."))
    labels = {label["name"] for pull in pulls for label in pull["labels"]}
    if "major" in labels:
        return f"{major + 1}.0.0"
    if "minor" in labels:
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def note(pull):
    """The "Release note" section of the pull request, or its title."""
    body = re.sub(r"<!--.*?-->", "", (pull["body"] or "").replace("\r\n", "\n"), flags=re.S)
    section = re.search(r"^## Release note[ \t]*\n(.*?)(?=^## |^---$|\Z)", body, re.S | re.M)
    text = section.group(1).strip() if section else ""
    return f"{text} (#{pull['number']})" if text else f"- {pull['title']} (#{pull['number']})"


def notes(pulls, commits, before, version):
    parts = [note(pull) for pull in pulls] + [f"- {subject}" for subject in commits]
    if before:
        parts.append(f"[Everything that changed](https://github.com/{REPO}/compare/{before}...v{version})")
    return "\n\n".join(parts)


def run(root, api):
    """The version released, or None when there is nothing to release."""
    def git(*args):
        return subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True, text=True).stdout.strip()

    head = git("rev-parse", "HEAD")
    if git("ls-remote", "origin", "refs/heads/main").split()[0] != head:
        print("main has moved on: the run for the newer commit makes the release.")
        return None
    tags = git("tag", "--merged", "HEAD", "--list", "v*.*.*", "--sort=-v:refname").splitlines()
    before = tags[0] if tags else None
    # The first release has nothing to compare with: it tells only the change that made it.
    commits = git("rev-list", "--reverse", *([f"{before}..HEAD"] if before else ["-1", "HEAD"])).splitlines()
    if not commits:
        print("Nothing new since", before)
        return None

    pulls, direct = {}, []
    for commit in commits:
        found = [p for p in api(f"commits/{commit}/pulls") if p["merged_at"] and p["base"]["ref"] == "main"]
        pulls.update((p["number"], p) for p in found)
        subject = git("log", "-1", "--format=%s", commit)
        if not found and not BUMP.fullmatch(subject):
            direct.append(subject)
    pulls = list(pulls.values())

    file = Path(root) / VERSION_FILE
    text = file.read_text(encoding="utf-8")
    version = VERSION.search(text).group(1)
    if f"v{version}" in tags:
        version = next_version(version, pulls)
        file.write_text(VERSION.sub(f'__version__ = "{version}"', text), encoding="utf-8")
        git("-c", "user.name=github-actions[bot]",
            "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
            "commit", "-m", f"Version {version}", "--", VERSION_FILE)
        git("push", "origin", "HEAD:refs/heads/main")
        head = git("rev-parse", "HEAD")
    api("releases", {"tag_name": f"v{version}", "target_commitish": head, "name": version,
                     "body": notes(pulls, direct, before, version)})
    print("Released", version)
    return version


def github(path, send=None):
    command = ["gh", "api", f"repos/{REPO}/{path}"] + (["--input", "-"] if send else [])
    done = subprocess.run(command, input=json.dumps(send) if send else None, check=True, stdout=subprocess.PIPE, text=True)
    return json.loads(done.stdout)


if __name__ == "__main__":
    run(os.getcwd(), github)

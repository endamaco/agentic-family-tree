#!/usr/bin/env python3
"""Refuse to push a family archive to a repository anyone can read.

    python3 tools/guard.py <url of the repository>

Git calls it before each push through .githooks/pre-push. Turn it on in a copy with:
    git config core.hooksPath .githooks
When it cannot tell whether the repository is public, it refuses and says so.
"""
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FAMILY = ("data", "media", "research", "proofs", "requests", "HANDOFF.md", "TODO.md")


def family_files(root):
    """Files of the family that Git tracks now or that any commit still remembers."""
    log = subprocess.run(["git", "-C", str(root), "log", "--all", "--format=", "--name-only", "--", *FAMILY],
                         capture_output=True, text=True, check=True).stdout
    return sorted({line for line in log.splitlines() if line})


def github(url):
    found = re.search(r"github\.com[:/]+([^/]+)/([^/]+?)(?:\.git)?/?$", url)
    return found and f"{found[1]}/{found[2]}"


def is_public(url):
    """True or False, or None when there is no way to know."""
    if not re.match(r"(https?|ssh|git)://|[^/]+@[^/]+:", url):
        return False  # a folder or a disk
    name = github(url)
    if name:
        try:
            with urllib.request.urlopen(f"https://api.github.com/repos/{name}", timeout=15) as answer:
                return not json.load(answer)["private"]
        except urllib.error.HTTPError as error:
            return False if error.code == 404 else None  # GitHub hides private repositories behind a 404
        except (OSError, ValueError, KeyError):
            return None
    web = re.sub(r"^(?:ssh://)?[^/@]+@([^:/]+)[:/]", r"https://\1/", url)
    if not web.startswith("http"):
        return None
    # Anyone who can list the branches without signing in can read the rest.
    look = subprocess.run(["git", "-c", "credential.helper=", "ls-remote", re.sub(r"//[^/@]+@", "//", web)],
                          capture_output=True, text=True, timeout=60,
                          env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "true"})
    if look.returncode == 0:
        return True
    return False if re.search(r"Authentication|could not read|not found|denied|40[134]", look.stderr) else None


def main(url):
    files = family_files(ROOT)
    if not files:
        return 0
    public = is_public(url)
    if public is False:
        return 0
    why = "Anyone can read this repository" if public else "I could not tell whether anyone can read this repository"
    print(f"STOPPED. {why}, and {len(files)} files of your family would go there (such as {files[0]}).\n"
          "Nothing was sent. Make the repository private, or push to one that is.", file=sys.stderr)
    if public is None:
        print("If you are sure it is private: git push --no-verify", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]) if len(sys.argv) == 2 else __doc__)

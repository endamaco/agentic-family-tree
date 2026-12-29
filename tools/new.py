#!/usr/bin/env python3
"""Start your own archive: data/ with you in it, and the pages that keep track of the research.

    python3 tools/new.py --given Nora --surname Selvani --title "The Selvani family" --language en

Keep the copy of the project that holds it private. This also switches on the check that stops a push
of data/ to a public repository.
"""
import argparse
import datetime
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from agentic_family_tree import Archive  # noqa: E402
from agentic_family_tree.build import LANGUAGES  # noqa: E402

WORDS = {
    "en": {"statement": "Told by {name}", "note": "What the family knows. At most Probable, except for {name}'s own parents.",
           "story": "The story so far"},
    "it": {"statement": "Raccontato da {name}", "note": "Quello che la famiglia sa. Al massimo Probabile, tranne i genitori di {name}.",
           "story": "La storia fin qui"},
}


def person_id(name):
    letters = unicodedata.normalize("NFD", name.casefold()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", letters).strip("-") or "me"


def empty_archive(given, surname, title, language, today):
    name = f"{given} {surname}".strip()
    words = {k: v.format(name=name) for k, v in WORDS[language].items()}
    me = person_id(name)
    return {
        "config": {"rootPerson": me, "title": title, "language": language, "updated": today,
                   "livingBirthDates": False, "branches": []},
        "people": [{"id": me, "given": given, "surname": surname, "living": True}],
        "links": [], "events": [], "places": [], "artifacts": [], "leads": [],
        "sources": [{"id": "S001", "type": "statement", "title": words["statement"], "sawImage": False,
                     "accessed": today, "ownParents": True, "note": words["note"]}],
        "summary": {"title": words["story"], "sections": []},
        "research": {"rounds": []},
    }


def create(root, parts):
    data = root / "data"
    if data.exists() and any(data.iterdir()):
        raise FileExistsError(f"{data} already holds something: nothing was changed")
    data.mkdir(exist_ok=True)
    (root / "media").mkdir(exist_ok=True)
    for name, value in parts.items():
        (data / f"{name}.json").write_text(json.dumps(value, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return Archive.open(root)


def create_journal(root, language, today, templates=ROOT / "templates"):
    """The handoff, the to-do list and the folders for findings, proofs and letters. A page already there stays."""
    made = []
    for page in sorted((templates / language).rglob("*.md")):
        target = root / page.relative_to(templates / language)
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(page.read_text(encoding="utf-8").replace("{today}", today), encoding="utf-8")
            made.append(target)
    return made


def switch_on_guard(root):
    """Git runs .githooks/pre-push before each push, unless this copy already has hooks of its own."""
    def git(*args):
        return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if git("rev-parse", "--git-dir").returncode or git("config", "core.hooksPath").stdout.strip():
        return False
    return git("config", "core.hooksPath", ".githooks").returncode == 0


if __name__ == "__main__":
    ask = argparse.ArgumentParser(description="Start your own archive.")
    ask.add_argument("--given", required=True, help="first name of the person the tree starts from")
    ask.add_argument("--surname", default="")
    ask.add_argument("--title", required=True)
    ask.add_argument("--language", choices=LANGUAGES, default="en")
    a = ask.parse_args()
    today = datetime.date.today().isoformat()
    try:
        archive = create(ROOT, empty_archive(a.given, a.surname, a.title, a.language, today))
    except FileExistsError as problem:
        sys.exit(str(problem))
    if problems := archive.problems():
        sys.exit("\n".join(problems))
    create_journal(ROOT, a.language, today)
    print("Your archive is in data/. HANDOFF.md, TODO.md, research/, proofs/ and requests/ keep track of the work.\n"
          "Next: python3 tools/build.py")
    if switch_on_guard(ROOT):
        print("From now on Git refuses to push it to a public repository.")
    else:
        print("The check before each push is NOT on (no Git here, or it has hooks of its own): see tools/guard.py")

"""Read, question and extend an archive from Python. No dependencies."""
import json
import re
import shutil
import tempfile
import unicodedata
from pathlib import Path

from . import build as engine

LISTS = ("people", "links", "events", "places", "sources", "artifacts", "leads")
STRENGTH = {"Proven": 3, "Probable": 2, "Possible": 1, "Unresolved": 0, "Disproven": -1}
HIDDEN = "[living person]"


def plain(text):
    """Lower case and without accents, so that Jose finds José."""
    return "".join(c for c in unicodedata.normalize("NFD", str(text).casefold()) if not unicodedata.combining(c))


def key(name, item):
    return (item["child"], item["role"]) if name == "links" else item["id"]


def merged(parts, patch):
    """The archive with the patch in it. Same id replaces; links go by child and role."""
    unknown = set(patch) - set(LISTS)
    if unknown:
        raise ValueError(f"cannot merge {', '.join(sorted(unknown))}: edit those files by hand")
    out = dict(parts)
    for name, items in patch.items():
        try:
            new = {key(name, i) for i in items}
        except (KeyError, TypeError):
            raise ValueError(f"{name}: every record needs {'child and role' if name == 'links' else 'an id'}") from None
        out[name] = [x for x in parts[name] if key(name, x) not in new] + list(items)
    return out


class Archive:
    def __init__(self, parts, folder=None):
        self.parts = parts
        self.folder = Path(folder) if folder else None

    @classmethod
    def open(cls, folder="."):
        """The archive in folder/data. A copy of the project without data/ opens the invented example."""
        folder = engine.archive_dir(Path(folder))
        return cls(engine.load(folder), folder)

    def __getattr__(self, name):
        if name in LISTS or name in ("config", "summary", "research"):
            return self.__dict__["parts"][name]
        raise AttributeError(name)

    # ---- reading

    def person(self, person_id):
        return next((p for p in self.people if p["id"] == person_id), None)

    def name(self, person_id):
        """The name of a person, or of the ancestor a lead suggests."""
        p = self.person(person_id)
        if p:
            return f"{p.get('given', '')} {p.get('surname', '')}".strip()
        return next((x["candidate"]["name"] for x in self.leads
                     if (x.get("candidate") or {}).get("id") == person_id), person_id)

    def parents(self, person_id):
        return [k for k in self.links if k["child"] == person_id]

    def children(self, person_id):
        return [k for k in self.links if k["parent"] == person_id]

    def about(self, person_id):
        """Everything the archive holds on one person, with the sources it rests on."""
        person = self.person(person_id)
        if not person:
            return None
        found = {
            "person": person,
            "parents": self.parents(person_id),
            "children": self.children(person_id),
            "events": [e for e in self.events if person_id in e.get("people", [])],
            "documents": [x for x in self.artifacts if person_id in x.get("people", [])],
            "leads": [x for x in self.leads if person_id in x.get("people", [])
                      or (x.get("candidate") or {}).get("child") == person_id],
        }
        cited = {s for part in ("parents", "children", "events", "leads") for x in found[part] for s in x.get("sources", [])}
        cited |= {x.get("source") for x in found["documents"]}
        found["sources"] = [s for s in self.sources if s["id"] in cited]
        return found

    def search(self, text, limit=20):
        """Records that contain every word of the text: first those that have them in their name or title.
        Accents and capitals do not matter."""
        words = plain(text).split()
        hits = []
        for kind in ("people", "places", "events", "artifacts", "leads", "sources"):
            for record in self.parts[kind]:
                body = plain(" ".join(engine.strings(record)))
                if words and all(w in body for w in words):
                    called = plain(" ".join(str(record.get(k, "")) for k in ("given", "surname", "aka", "name", "title")))
                    hits.append((not all(w in called for w in words), {"kind": kind, "record": record}))
        return [hit for _, hit in sorted(hits, key=lambda h: h[0])][:limit]

    # ---- how solid it is

    def _steps_up(self):
        """child -> the steps to each parent, proven or only suggested."""
        steps = {}
        for k in self.links:
            steps.setdefault(k["child"], []).append(
                {"from": k["child"], "to": k["parent"], "grade": k["grade"], "why": k["reason"]})
        for x in self.leads:
            c = x.get("candidate")
            if c and c.get("id") and x["grade"] != "Disproven":
                steps.setdefault(c["child"], []).append(
                    {"from": c["child"], "to": c["id"], "grade": x["grade"], "why": x["caution"],
                     "toSettle": x["toSettle"], "lead": x["id"]})
        return steps

    def chain(self, ancestor_id):
        """Each step from the root person up to an ancestor, or None if nothing joins them."""
        up = self._steps_up()
        waiting = [(self.config["rootPerson"], [])]
        seen = set()
        while waiting:
            person, path = waiting.pop(0)
            if person == ancestor_id:
                return path
            if person in seen:
                continue
            seen.add(person)
            waiting += [(step["to"], [*path, step]) for step in up.get(person, [])]
        return None

    def weakest_link(self, ancestor_id):
        """The least certain step on the way to an ancestor: the one worth working on first."""
        path = self.chain(ancestor_id)
        if not path:
            return None
        return min(path, key=lambda step: STRENGTH.get(step["grade"], 0))

    def open_questions(self):
        """Leads with the record that would settle each, and people in the direct line who still lack a parent."""
        questions = [{"kind": "lead", "id": x["id"], "grade": x["grade"], "question": x["claim"],
                      "caution": x["caution"], "lookFor": x["toSettle"]}
                     for x in self.leads if x["grade"] != "Disproven"]
        rounds = self.research.get("rounds") or [{}]
        records = {s["number"]: s["record"] for s in rounds[-1].get("openSlots", [])}
        up = {}
        for k in self.links:
            up.setdefault(k["child"], {})[k["role"]] = k["parent"]
        waiting = [(1, self.config["rootPerson"])]
        while waiting:
            number, person = waiting.pop(0)
            for role, slot in (("father", 2 * number), ("mother", 2 * number + 1)):
                parent = up.get(person, {}).get(role)
                if parent:
                    waiting.append((slot, parent))
                else:
                    questions.append({"kind": "missing parent", "child": person, "role": role,
                                      "question": f"Who was the {role} of {self.name(person)}?",
                                      "lookFor": records.get(slot, "")})
        return questions

    def problems(self):
        """Every broken rule, in words. Empty when the archive is sound."""
        private = {}
        if self.folder and (secret := self.folder / "data" / "private" / "living.json").is_file():
            private = json.loads(secret.read_text(encoding="utf-8"))
        return engine.validate(self.parts, root=self.folder, private=private)

    # ---- living people

    def without_living(self):
        """A copy with nobody who is, or may be, alive. This is the version to hand to an outside service.

        A person of unknown status counts as living. Their records go, and their names are blacked out in what
        is left. A name shared with a dead relative is blacked out too, in running text: better too much."""
        living = [p for p in self.people if engine.is_living(p)]
        gone = {p["id"] for p in living}
        names = set()
        for p in living:
            called = [p.get("given"), *str(p.get("given", "")).split(), p.get("nickname"), *(p.get("aka") or [])]
            names |= {n.strip() for n in called if n and len(n.strip()) > 1}
            names.add(f"{p.get('given', '')} {p.get('surname', '')}".strip())
        names = {n for n in names if n}
        pattern = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, sorted(names, key=len, reverse=True))) + r")(?!\w)",
                             re.IGNORECASE) if names else None

        def clean(value, field=None):
            if isinstance(value, str):
                if value in gone:
                    return HIDDEN
                return value if field in KEEP or not pattern else pattern.sub(HIDDEN, value)
            if isinstance(value, dict):
                return {k: clean(v, k) for k, v in value.items()}
            if isinstance(value, list):
                return [clean(v, field) for v in value if not (isinstance(v, str) and v in gone)]
            return value

        def names_living(record):
            listed = set(record.get("people", []))
            return bool(listed & gone)

        parts = {name: value for name, value in self.parts.items()}
        parts["people"] = [p for p in self.people if p["id"] not in gone]
        parts["links"] = [k for k in self.links if not {k["child"], k["parent"]} & gone]
        parts["artifacts"] = [x for x in self.artifacts if not names_living(x)]
        parts["events"] = [e for e in self.events if not (set(e.get("people", [])) and set(e["people"]) <= gone)]
        parts["leads"] = [x for x in self.leads if (x.get("candidate") or {}).get("child") not in gone
                          and (x.get("siblings") or {}).get("of") not in gone]
        shown = {x["id"] for x in parts["artifacts"]}
        parts["events"] = [{**e, "artifacts": [x for x in e["artifacts"] if x in shown]} if "artifacts" in e else e
                           for e in parts["events"]]
        parts["summary"] = {**self.summary, "sections": [
            {**s, "blocks": [b for b in s.get("blocks", []) if b.get("type") != "figure" or b.get("artifact") in shown]}
            for s in self.summary.get("sections", [])]}
        copy = Archive({name: clean(value) for name, value in parts.items()})
        copy.hide = clean
        return copy

    # ---- writing

    def merge(self, patch):
        """Add or replace records, then save. If the result would break a rule, nothing is written."""
        if not self.folder:
            raise ValueError("this archive was not opened from a folder, so there is nowhere to save")
        after = Archive(merged(self.parts, patch), self.folder)
        problems = after.problems()
        if problems:
            raise engine.RuleBroken("\n".join(problems))
        written = {}
        for name in patch:
            path = self.folder / "data" / f"{name}.json"
            written[path] = path.with_suffix(".json.new")
            written[path].write_text(json.dumps(after.parts[name], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        for path, new in written.items():
            new.replace(path)
        self.parts = after.parts

    def build(self, output, public_from=None):
        """Write the site as one file that opens anywhere.

        With public_from, the id of a dead ancestor, the tree starts from them and nobody living is in it. Pictures
        are copied as they are: look at each one before you publish, because a program cannot read a name in a photo."""
        if not self.folder:
            raise ValueError("this archive was not opened from a folder, so its pictures cannot be found")
        with tempfile.TemporaryDirectory() as work:
            root, folder = Path(work), self.folder
            if public_from:
                folder = root / "archive"
                self._public_copy(public_from, folder)
            shutil.copytree(site_folder(), root / "site", ignore=shutil.ignore_patterns("data.js", "own-map.js", "media"))
            engine.build(root, folder)
            output = Path(output)
            output.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(root / "dist" / "family-archive.html", output)
        return output

    def _public_copy(self, person_id, folder):
        start = self.person(person_id)
        if not start or engine.is_living(start):
            raise ValueError(f"{person_id} must be someone in the tree who is known to be dead")
        safe = self.without_living()
        # Places in the tree are counted from the first person, so what hung from the old one goes.
        safe.parts["config"] = {**safe.config, "rootPerson": person_id, "branches": [], "livingBirthDates": False}
        safe.parts["research"] = {"rounds": []}
        (folder / "data").mkdir(parents=True)
        for name, value in safe.parts.items():
            (folder / "data" / f"{name}.json").write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
        wanted = [p.get("photo") for p in safe.people] + [x.get(k) for x in safe.artifacts for k in ("file", "crop")]
        for name in filter(None, wanted):
            (folder / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(self.folder / name, folder / name)
        own_map = self.folder / "data" / "map.js"
        if own_map.is_file():
            shutil.copy2(own_map, folder / "data" / "map.js")


# Fields that hold an id, a date or the name of a dead person, never running text.
KEEP = {"id", "surname", "given", "name", "aka", "nickname", "sex", "grade", "role", "type", "date", "sources", "source", "file", "crop",
        "artifact", "artifacts", "place", "child", "parent", "of", "photo", "url", "color"}


def site_folder():
    """The site's files: beside this package in a copy of the project, inside it once installed with pip."""
    here = Path(__file__).resolve().parent
    for folder in (here.parent / "site", here / "_site"):
        if (folder / "index.html").is_file():
            return folder
    raise FileNotFoundError("the site's files are missing from this installation")

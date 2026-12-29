"""Check the archive against its rules, then build the site.

    python3 tools/build.py             # your archive in data/, or the invented example if there is none
    python3 tools/build.py example     # an archive kept in another folder

Writes site/data.js (for site/index.html) and dist/family-archive.html
(one file that opens anywhere and makes no network requests).
data/private/ is read only to check nothing from it leaked into the text.

Every word the checks look for is in English and in Italian: add yours beside them.
"""
import base64
import io
import json
import mimetypes
import re
import shutil
import sys
from pathlib import Path

LANGUAGES = ("en", "it")  # the files in site/js/lang/
PARTS = ["config", "people", "links", "events", "places", "sources",
         "artifacts", "leads", "summary", "research"]
TREE_GRADES = {"Proven", "Probable"}  # plus Possible, when the owner asks for that link
LEAD_GRADES = {"Possible", "Unresolved", "Disproven"}
LIVING_MAY_HAVE = {"id", "given", "surname", "aka", "nickname", "sex", "living", "branch"}  # and the birth date, if config.livingBirthDates says so
ID_NUMBER = re.compile(
    r"\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b"  # codice fiscale
    r"|\b\d{3}-\d{2}-\d{4}\b")  # US social security
DATE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")
FOOTNOTE = re.compile(r"\[\^([^\]]+)\]")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-ZÀ-Ý«])")
YEARS = re.compile(r"(circa |about |c\. )?(\d{4})–(\d{4})")  # the years written beside a suggested ancestor's name
BORN_IN = re.compile(r"\b(?:nat[oa]|born) (circa |about )?(?:nel |in )?(\d{4})")
DIED_IN = re.compile(r"\b(?:mort[oa] nel|died in|died) (\d{4})")
YOUNGEST_PARENT = 12
ABOUT = 5  # years of leeway for an approximate birth
BORN = r"\b(?:nat[oaie]|nacque(?:ro)?|nasc\w*|born|birth)\b"


class RuleBroken(Exception):
    pass


def archive_dir(root):
    """The folder that holds data/ and media/: this one once it has data, the invented example until then."""
    return root if (root / "data" / "config.json").is_file() else root / "example"


def load(archive):
    parts = {}
    for p in PARTS:
        path = archive / "data" / f"{p}.json"
        try:
            parts[p] = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            raise RuleBroken(f"{path} is missing") from None
        except json.JSONDecodeError as e:
            raise RuleBroken(f"{path} is not valid JSON: line {e.lineno}, {e.msg}") from None
    return parts


def is_living(person):
    return person.get("living", "unknown") is not False


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


def records(value):
    """Each object in the data, as one piece of text made of its own fields."""
    if isinstance(value, dict):
        own = [v for v in value.values() if isinstance(v, str)]
        own += [x for v in value.values() if isinstance(v, list) for x in v if isinstance(x, str)]
        yield " ".join(own)
    for child in value.values() if isinstance(value, dict) else value if isinstance(value, list) else []:
        yield from records(child)


def tells_birthplace(text, name, place):
    """The town stands in the same sentence as the name, or right after a word for being born.
    A town named elsewhere for another reason, such as a shipyard, gives nothing away."""
    if any(name.search(s) and place in s for s in SENTENCE_END.split(text)):
        return True
    return re.search(rf"{BORN}[^.]{{0,60}}{re.escape(place)}", text, re.IGNORECASE) is not None


def lifespan(years):
    """Birth and death out of a text such as «circa 1825–1900» or «nato nel 1741». Anything vaguer gives nothing."""
    span, born, died = (r.search(years or "") for r in (YEARS, BORN_IN, DIED_IN))
    if span:
        return {"born": span[2], "about": bool(span[1]), "died": span[3]}
    return {"born": born and born[2], "about": bool(born and born[1]), "died": died and died[1]}


def later(a, b):
    """Whether date a is after date b, as far as both go: 1892-07 is not after 1892."""
    n = min(len(a), len(b))
    return a[:n] > b[:n]


def impossible_dates(a):
    """Deaths before births, and parents too young or already dead. Wrong dates, or two people taken for one."""
    lives, names = {}, {}
    for p in a["people"]:
        birth, death = p.get("birth") or {}, p.get("death") or {}
        lives[p["id"]] = {"born": birth.get("date"), "about": bool(birth.get("about")), "died": death.get("date")}
        names[p["id"]] = p["id"]
    for e in a["events"]:
        if e.get("type") in ("born", "died") and e.get("date"):
            for pid in e.get("people", []):
                if pid in lives and not lives[pid][e["type"]]:
                    lives[pid][e["type"]] = e["date"]
    couples = [(f"link {k.get('child')}->{k.get('parent')}", k.get("child"), k.get("parent"), k.get("role")) for k in a["links"]]
    for lead in a["leads"]:
        c = lead.get("candidate")
        if not c or lead.get("grade") == "Disproven":
            continue
        key = c.get("id") or f"lead {lead.get('id')}"
        lives[key], names[key] = lifespan(c.get("years")), f"lead {lead.get('id')}"
        couples.append((f"lead {lead.get('id')}", c.get("child"), key, c.get("role")))

    errs = []
    for key, life in lives.items():
        if life["born"] and life["died"] and later(life["born"], life["died"]):
            errs.append(f"{names[key]}: died ({life['died']}) before being born ({life['born']})")
    for where, child, parent, role in couples:
        kid, old = lives.get(child), lives.get(parent)
        if not kid or not old or not kid["born"]:
            continue
        if old["born"]:
            age = int(kid["born"][:4]) - int(old["born"][:4])
            if age + ABOUT * (kid["about"] + old["about"]) < YOUNGEST_PARENT:
                errs.append(f"{where}: the {role} was {age} when the child was born")
        if old["died"]:
            late = int(kid["born"][:4]) - int(old["died"][:4]) > 1 if role == "father" else later(kid["born"], old["died"])
            if late and not kid["about"]:
                errs.append(f"{where}: the child was born ({kid['born']}) after the {role} died ({old['died']})")
    return errs


def publishable(a):
    """What goes into the site: everything except the research log, bar its open slots."""
    rounds = [{k: r[k] for k in ("n", "date", "openSlots") if k in r} for r in a["research"].get("rounds", [])]
    return {**a, "research": {"rounds": rounds}}


def validate(a, root=None, private=None):
    errs = []
    config = a["config"]
    birth_dates = config.get("livingBirthDates") is True
    may_have = LIVING_MAY_HAVE | ({"birth"} if birth_dates else set())
    allowed = "name and birth date only" if birth_dates else "name only"
    if config.get("language", "en") not in LANGUAGES:
        errs.append(f"config: language must be one of {', '.join(LANGUAGES)}")
    people = {p["id"]: p for p in a["people"]}
    sources = {s["id"]: s for s in a["sources"]}
    places = {p["id"] for p in a["places"]}
    artifacts = {x["id"] for x in a["artifacts"]}
    living = {pid for pid, p in people.items() if is_living(p)}

    for name in ("people", "events", "places", "sources", "artifacts", "leads"):
        ids = [x.get("id") for x in a[name]]
        for dup in sorted({i for i in ids if ids.count(i) > 1}):
            errs.append(f"{name}: duplicate id {dup}")

    def cite(where, item, required=True):
        ids = item.get("sources") or []
        if required and not ids:
            errs.append(f"{where}: no source")
        for s in ids:
            if s not in sources:
                errs.append(f"{where}: unknown source {s}")

    def own_parent(link):
        """The owner's word settles who their own parents are, and nothing else."""
        return link.get("child") == a["config"].get("rootPerson") and any(
            sources.get(s, {}).get("type") == "statement" and sources[s].get("ownParents") is True
            for s in link.get("sources", []))

    def need_image(where, item):
        if item.get("grade") == "Proven" and not any(
                sources.get(s, {}).get("sawImage") for s in item.get("sources", [])):
            errs.append(f"{where}: Proven without a seen image")

    def know(where, pid):
        if pid not in people:
            errs.append(f"{where}: unknown person {pid}")

    if a["config"].get("rootPerson") not in people:
        errs.append("config: rootPerson is not in people")

    for pid, p in people.items():
        if pid in living:
            for field in sorted(set(p) - may_have):
                errs.append(f"living person {pid} has {field} ({allowed})")
            for field in sorted(set(p.get("birth") or {}) - {"date"}):
                errs.append(f"living person {pid} has birth {field} ({allowed})")
        if p.get("photo") and root is not None and not (root / p["photo"]).is_file():
            errs.append(f"person {pid}: missing file {p['photo']}")

    parents = {}
    for link in a["links"]:
        where = f"link {link.get('child')}->{link.get('parent')}"
        know(where, link.get("child"))
        know(where, link.get("parent"))
        if link.get("role") not in ("father", "mother"):
            errs.append(f"{where}: role must be father or mother")
        if link.get("grade") not in TREE_GRADES:
            errs.append(f"{where}: only Proven or Probable links go in the tree (use leads)")
        if not str(link.get("reason", "")).strip():
            errs.append(f"{where}: no reason")
        cite(where, link)
        if not own_parent(link):
            need_image(where, link)
        slot = parents.setdefault(link.get("child"), {})
        if link.get("role") in slot:
            errs.append(f"{where}: child has two {link['role']}s")
        slot[link.get("role")] = link.get("parent")

    def ancestor_loop(pid, trail):
        if pid in trail:
            return True
        return any(ancestor_loop(q, trail | {pid}) for q in parents.get(pid, {}).values())

    if any(ancestor_loop(pid, frozenset()) for pid in parents):
        errs.append("links: cycle (someone is their own ancestor)")

    for e in a["events"]:
        where = f"event {e.get('id')}"
        cite(where, e)
        need_image(where, e)
        if e.get("date") and not DATE.match(e["date"]):
            errs.append(f"{where}: date must be YYYY, YYYY-MM or YYYY-MM-DD")
        if e.get("place") and e["place"] not in places:
            errs.append(f"{where}: unknown place {e['place']}")
        for pid in e.get("people", []):
            know(where, pid)
            if pid in living and (e.get("date") or e.get("place")):
                errs.append(f"{where} dates or places a living person ({pid})")
        for x in e.get("artifacts", []):
            if x not in artifacts:
                errs.append(f"{where}: unknown artifact {x}")

    for x in a["artifacts"]:
        where = f"artifact {x.get('id')}"
        if x.get("source") not in sources:
            errs.append(f"{where}: unknown source {x.get('source')}")
        for pid in x.get("people", []):
            know(where, pid)
            if pid in living:
                errs.append(f"{where}: shows a living person ({pid})")
        for key in ("file", "crop"):
            f = x.get(key)
            if key == "file" and not f:
                errs.append(f"{where}: no file")
            elif f and root is not None and not (root / f).is_file():
                errs.append(f"{where}: missing file {f}")

    # A suggested parent may hang from a person in the tree or from another lead's suggested parent.
    suggested = {lead["candidate"]["id"] for lead in a["leads"] if (lead.get("candidate") or {}).get("id")}
    for pid in sorted(suggested & set(people)):
        errs.append(f"lead candidate {pid} is already a person")

    for lead in a["leads"]:
        where = f"lead {lead.get('id')}"
        for field in ("claim", "caution", "toSettle"):
            if not str(lead.get(field, "")).strip():
                errs.append(f"{where}: no {field}")
        if lead.get("grade") not in LEAD_GRADES:
            errs.append(f"{where}: grade must be Possible, Unresolved or Disproven")
        cite(where, lead)
        for pid in lead.get("people", []):
            know(where, pid)
        if lead.get("candidate"):
            if lead["candidate"].get("child") not in suggested:
                know(where, lead["candidate"].get("child"))
        if lead.get("siblings"):
            if lead["siblings"].get("of") not in suggested:
                know(where, lead["siblings"].get("of"))
            for sibling in lead["siblings"].get("people", []):
                if not str(sibling.get("name", "")).strip():
                    errs.append(f"{where}: a sibling has no name")
                cite(f"{where}, {sibling.get('name') or 'sibling'}", sibling)

    errs += impossible_dates(a)

    for section in a["summary"].get("sections", []):
        for block in section.get("blocks", []):
            for text in strings(block):
                for ref in FOOTNOTE.findall(text):
                    if ref not in sources:
                        errs.append(f"summary {section.get('id')}: unknown source {ref}")
            if block.get("type") == "figure" and block.get("artifact") not in artifacts:
                errs.append(f"summary {section.get('id')}: unknown artifact {block.get('artifact')}")

    texts = list(strings(a))
    if any(ID_NUMBER.search(t) for t in texts):
        errs.append("an ID number (codice fiscale or social security) is in the data")

    shared = list(records(publishable(a)))
    for pid, secret in (private or {}).get("people", {}).items():
        person = people.get(pid)
        if not person:
            continue
        called = {person["given"], person["given"].split()[0], person.get("nickname"), *(person.get("aka") or [])} - {None}
        name = re.compile(rf"\b(?:{'|'.join(map(re.escape, sorted(called, key=len, reverse=True)))})\b")
        about = [t for t in shared if name.search(t)]
        if secret.get("birthPlace") and any(tells_birthplace(t, name, secret["birthPlace"]) for t in about):
            errs.append(f"private birthplace of {pid} appears beside their name")
    return errs


def script_safe(text):
    return text.replace("</", "<\\/")


def data_uri(path):
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    if path.suffix == ".woff2":
        mime = "font/woff2"
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"


def lighter_uri(path):
    """A smaller copy of a picture for the single file. The original stays as it is."""
    original = data_uri(path)
    try:
        from PIL import Image, ImageChops
        image = Image.open(path).convert("RGB")
    except Exception:  # no Pillow, or not a picture it can read
        return original

    def encoded(picture, kind, **options):
        out = io.BytesIO()
        picture.save(out, kind.upper(), **options)
        return f"data:image/{kind};base64,{base64.b64encode(out.getvalue()).decode()}"

    image.thumbnail((1400, 1400))
    red, _, blue = image.split()
    coloured = sum(ImageChops.difference(red, blue).histogram()[13:]) / (image.width * image.height)
    if path.suffix == ".png" and max(image.size) > 900 and coloured < 0.005:  # a scanned printed page
        return min(original, encoded(image.convert("L").convert("RGB").quantize(4), "png", optimize=True), key=len)
    return min(original, encoded(image, "jpeg", quality=75, optimize=True),
               encoded(image.quantize(32), "png", optimize=True), key=len)


def single_file(site, media):
    """One file with everything inside. The program comes first and the heavy parts last,
    so a viewer that shows only the start of a big file still works."""
    html = (site / "index.html").read_text(encoding="utf-8")
    fonts = []

    def style(match):
        css_path = site / match.group(1)

        def inline(css):
            return re.sub(r"url\(['\"]?((?!data:)[^'\")]+)['\"]?\)",
                          lambda m: f"url({data_uri(css_path.parent / m.group(1))})", css)

        css = css_path.read_text(encoding="utf-8")
        face = re.compile(r"@font-face\s*\{[^}]*\}")
        fonts.extend(inline(block) for block in face.findall(css))
        return f"<style>\n{inline(face.sub('', css))}\n</style>"

    def script(match):
        body = (site / match.group(1)).read_text(encoding="utf-8")
        return f"<script>\n{script_safe(body)}\n</script>"

    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', style, html)
    html = re.sub(r'<script src="([^"]+)"></script>', script, html)
    tail = [f"<style>\n{chr(10).join(fonts)}\n</style>"] if fonts else []
    # One script per picture: if the file is cut short, the pictures before the cut still show.
    tail += [f"<script>(window.MEDIA = window.MEDIA || {{}})[{script_safe(json.dumps(m))}] = \"{lighter_uri(site / m)}\";</script>"
             for m in media]
    end = html.rindex("</body>")
    html = html[:end] + "".join(f"{part}\n" for part in tail) + html[end:]
    csp = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
           "img-src data:; font-src data:; base-uri 'none'; form-action 'none'")
    return html.replace("<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{csp}">', 1)


def build(root, folder=None):
    root = Path(root)
    folder = Path(folder) if folder else archive_dir(root)
    archive = load(folder)
    secret_file = folder / "data" / "private" / "living.json"
    private = json.loads(secret_file.read_text(encoding="utf-8")) if secret_file.is_file() else {}
    errs = validate(archive, root=folder, private=private)
    if errs:
        raise RuleBroken("\n".join(errs))

    site = root / "site"
    # Portraits first, then records in the archive's own order: the order they are written into the single file.
    media = list(dict.fromkeys([p["photo"] for p in archive["people"] if p.get("photo")]
                               + [x[k] for x in archive["artifacts"] for k in ("crop", "file") if x.get(k)]))
    shutil.rmtree(site / "media", ignore_errors=True)
    for m in media:
        (site / m).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(folder / m, site / m)

    body = json.dumps(publishable(archive), ensure_ascii=False, separators=(",", ":"))
    (site / "data.js").write_text(f"window.ARCHIVE = {script_safe(body)};\n", encoding="utf-8")
    own_map = folder / "data" / "map.js"
    (site / "own-map.js").write_text(own_map.read_text(encoding="utf-8") if own_map.is_file() else "", encoding="utf-8")
    (root / "dist").mkdir(exist_ok=True)
    (root / "dist" / "family-archive.html").write_text(single_file(site, media), encoding="utf-8")
    return archive

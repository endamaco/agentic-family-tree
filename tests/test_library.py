"""The library, as its users see it."""
import copy
import importlib.util
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from agentic_family_tree import Archive, RuleBroken  # noqa: E402
from agentic_family_tree.agent_tools import tools  # noqa: E402

EXAMPLE = ROOT / "example"


class Reading(unittest.TestCase):
    def setUp(self):
        self.a = Archive.open(EXAMPLE)

    def test_the_example_is_sound(self):
        self.assertEqual([], self.a.problems())

    def test_search_wants_every_word_and_forgives_accents(self):
        found = self.a.search("VITO sélvani")
        self.assertEqual("vito-selvani", found[0]["record"]["id"])
        self.assertEqual([], self.a.search("vito zzz"))
        self.assertEqual([], self.a.search(" "))

    def test_about_a_person_brings_the_sources(self):
        about = self.a.about("vito-selvani")
        self.assertIn("S004", [s["id"] for s in about["sources"]])
        self.assertIn("L001", [x["id"] for x in about["leads"]])
        self.assertIsNone(self.a.about("nobody"))

    def test_the_weakest_link_is_the_least_certain_step(self):
        self.assertEqual("L001", self.a.weakest_link("c-nicola")["lead"])
        self.assertIsNone(self.a.weakest_link("nobody"))

    def test_open_questions_name_the_record_to_look_for(self):
        questions = self.a.open_questions()
        rose = next(q for q in questions if q.get("child") == "rose-carbonesi" and q["role"] == "father")
        self.assertIn("birth certificate", rose["lookFor"])
        self.assertNotIn("Disproven", [q.get("grade") for q in questions])


class Living(unittest.TestCase):
    def names(self, archive):
        return [p["given"] for p in archive.people if p.get("living", "unknown") is not False]

    def test_no_living_name_survives(self):
        a = Archive.open(EXAMPLE)
        text = json.dumps(a.without_living().parts, ensure_ascii=False)
        for name in self.names(a):
            self.assertNotRegex(text, rf"\b{name}\b")
        for p in a.people:
            if p["living"] is not False:
                self.assertNotIn(p["id"], text)
        self.assertIn("Vito", text)

    def test_unknown_status_counts_as_living(self):
        a = Archive.open(EXAMPLE)
        parts = copy.deepcopy(a.parts)
        next(p for p in parts["people"] if p["id"] == "ellen-drayburn" or p["given"] == "Ellen").pop("living")
        self.assertNotRegex(json.dumps(Archive(parts).without_living().parts), r"\bEllen\b")

    def test_the_original_is_untouched(self):
        a = Archive.open(EXAMPLE)
        before = json.dumps(a.parts)
        a.without_living()
        self.assertEqual(before, json.dumps(a.parts))

    def test_agent_tools_leave_the_living_out_and_cannot_write_by_default(self):
        a = Archive.open(EXAMPLE)
        functions = {f.__name__: f for f in tools(a)}
        self.assertNotIn("add_records", functions)
        said = json.dumps([functions["open_questions"](), functions["search_archive"]("selvani"),
                           functions["weakest_link"]("c-nicola"), functions["read_person"]("nora-selvani"),
                           functions["weakest_link"]("paul-selvani")])
        for name in self.names(a):
            self.assertNotRegex(said, rf"\b{name}\b")
        self.assertIn("error", functions["read_person"]("nora-selvani"))
        everything = {f.__name__: f for f in tools(a, include_living=True)}
        self.assertEqual("Nora", everything["read_person"]("nora-selvani")["person"]["given"])


class Writing(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "mine"
        shutil.copytree(EXAMPLE, self.folder)
        self.a = Archive.open(self.folder)

    def files(self):
        return {p.name: p.read_text(encoding="utf-8") for p in (self.folder / "data").iterdir()}

    def test_a_good_patch_is_saved(self):
        self.a.merge({"places": [{"id": "new", "name": "New", "lat": 1, "lon": 2}]})
        self.assertEqual("New", next(p for p in Archive.open(self.folder).places if p["id"] == "new")["name"])

    def test_a_link_is_replaced_by_child_and_role(self):
        n = len(self.a.links)
        self.a.merge({"links": [dict(self.a.links[2], reason="Told twice.")]})
        self.assertEqual(n, len(self.a.links))

    def test_a_patch_that_breaks_a_rule_writes_nothing(self):
        before = self.files()
        with self.assertRaises(RuleBroken):
            self.a.merge({"places": [{"id": "x", "name": "X", "lat": 1, "lon": 2}],
                          "events": [{"id": "E900", "type": "born", "title": "No source", "people": []}]})
        with self.assertRaises(ValueError):
            self.a.merge({"config": []})
        with self.assertRaises(ValueError):
            self.a.merge({"places": [{"name": "no id"}]})
        self.assertEqual(before, self.files())

    def test_the_site_is_built_away_from_the_project(self):
        out = self.a.build(self.folder / "out" / "tree.html")
        self.assertIn("Selvani", out.read_text(encoding="utf-8"))

    def test_a_public_site_has_nobody_living(self):
        out = self.a.build(self.folder / "public.html", public_from="joseph-selvani").read_text(encoding="utf-8")
        page = out[out.index("window.ARCHIVE = "):].split("\n", 1)[0]
        for p in self.a.people:
            if p["living"] is not False:
                self.assertNotIn(p["id"], page)
                self.assertNotRegex(page, rf"\b{p['given']}\b")
        self.assertIn("vito-selvani", page)
        with self.assertRaises(ValueError):
            self.a.build(self.folder / "x.html", public_from="nora-selvani")


class Frameworks(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("langchain_core"), "needs langchain-core")
    def test_langchain_accepts_the_functions(self):
        from langchain_core.tools import tool
        search = next(t for t in map(tool, tools(Archive.open(EXAMPLE))) if t.name == "search_archive")
        self.assertIn("Vito", str(search.invoke({"text": "vito"})))

    @unittest.skipUnless(importlib.util.find_spec("mcp"), "needs mcp")
    def test_the_mcp_server_answers(self):
        import asyncio
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client

        async def talk():
            start = StdioServerParameters(command=sys.executable, args=["-m", "agentic_family_tree", "mcp", str(EXAMPLE)], cwd=str(ROOT))
            async with stdio_client(start) as (r, w), ClientSession(r, w) as session:
                await session.initialize()
                names = {t.name for t in (await session.list_tools()).tools}
                return names, str(await session.call_tool("search_archive", {"text": "vito"}))
        names, answer = asyncio.run(talk())
        self.assertEqual({"search_archive", "read_person", "open_questions", "weakest_link"}, names)
        self.assertIn("Selvani", answer)


if __name__ == "__main__":
    unittest.main()

"""The tools of the research agent: what it may write, and what it may not."""
import importlib.util
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from agentic_family_tree import Archive  # noqa: E402
from agentic_family_tree.archive import HIDDEN  # noqa: E402
from agentic_family_tree.research_tools import empty_places, living_names, research_tools  # noqa: E402

EXAMPLE = ROOT / "example"
SOURCE = {"id": "S900", "type": "web page", "title": "Births of Borgoselva, 1850", "url": "https://example.org/1850",
          "quote": "Nicola, figlio di Domenico", "accessed": "2026-12-30", "sawImage": False}
LEAD = {"id": "L900", "grade": "Possible", "claim": "Nicola was born in 1850.", "caution": "From an index.",
        "toSettle": "His birth act.", "sources": ["S900"], "people": []}


class Research(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "mine"
        shutil.copytree(EXAMPLE, self.folder)
        self.a = Archive.open(self.folder)
        self.asked, self.answer = [], True

        def approve(patch):
            self.asked.append(patch)
            return self.answer
        self.f = {f.__name__: f for f in research_tools(self.a, approve)}

    def files(self):
        return {str(p): p.read_bytes() for p in self.folder.rglob("*") if p.is_file()}

    def propose(self, **patch):
        return self.f["propose_records"](patch)

    def test_a_lead_with_its_source_is_written_after_a_yes(self):
        self.assertEqual({"written": True}, self.propose(sources=[SOURCE], leads=[LEAD]))
        self.assertEqual(1, len(self.asked))
        self.assertIn("L900", [x["id"] for x in Archive.open(self.folder).leads])

    def test_a_no_writes_nothing(self):
        self.answer, before = False, self.files()
        self.assertFalse(self.propose(sources=[SOURCE], leads=[LEAD])["written"])
        self.assertEqual(before, self.files())

    def test_what_the_agent_may_not_do_never_reaches_the_owner(self):
        before = self.files()
        person = {"id": "new-one", "given": "Nicola", "surname": "Selvani", "sex": "M", "living": False}
        link = {"child": "filomena-tarusci", "parent": "new-one", "role": "father", "reason": "x", "sources": ["S900"]}
        for why, patch in {
            "proven": {"sources": [SOURCE], "people": [person], "links": [link | {"grade": "Proven"}]},
            "a picture nobody saw": {"sources": [SOURCE | {"sawImage": True}]},
            "a source with no address": {"sources": [{k: v for k, v in SOURCE.items() if k != "url"}]},
            "a source with no words": {"sources": [SOURCE | {"quote": " "}]},
            "someone who may be alive": {"people": [person | {"living": "unknown"}]},
            "no status": {"people": [{k: v for k, v in person.items() if k != "living"}]},
            "replacing a source": {"sources": [SOURCE | {"id": "S004"}]},
            "replacing a link": {"links": [dict(self.a.links[2], reason="other", grade="Probable")]},
            "blacked out words": {"sources": [SOURCE], "leads": [LEAD | {"claim": f"{HIDDEN} said so"}]},
            "a rule of the archive": {"leads": [LEAD | {"sources": []}]},
            "a file it cannot make": {"artifacts": [{"id": "D9"}]},
            "nothing": {},
            "nonsense": {"leads": "x"},
            "more nonsense": {"leads": ["x"]},
        }.items():
            with self.subTest(why):
                answer = self.propose(**patch)
                self.assertFalse(answer["written"])
                self.assertTrue(answer["problems"])
        self.assertEqual([], self.asked)
        self.assertEqual(before, self.files())

    def test_refusals_do_not_name_the_living(self):
        said = json.dumps(self.propose(sources=[SOURCE], events=[
            {"id": "E900", "type": "born", "date": "1980", "title": "x", "grade": "Probable", "sources": ["S900"],
             "people": ["nora-selvani"]}]))
        self.assertNotIn("nora", said.lower())

    def test_changes_made_by_hand_in_the_meantime_are_kept(self):
        path = self.folder / "data" / "leads.json"
        by_hand = json.loads(path.read_text(encoding="utf-8")) + [LEAD | {"id": "L800", "sources": ["S001"]}]

        def approve(_):
            path.write_text(json.dumps(by_hand), encoding="utf-8")
            return True
        f = {f.__name__: f for f in research_tools(self.a, approve)}
        self.assertTrue(f["propose_records"]({"sources": [SOURCE], "leads": [LEAD]})["written"])
        self.assertLessEqual({"L800", "L900"}, {x["id"] for x in Archive.open(self.folder).leads})

    def test_the_empty_places_are_those_of_the_diary(self):
        slots = {s["number"] for s in self.a.research["rounds"][-1]["openSlots"]}
        self.assertEqual(slots, set(empty_places(self.a)))

    def test_a_round_keeps_what_was_checked_and_what_comes_next(self):
        done = self.f["close_round"]("Who was Nicola's mother?", "Nothing | found.",
                                     [{"where": "Index 1846–1855", "query": "Selvani", "years": "1850", "result": "nothing"}],
                                     [{"child": "c-nicola", "role": "mother", "record": "His marriage act."}])
        a = Archive.open(self.folder)
        last = a.research["rounds"][-1]
        self.assertEqual(2, last["n"])
        self.assertEqual("nothing", last["checked"][0]["result"])
        slots = {s["number"]: s["record"] for s in last["openSlots"]}
        self.assertEqual("His marriage act.", slots[33])
        self.assertIn("birth certificate", slots[10])
        self.assertEqual([], a.problems())
        page = (self.folder / done["page"]).read_text(encoding="utf-8")
        self.assertTrue(done["page"].startswith("research/findings/02-"))
        self.assertIn("Index 1846–1855", page)
        self.assertEqual(1, len(self.f["past_checks"]("index 1846")))

    def test_a_round_that_says_nothing_checkable_is_refused(self):
        before = self.files()
        for checked in ([], [{"where": "FamilySearch", "result": " "}], ["x"]):
            self.assertFalse(self.f["close_round"]("Q", "S", checked, [])["written"])
        self.assertEqual(before, self.files())

    def test_past_checks_and_open_questions_hide_the_living(self):
        said = json.dumps(self.f["past_checks"](""), ensure_ascii=False)
        self.assertIn("act no. 47", said)
        for p in self.a.people:
            if p["living"] is not False:
                self.assertNotRegex(said, rf"\b{p['given']}\b")

    def test_a_question_that_names_the_living_is_noticed(self):
        self.assertEqual(["Nora Selvani"], living_names(self.a, "who are nora SELVANI's parents?"))
        self.assertEqual([], living_names(self.a, "Who was Vito Selvani's father?"))

    def test_the_guide_is_read_by_section(self):
        self.assertIn("How to search", str(self.f["italian_guide"]()))
        self.assertIn("young man", self.f["italian_guide"]("Conscription (leva)")["text"])
        self.assertIn("sections", self.f["italian_guide"]("zzz"))


@unittest.skipUnless(importlib.util.find_spec("langchain_anthropic"), "needs langchain and langchain-anthropic")
class Program(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("researcher", ROOT / "examples" / "langchain_researcher.py")
        self.program = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.program)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "mine"
        shutil.copytree(EXAMPLE, self.folder)

    def test_a_whole_round_with_a_scripted_model(self):
        from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
        from langchain_core.messages import AIMessage

        class Scripted(GenericFakeChatModel):
            def bind_tools(self, tools, **_):
                return self

        def call(n, name, **args):
            return AIMessage("", tool_calls=[{"id": str(n), "name": name, "args": args}])
        script = [call(1, "propose_records", patch={"sources": [SOURCE], "leads": [LEAD]}),
                  call(2, "close_round", question="Q", summary="S", checked=[{"where": "W", "result": "R"}], next_records=[]),
                  AIMessage("A new lead.")]
        with mock.patch.object(self.program, "brain", lambda: Scripted(messages=iter(script))), \
                mock.patch("builtins.input", return_value="y"), mock.patch("builtins.print") as said:
            self.program.main(str(self.folder), "Who was Nicola's father?")
        a = Archive.open(self.folder)
        self.assertIn("L900", [x["id"] for x in a.leads])
        self.assertEqual(2, len(a.research["rounds"]))
        self.assertIn("A new lead.", str(said.mock_calls))

    def test_a_living_name_stops_before_anything_is_sent(self):
        with mock.patch.object(self.program, "brain", side_effect=AssertionError), self.assertRaisesRegex(SystemExit, "Nora Selvani"):
            self.program.main(str(self.folder), "Who are Nora Selvani's parents?")


@unittest.skipUnless(importlib.util.find_spec("langchain_google_genai"), "needs langchain and langchain-google-genai")
class GeminiProgram(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("gemini", ROOT / "examples" / "langchain_researcher_gemini.py")
        self.program = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.program)
        self.said = mock.patch("builtins.print").start()
        self.addCleanup(mock.patch.stopall)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "mine"
        shutil.copytree(EXAMPLE, self.folder)

    def web(self, **candidate):
        """The two web tools, with a Gemini that answers as told."""
        from google.genai import types
        answer = types.GenerateContentResponse(candidates=[types.Candidate(
            content=types.Content(role="model", parts=[types.Part(text="words")]), **candidate)])
        with mock.patch.object(self.program.genai, "Client") as client:
            client.return_value.models.generate_content.return_value = answer
            tools = self.program.filtered_web(Archive.open(self.folder), self.program.Spent())
        return {t.name: t for t in tools}

    def found(self, *urls):
        from google.genai import types
        chunks = [types.GroundingChunk(web=types.GroundingChunkWeb(uri=u, title="t")) for u in urls]
        return self.web(grounding_metadata=types.GroundingMetadata(grounding_chunks=chunks))

    def test_sites_that_forbid_programs_are_not_sources_and_are_not_opened(self):
        f = self.found("https://example.org/a", "https://www.ancestry.com/b")
        pages = f["search_web"].invoke({"query": "Selvani"})["pages"]
        self.assertEqual(["https://example.org/a"], [p["url"] for p in pages])
        self.assertIn("error", f["read_page"].invoke({"url": "https://www.familysearch.org/x", "look_for": "Vito"}))

    def test_results_that_cannot_be_read_are_a_failure_and_not_a_blank(self):
        with mock.patch.object(self.program, "real_url", return_value=""):
            said = self.found(self.program.REDIRECT + "x")["search_web"].invoke({"query": "Selvani"})
        self.assertIn("NOT done", said["error"])

    def test_following_a_redirect_uses_a_certificate_bundle(self):
        with mock.patch.object(self.program.urllib.request, "build_opener") as opener:
            self.program.real_url(self.program.REDIRECT + "x")
        self.assertIn(self.program.CERTIFICATES, opener.call_args.args)

    def test_a_page_that_was_not_opened_is_not_quoted(self):
        read = self.web()["read_page"]
        self.assertIn("error", read.invoke({"url": "https://example.org/a", "look_for": "Vito"}))

    def test_what_gemini_searched_and_opened_by_itself_is_printed(self):
        from langchain_core.messages import AIMessage
        calls = [{"queries": ["Selvani 1850"]}, {"urls": ["https://example.org/a", "https://www.ancestry.com/b"]}]
        message = AIMessage(content=[{"type": "server_tool_call", "name": "web", "args": a} for a in calls],
                            response_metadata={"grounding_metadata": {"grounding_chunks": [
                                {"web": {"uri": "https://example.org/page", "title": "example.org"}}]}})
        said = "\n".join(self.program.web_trace(message))
        self.assertIn("search: Selvani 1850", said)
        self.assertIn("read: https://example.org/a", said)
        self.assertIn("WARNING: a site that forbids programs, asked for by Gemini: https://www.ancestry.com/b", said)
        self.assertIn("source: example.org https://example.org/page", said)

    def test_a_living_name_stops_before_anything_is_sent(self):
        with mock.patch.object(self.program, "ChatGoogleGenerativeAI", side_effect=AssertionError), \
                self.assertRaisesRegex(SystemExit, "Nora Selvani"):
            self.program.main(str(self.folder), "Who are Nora Selvani's parents?")

    def test_a_whole_round_with_a_scripted_model(self):
        from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
        from langchain_core.messages import AIMessage

        class Scripted(GenericFakeChatModel):
            def bind_tools(self, tools, **_):
                return self

        def call(n, name, **args):
            return AIMessage("", tool_calls=[{"id": str(n), "name": name, "args": args}])
        for web in ("filtered", "native"):
            with self.subTest(web):
                before = len(Archive.open(self.folder).research["rounds"])
                script = [call(1, "close_round", question="Q", summary="S",
                               checked=[{"where": "W", "result": "R"}], next_records=[]), AIMessage("Done.")]
                with mock.patch.object(self.program, "brain", lambda: Scripted(messages=iter(script))), \
                        mock.patch.object(self.program.genai, "Client"), \
                        mock.patch.dict("os.environ", {"GOOGLE_API_KEY": "fake"}):
                    self.program.main(str(self.folder), "Who was Nicola's father?", web=web)
                self.assertEqual(before + 1, len(Archive.open(self.folder).research["rounds"]))


if __name__ == "__main__":
    unittest.main()

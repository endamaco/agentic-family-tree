"""The archive's rules, as tests. Run: python3 -m unittest discover -s tests"""
import copy
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from agentic_family_tree import build  # noqa: E402


def minimal():
    """A small valid archive: a living root, a dead father, one record."""
    return {
        "config": {"rootPerson": "me", "title": "Test archive"},
        "people": [
            {"id": "me", "given": "Ada", "surname": "Test", "sex": "F", "living": True},
            {"id": "dad", "given": "Bruno", "surname": "Test", "sex": "M", "living": False,
             "birth": {"date": "1901", "place": "town"}},
        ],
        "links": [
            {"child": "me", "parent": "dad", "role": "father", "grade": "Probable",
             "reason": "Family statement.", "sources": ["S1"]},
        ],
        "events": [
            {"id": "E1", "type": "birth", "date": "1901", "place": "town", "people": ["dad"],
             "title": "Bruno is born", "text": "Born in town.", "grade": "Probable", "sources": ["S1"]},
        ],
        "places": [{"id": "town", "name": "Town", "lat": 45.0, "lon": 12.0}],
        "sources": [{"id": "S1", "type": "statement", "title": "Told by Ada", "sawImage": False,
                     "accessed": "2026-12-24"}],
        "artifacts": [],
        "leads": [],
        "summary": {"title": "The family", "sections": [
            {"id": "a", "title": "A", "blocks": [{"type": "p", "text": "Bruno.[^S1]"}]}]},
        "research": {"rounds": []},
    }


def errors(archive, **kw):
    return "\n".join(build.validate(archive, **kw))


class Rules(unittest.TestCase):
    def test_a_minimal_archive_is_valid(self):
        self.assertEqual(build.validate(minimal()), [])

    def test_a_link_needs_a_source(self):
        a = minimal(); a["links"][0]["sources"] = []
        self.assertIn("link me->dad: no source", errors(a))

    def test_a_link_needs_a_reason_for_its_grade(self):
        a = minimal(); a["links"][0]["reason"] = " "
        self.assertIn("link me->dad: no reason", errors(a))

    def test_possible_links_belong_in_leads_not_in_the_tree(self):
        a = minimal(); a["links"][0]["grade"] = "Possible"
        self.assertIn("only Proven or Probable", errors(a))

    def test_proven_needs_a_source_whose_image_was_seen(self):
        a = minimal(); a["links"][0]["grade"] = "Proven"
        self.assertIn("Proven without a seen image", errors(a))
        a["sources"][0]["sawImage"] = True
        self.assertEqual(build.validate(a), [])

    def test_the_root_person_may_prove_their_own_parents_by_their_word(self):
        a = minimal(); a["links"][0]["grade"] = "Proven"; a["sources"][0]["ownParents"] = True
        self.assertEqual(build.validate(a), [])

    def test_that_word_proves_nothing_else(self):
        a = minimal(); a["sources"][0]["ownParents"] = True
        a["people"].append({"id": "nan", "given": "Cora", "surname": "Test", "sex": "F", "living": False})
        a["links"].append({"child": "dad", "parent": "nan", "role": "mother", "grade": "Proven",
                           "reason": "Family statement.", "sources": ["S1"]})
        a["events"][0]["grade"] = "Proven"
        out = errors(a)
        self.assertIn("link dad->nan: Proven without a seen image", out)
        self.assertIn("event E1: Proven without a seen image", out)

    def test_an_event_needs_a_source(self):
        a = minimal(); a["events"][0]["sources"] = []
        self.assertIn("event E1: no source", errors(a))

    def test_unknown_ids_are_rejected(self):
        a = minimal(); a["events"][0]["sources"] = ["S9"]
        a["events"][0]["place"] = "nowhere"
        a["summary"]["sections"][0]["blocks"][0]["text"] = "x[^S8]"
        out = errors(a)
        self.assertIn("unknown source S9", out)
        self.assertIn("unknown place nowhere", out)
        self.assertIn("unknown source S8", out)

    def test_a_living_person_may_show_a_birth_date_and_nothing_else(self):
        a = minimal(); a["people"][0]["birth"] = {"date": "1987-03-04"}
        self.assertIn("living person me has birth (name only)", errors(a), "unless the owner asks for it, not even that")
        a["config"]["livingBirthDates"] = True
        self.assertEqual("", errors(a))
        a["people"][0]["birth"]["place"] = "home"
        self.assertIn("living person me has birth place", errors(a))
        a = minimal(); a["people"][0]["story"] = "x"
        self.assertIn("living person me has story", errors(a))

    def test_unknown_living_status_is_treated_as_living(self):
        a = minimal(); a["people"][1]["living"] = "unknown"
        out = errors(a)
        self.assertIn("living person dad has birth place", out)
        self.assertIn("event E1 dates or places a living person", out)

    def test_a_lead_needs_caution_and_the_settling_record(self):
        a = minimal(); a["leads"] = [{"id": "L1", "claim": "x", "grade": "Possible", "sources": ["S1"]}]
        out = errors(a)
        self.assertIn("lead L1: no caution", out)
        self.assertIn("lead L1: no toSettle", out)

    def test_a_lead_can_hang_from_another_leads_candidate(self):
        base = {"claim": "x", "caution": "x", "toSettle": "x", "grade": "Possible", "sources": ["S1"]}
        a = minimal(); a["leads"] = [
            dict(base, id="L1", candidate={"id": "c-old", "child": "dad", "role": "father", "name": "Old"}),
            dict(base, id="L2", candidate={"child": "c-old", "role": "father", "name": "Older"})]
        self.assertEqual(build.validate(a), [])
        a["leads"][1]["candidate"]["child"] = "nobody"
        self.assertIn("lead L2: unknown person nobody", errors(a))

    def test_suggested_siblings_need_a_known_person_a_name_and_a_source(self):
        a = minimal()
        lead = {"id": "L1", "claim": "Bruno had a brother.", "caution": "One list.", "toSettle": "A baptism.",
                "grade": "Possible", "sources": ["S1"],
                "siblings": {"of": "dad", "people": [{"name": "Carlo Test", "years": "1903", "text": "A farmer.", "sources": ["S1"]}]}}
        a["leads"] = [lead]
        self.assertEqual(build.validate(a), [])
        lead["siblings"]["of"] = "ghost"
        lead["siblings"]["people"][0].update(name="", sources=["S9"])
        found = errors(a)
        self.assertIn("unknown person ghost", found)
        self.assertIn("lead L1: a sibling has no name", found)
        self.assertIn("unknown source S9", found)
        lead["siblings"]["people"][0]["sources"] = []
        self.assertIn("no source", errors(a))

    def test_an_unknown_language_is_refused(self):
        a = minimal(); a["config"]["language"] = "xx"
        self.assertIn("language must be one of en, it", errors(a))

    def test_id_numbers_are_refused(self):
        a = minimal(); a["sources"][0]["note"] = "codice fiscale RSSMRA80A01H501U"
        self.assertIn("ID number", errors(a))

    def test_an_artifact_file_must_exist(self):
        a = minimal()
        a["artifacts"] = [{"id": "A1", "source": "S1", "file": "media/none.jpg", "title": "t"}]
        with tempfile.TemporaryDirectory() as d:
            self.assertIn("missing file media/none.jpg", errors(a, root=Path(d)))

    def test_a_portrait_file_must_exist(self):
        a = minimal(); a["people"][1]["photo"] = "media/nobody.jpg"
        with tempfile.TemporaryDirectory() as d:
            self.assertIn("missing file media/nobody.jpg", errors(a, root=Path(d)))

    def test_one_child_cannot_have_two_fathers(self):
        a = minimal()
        a["people"].append({"id": "dad2", "given": "C", "surname": "T", "sex": "M", "living": False})
        a["links"].append(dict(a["links"][0], parent="dad2"))
        self.assertIn("two fathers", errors(a))

    def test_nobody_can_be_their_own_ancestor(self):
        a = minimal()
        a["links"].append({"child": "dad", "parent": "me", "role": "mother", "grade": "Probable",
                           "reason": "r", "sources": ["S1"]})
        self.assertIn("cycle", errors(a))

    def test_a_living_person_is_recognised_by_any_of_their_names(self):
        a = minimal()
        a["people"][0].update(given="Ada Maria", aka=["Adina"], nickname="Didi")
        for name in ("Ada Maria", "Ada", "Adina", "Didi"):
            a["summary"]["sections"][0]["blocks"][0]["text"] = f"{name}, di Secretville."
            self.assertIn("private birthplace of me", errors(a, private={"people": {"me": {"birthPlace": "Secretville"}}}), name)

    def test_one_record_cannot_tie_a_living_person_to_their_birthplace(self):
        a = minimal()
        a["places"][0]["extra"] = {"record": "Ada's birth act", "holder": "Comune of Secretville"}
        self.assertIn("private birthplace of me", errors(a, private={"people": {"me": {"birthPlace": "Secretville"}}}))

    def test_a_town_named_for_another_reason_is_not_a_birthplace(self):
        secret = {"people": {"me": {"birthPlace": "Secretville"}}}

        def told(text):
            a = minimal()
            a["summary"]["sections"][0]["blocks"][0]["text"] = text
            return errors(a, private=secret)

        self.assertNotIn("birthplace", told("Così ricorda Ada. Il cantiere di Secretville era lì accanto."))
        self.assertIn("private birthplace of me", told("Ada, di Secretville, lo ricorda."))
        self.assertIn("private birthplace of me", told("Ada è la nipote. Nacque a Secretville."))
        self.assertIn("private birthplace of me", told("Ada è la nipote. È nata in casa, a Secretville."))


class Dates(unittest.TestCase):
    """Dates that cannot be true mean two people taken for one, or a date read wrongly."""

    def family(self, parent=None, child=None, role="mother"):
        """A dead child with one dead parent, each with the birth and death given."""
        a = minimal()
        a["events"] = []
        a["people"][1:] = [
            {"id": "old", "given": "Old", "surname": "T", "sex": "F", "living": False, **(parent or {})},
            {"id": "kid", "given": "Kid", "surname": "T", "sex": "M", "living": False, **(child or {})}]
        a["links"] = [dict(a["links"][0], child="kid", parent="old", role=role)]
        return a

    def test_nobody_dies_before_being_born(self):
        a = self.family({"birth": {"date": "1880-05-02"}, "death": {"date": "1880-05-01"}})
        self.assertIn("old: died (1880-05-01) before being born (1880-05-02)", errors(a))

    def test_dates_of_different_precision_are_compared_only_as_far_as_both_go(self):
        a = self.family({"birth": {"date": "1893-08-11"}, "death": {"date": "1893"}})
        self.assertEqual(build.validate(a), [])

    def test_a_parent_must_be_at_least_twelve(self):
        a = self.family({"birth": {"date": "1880"}}, {"birth": {"date": "1891"}})
        self.assertIn("link kid->old: the mother was 11 when the child was born", errors(a))
        a = self.family({"birth": {"date": "1880"}}, {"birth": {"date": "1892"}})
        self.assertEqual(build.validate(a), [])

    def test_no_child_is_born_after_the_mothers_death(self):
        a = self.family({"death": {"date": "1880-03-01"}}, {"birth": {"date": "1880-04-01"}})
        self.assertIn("link kid->old: the child was born (1880-04-01) after the mother died (1880-03-01)", errors(a))

    def test_a_child_can_be_born_within_a_year_of_the_fathers_death(self):
        a = self.family({"death": {"date": "1880-03-01"}}, {"birth": {"date": "1880-11-20"}}, role="father")
        self.assertEqual(build.validate(a), [])
        a["people"][2]["birth"]["date"] = "1882"
        self.assertIn("after the father died", errors(a))

    def test_a_date_known_only_from_an_event_counts_too(self):
        a = self.family({"birth": {"date": "1890"}})
        a["events"] = [{"id": "E1", "type": "born", "date": "1885", "people": ["kid"], "title": "t",
                        "grade": "Probable", "sources": ["S1"]}]
        self.assertIn("link kid->old", errors(a))

    def test_an_approximate_birth_is_given_five_years_of_leeway(self):
        a = self.family({"birth": {"date": "1880", "about": True}}, {"birth": {"date": "1889"}})
        self.assertEqual(build.validate(a), [])
        a["people"][2]["birth"]["date"] = "1886"
        self.assertIn("link kid->old", errors(a))

    def lead(self, years, role="father", child="kid", id="L1", candidate="c-old"):
        return {"id": id, "claim": "x", "caution": "x", "toSettle": "x", "grade": "Possible", "sources": ["S1"],
                "candidate": {"id": candidate, "child": child, "role": role, "name": "Older", "years": years}}

    def test_a_suggested_parent_is_checked_by_the_years_written_beside_the_name(self):
        for years in ("1884–1951", "nato nel 1884", "circa 1888–1951", "morto nel 1869", "1841–1869", "born in 1884", "about 1888–1951", "died 1869"):
            a = self.family(child={"birth": {"date": "1890"}})
            a["links"] = []
            a["leads"] = [self.lead(years)]
            self.assertIn("lead L1: ", errors(a), years)
        for years in ("1851–1903", "circa 1874–1901", "visse fino a 70 anni", "morto prima del marzo 1871", "lived to 70",
                      "figli nel 1865 e nel 1869", "sposato nel 1888"):
            a["leads"] = [self.lead(years)]
            self.assertEqual(build.validate(a), [], years)

    def test_two_suggested_ancestors_are_checked_against_each_other(self):
        a = self.family(child={"birth": {"date": "1890"}})
        a["links"] = []
        a["leads"] = [self.lead("1851–1903"), self.lead("1847–1901", child="c-old", id="L2", candidate="c-older")]
        self.assertIn("lead L2: the father was 4 when the child was born", errors(a))

    def test_a_disproven_lead_may_have_impossible_dates(self):
        a = self.family(child={"birth": {"date": "1890"}})
        a["links"] = []
        a["leads"] = [dict(self.lead("1884–1951"), grade="Disproven")]
        self.assertEqual(build.validate(a), [])


class Build(unittest.TestCase):
    def write(self, root, archive, private):
        (root / "data" / "private").mkdir(parents=True)
        for name, value in archive.items():
            (root / "data" / f"{name}.json").write_text(json.dumps(value))
        (root / "data" / "private" / "living.json").write_text(json.dumps(private))
        (root / "site" / "js").mkdir(parents=True)
        (root / "site" / "index.html").write_text(
            '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head>'
            '<body><script src="data.js"></script><script src="js/app.js"></script></body></html>')
        (root / "site" / "styles.css").write_text("body{color:#000}")
        (root / "site" / "js" / "app.js").write_text("console.log('</scr' + 'ipt>');")

    def test_private_details_never_reach_the_built_files(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.write(root, minimal(), {"people": {"me": {"birthPlace": "Secretville"}}})
            build.build(root)
            for out in ("site/data.js", "dist/family-archive.html"):
                self.assertNotIn("Secretville", (root / out).read_text(), out)

    def test_the_research_log_stays_out_of_the_site_but_open_slots_go_in(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            a = minimal()
            a["research"] = {"rounds": [{"n": 1, "checked": [{"query": "LOGONLY"}], "records": [{"record": "LOGONLY"}],
                                         "openSlots": [{"number": 8, "record": "SLOTTEXT"}]}]}
            self.write(root, a, {})
            build.build(root)
            data = (root / "site" / "data.js").read_text()
            self.assertIn("SLOTTEXT", data)
            self.assertNotIn("LOGONLY", data)

    def test_the_single_file_copy_needs_nothing_else(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.write(root, minimal(), {})
            build.build(root)
            html = (root / "dist" / "family-archive.html").read_text()
            self.assertNotIn('src="', html)
            self.assertNotIn('href="styles.css"', html)
            self.assertIn("body{color:#000}", html)
            self.assertIn("window.ARCHIVE", html)

    def test_portraits_travel_with_the_built_site(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            a = minimal(); a["people"][1]["photo"] = "media/face.jpg"
            self.write(root, a, {})
            (root / "media").mkdir()
            (root / "media" / "face.jpg").write_bytes(b"not really a jpeg")
            build.build(root)
            self.assertTrue((root / "site" / "media" / "face.jpg").is_file())
            self.assertIn("data:image/jpeg;base64,", (root / "dist" / "family-archive.html").read_text())

    def test_pictures_and_fonts_come_after_the_program(self):
        # A viewer that shows only the start of a big file must still get the whole program.
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            a = minimal(); a["people"][1]["photo"] = "media/face.jpg"
            self.write(root, a, {})
            (root / "media").mkdir()
            (root / "media" / "face.jpg").write_bytes(b"not really a jpeg")
            (root / "site" / "f.woff2").write_bytes(b"font")
            (root / "site" / "styles.css").write_text("@font-face { font-family: X; src: url('f.woff2'); }\nbody{color:#000}")
            build.build(root)
            html = (root / "dist" / "family-archive.html").read_text()
            program = html.index("console.log(")
            self.assertGreater(html.index("data:image/jpeg"), program)
            self.assertGreater(html.index("data:font/woff2"), program)
            self.assertLess(html.index("body{color:#000}"), program)

    @unittest.skipUnless(importlib.util.find_spec("PIL"), "needs Pillow")
    def test_the_single_file_carries_a_lighter_copy_of_a_heavy_picture(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            a = minimal(); a["people"][1]["photo"] = "media/face.png"
            self.write(root, a, {})
            (root / "media").mkdir()
            Image.effect_noise((2400, 1800), 40).convert("RGB").save(root / "media" / "face.png")
            heavy = (root / "media" / "face.png").stat().st_size
            build.build(root)
            self.assertLess(len((root / "dist" / "family-archive.html").read_text()), heavy / 2)
            self.assertEqual((root / "site" / "media" / "face.png").stat().st_size, heavy)

    def test_without_an_archive_the_example_is_built_and_with_one_the_example_is_left_alone(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.write(root, minimal(), {})
            (root / "example").mkdir()
            (root / "data").rename(root / "example" / "data")
            (root / "example" / "data" / "map.js").write_text("window.GEO = {own: 1};")
            build.build(root)
            self.assertIn("Test archive", (root / "site" / "data.js").read_text())
            self.assertIn("own: 1", (root / "site" / "own-map.js").read_text())
            mine = minimal(); mine["config"]["title"] = "Mine"
            (root / "data").mkdir()
            for name, value in mine.items():
                (root / "data" / f"{name}.json").write_text(json.dumps(value))
            build.build(root)
            self.assertIn("Mine", (root / "site" / "data.js").read_text())
            self.assertEqual("", (root / "site" / "own-map.js").read_text())

    def test_a_data_file_that_is_missing_or_broken_is_named(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.write(root, minimal(), {})
            (root / "data" / "people.json").write_text("[{]")
            with self.assertRaisesRegex(build.RuleBroken, "people.json is not valid JSON: line 1"):
                build.build(root)
            (root / "data" / "people.json").unlink()
            with self.assertRaisesRegex(build.RuleBroken, "people.json is missing"):
                build.build(root)

    def test_a_broken_rule_stops_the_build(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            bad = copy.deepcopy(minimal()); bad["events"][0]["sources"] = []
            self.write(root, bad, {})
            with self.assertRaises(build.RuleBroken):
                build.build(root)
            self.assertFalse((root / "site" / "data.js").exists())


if __name__ == "__main__":
    unittest.main()

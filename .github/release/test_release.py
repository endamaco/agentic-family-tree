import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import release


def pr(number, title="A change", labels=(), body=""):
    return {"number": number, "title": title, "body": body, "merged_at": "2026-12-30T10:00:00Z",
            "base": {"ref": "main"}, "labels": [{"name": name} for name in labels]}


class NextVersion(unittest.TestCase):
    def test_without_a_label_only_the_last_number_grows(self):
        self.assertEqual(release.next_version("1.2.9", [pr(1)]), "1.2.10")

    def test_minor_resets_the_last_number(self):
        self.assertEqual(release.next_version("1.2.3", [pr(1, labels=["minor"])]), "1.3.0")

    def test_the_biggest_change_wins(self):
        self.assertEqual(release.next_version("1.2.3", [pr(1, labels=["major"]), pr(2, labels=["minor"])]), "2.0.0")


class Notes(unittest.TestCase):
    def test_a_pull_request_is_its_title_and_number(self):
        self.assertIn("- A new view (#7)", release.notes([pr(7, "A new view")], [], None, "1.0.0"))

    def test_the_release_note_section_is_used_when_there_is_one(self):
        body = "Why\r\n\r\n## Release note\r\n<!-- plain words -->\r\nThe tree opens faster.\r\n\r\n## Tests\r\nall"
        text = release.notes([pr(7, "Cache", body=body)], [], None, "1.0.0")
        self.assertIn("The tree opens faster. (#7)", text)
        for absent in ("Cache", "plain words", "Tests", "Why"):
            self.assertNotIn(absent, text)

    def test_an_empty_section_falls_back_to_the_title(self):
        body = "## Release note\n<!-- plain words -->\n\n## Tests\nall"
        self.assertIn("- Cache (#7)", release.notes([pr(7, "Cache", body=body)], [], None, "1.0.0"))

    def test_a_commit_without_a_pull_request_is_listed_too(self):
        self.assertIn("- Fix a typo", release.notes([], ["Fix a typo"], None, "1.0.1"))

    def test_it_links_to_everything_that_changed(self):
        self.assertIn("/compare/v1.0.0...v1.0.1", release.notes([pr(1)], [], "v1.0.0", "1.0.1"))


class Release(unittest.TestCase):
    """The whole step, on a real repository with a real remote; only GitHub's API is a stand-in."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.remote, self.here = Path(folder.name, "remote.git"), Path(folder.name, "here")
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", self.remote], check=True)
        subprocess.run(["git", "clone", "-q", self.remote, self.here], check=True, capture_output=True)
        self.git("checkout", "-q", "-B", "main")
        (self.here / "agentic_family_tree").mkdir()
        self.file = self.here / release.VERSION_FILE
        self.file.write_text('"""Doc."""\n__version__ = "1.0.0"\n')
        self.commit("Start")
        self.pulls, self.made = {}, []

    def git(self, *args):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-C", self.here, *args],
                              check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", message)
        self.git("push", "-q", "origin", "HEAD:main")
        return self.git("rev-parse", "HEAD")

    def api(self, path, send=None):
        if send:
            self.made.append(send)
            self.git("tag", send["tag_name"], send["target_commitish"])
            return {"html_url": "x"}
        return self.pulls.get(path.split("/")[1], [])

    def run_release(self):
        return release.run(self.here, self.api)

    def test_the_first_release_is_the_version_already_written(self):
        head = self.git("rev-parse", "HEAD")
        self.assertEqual(self.run_release(), "1.0.0")
        self.assertEqual(self.made[0]["target_commitish"], head)

    def test_a_merge_raises_the_version_on_main_and_tags_that_commit(self):
        self.run_release()
        self.pulls[self.commit("Agent")] = [pr(1, "An agent", ["minor"])]
        self.assertEqual(self.run_release(), "1.1.0")
        self.assertIn('__version__ = "1.1.0"', self.file.read_text())
        self.assertEqual(self.made[1]["target_commitish"], self.git("ls-remote", "origin", "main").split()[0])
        self.assertIn("An agent (#1)", self.made[1]["body"])

    def test_two_merges_waiting_become_one_release_and_each_is_listed_once(self):
        self.run_release()
        one = pr(1, "One", ["minor"])
        self.pulls[self.commit("a")] = [one]
        self.pulls[self.commit("b")] = [one]
        self.commit("Direct change")
        self.assertEqual(self.run_release(), "1.1.0")
        self.assertEqual(self.made[1]["body"].count("One (#1)"), 1)
        self.assertIn("- Direct change", self.made[1]["body"])

    def test_the_next_release_does_not_list_the_version_commit(self):
        self.run_release()
        for title in ("a", "b"):
            self.commit(title)
            self.run_release()
        self.assertNotIn("Version", self.made[2]["body"])

    def test_nothing_new_means_no_release(self):
        self.run_release()
        self.assertIsNone(self.run_release())

    def test_when_main_has_moved_on_the_later_run_does_it(self):
        self.run_release()
        old = self.commit("a")
        self.commit("b")
        self.git("checkout", "-q", old)
        self.assertIsNone(self.run_release())
        self.assertEqual(len(self.made), 1)

    def test_a_release_that_failed_halfway_is_finished_by_the_next_run(self):
        self.run_release()
        self.commit("a")
        with self.assertRaises(OSError):
            release.run(self.here, self.broken)
        self.assertEqual(self.run_release(), "1.0.1")
        self.assertIn("- a", self.made[1]["body"])

    def broken(self, path, send=None):
        if send:
            raise OSError("GitHub is down")
        return []


if __name__ == "__main__":
    unittest.main()

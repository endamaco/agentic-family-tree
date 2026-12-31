"""Starting an archive, updating a copy, and refusing to publish a family."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import guard  # noqa: E402
import new  # noqa: E402
import update  # noqa: E402


def run(folder, *args):
    subprocess.run(["git", "-C", str(folder), "-c", "user.name=T", "-c", "user.email=t@example.invalid", *args],
                   check=True, capture_output=True)


def commit(folder, files, message="x"):
    for name, text in files.items():
        path = folder / name
        if text is None:
            path.unlink()
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text if isinstance(text, bytes) else text.encode())
    run(folder, "add", "-A")
    run(folder, "commit", "-qm", message)


class Folder(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.tmp = Path(t.name)


class Starting(Folder):
    def test_a_new_archive_is_valid_in_each_language(self):
        for language in new.WORDS:
            root = self.tmp / language
            root.mkdir()
            a = new.create(root, new.empty_archive("Zoë", "D’Àlba", "Us", language, "2026-01-01"))
            self.assertEqual([], a.problems())
            self.assertEqual("zoe-dalba", a.config["rootPerson"])

    def test_the_diary_starts_with_the_archive_and_never_replaces_a_page(self):
        (self.tmp / "TODO.md").write_text("mine")
        for language in new.WORDS:
            made = new.create_journal(self.tmp / language, language, "2026-01-31")
            self.assertEqual({"HANDOFF.md", "TODO.md", "requests/LOG.md", "proofs/README.md", "research/findings/README.md"},
                             {p.relative_to(self.tmp / language).as_posix() for p in made})
            self.assertIn("2026-01-31", (self.tmp / language / "HANDOFF.md").read_text(encoding="utf-8"))
        new.create_journal(self.tmp, "en", "2026-01-31")
        self.assertEqual("mine", (self.tmp / "TODO.md").read_text())

    def test_it_never_writes_over_an_archive(self):
        (self.tmp / "data").mkdir()
        (self.tmp / "data" / "people.json").write_text("mine")
        with self.assertRaises(FileExistsError):
            new.create(self.tmp, new.empty_archive("A", "B", "C", "en", "2026-01-01"))
        self.assertEqual("mine", (self.tmp / "data" / "people.json").read_text())


LINES = "one\ntwo\nthree\nfour\nfive\nsix\nseven\n"


class Updating(Folder):
    def setUp(self):
        super().setUp()
        self.public, self.mine = self.tmp / "public", self.tmp / "mine"
        self.public.mkdir()
        run(self.public, "init", "-q", "-b", "main")
        commit(self.public, {"engine.txt": "engine.txt\ntools/\ndata/\n", "tools/a.txt": LINES, "tools/old.txt": "x\n", "README.md": "public\n"})
        run(self.tmp, "clone", "-q", str(self.public), str(self.mine))
        commit(self.mine, {"data/people.json": "family\n", "README.md": "my family\n"})

    def update(self, **kw):
        return update.update(self.mine, str(self.public), apply=True, **kw)[1]

    def read(self, name):
        return (self.mine / name).read_text()

    def test_new_changed_and_removed_files_arrive_and_the_rest_stays(self):
        commit(self.public, {"tools/a.txt": LINES + "eight\n", "tools/b.txt": "b\n", "tools/old.txt": None,
                             "README.md": "public 2\n", "data/people.json": "intruder\n"})
        self.update()
        self.assertTrue(self.read("tools/a.txt").endswith("eight\n"))
        self.assertEqual("b\n", self.read("tools/b.txt"))
        self.assertFalse((self.mine / "tools/old.txt").exists())
        self.assertEqual("my family\n", self.read("README.md"))
        self.assertEqual("family\n", self.read("data/people.json"))

    def test_changes_on_both_sides_are_joined_again_and_again(self):
        commit(self.mine, {"tools/a.txt": LINES.replace("one", "ONE")})
        commit(self.public, {"tools/a.txt": LINES.replace("seven", "SEVEN")})
        self.update()
        self.assertEqual(LINES.replace("one", "ONE").replace("seven", "SEVEN"), self.read("tools/a.txt"))
        commit(self.mine, {})
        commit(self.public, {"tools/a.txt": LINES.replace("seven", "SEVEN").replace("four", "FOUR")})
        self.update()
        self.assertIn("ONE", self.read("tools/a.txt"))
        self.assertIn("FOUR", self.read("tools/a.txt"))

    def test_a_clash_writes_nothing_at_all(self):
        commit(self.mine, {"tools/a.txt": LINES.replace("one", "mine")})
        commit(self.public, {"tools/a.txt": LINES.replace("one", "theirs"), "tools/b.txt": "b\n"})
        with self.assertRaisesRegex(update.Stop, r"tools/a\.txt"):
            self.update()
        self.assertIn("mine", self.read("tools/a.txt"))
        self.assertFalse((self.mine / "tools/b.txt").exists())
        self.assertFalse((self.mine / update.MARK).exists())
        self.update(take=["tools/a.txt"])
        self.assertIn("theirs", self.read("tools/a.txt"))

    def test_a_kept_file_is_never_touched(self):
        commit(self.mine, {"tools/a.txt": "mine\n", "engine-keep.txt": "tools/a.txt\n"})
        commit(self.public, {"tools/a.txt": "theirs\n"})
        self.update()
        self.assertEqual("mine\n", self.read("tools/a.txt"))

    def test_a_file_no_longer_kept_can_be_taken_even_if_nothing_new_came(self):
        commit(self.mine, {"tools/a.txt": "mine\n", "engine-keep.txt": "tools/a.txt\n"})
        commit(self.public, {"tools/a.txt": "theirs\n"})
        self.update()
        commit(self.mine, {"engine-keep.txt": ""})
        self.assertEqual({}, self.update())
        self.update(take=["tools/"])
        self.assertEqual("theirs\n", self.read("tools/a.txt"))

    def test_a_copy_without_shared_history_does_not_lose_its_changes(self):
        other = self.tmp / "zip"
        other.mkdir()
        run(other, "init", "-q", "-b", "main")
        commit(other, {"engine.txt": "engine.txt\ntools/\ndata/\n", "tools/a.txt": "changed here\n", "tools/old.txt": "x\n"})
        with self.assertRaisesRegex(update.Stop, r"tools/a\.txt"):
            update.update(other, str(self.public), apply=True)
        self.assertEqual("changed here\n", (other / "tools/a.txt").read_text())

    def test_it_wants_everything_committed_first(self):
        (self.mine / "tools/a.txt").write_text("not saved")
        with self.assertRaisesRegex(update.Stop, "not yet committed"):
            self.update()

    def test_without_apply_it_only_tells(self):
        commit(self.public, {"tools/b.txt": "b\n"})
        self.assertIn("tools/b.txt", update.update(self.mine, str(self.public))[1])
        self.assertFalse((self.mine / "tools/b.txt").exists())


class Guarding(Folder):
    def check(self, public, files):
        run(self.tmp, "init", "-q")
        commit(self.tmp, files)
        with mock.patch.object(guard, "ROOT", self.tmp), mock.patch.object(guard, "is_public", return_value=public), \
                mock.patch("sys.stderr"):
            return guard.main("https://github.com/a/b.git")

    def test_family_files_stop_a_push_to_a_public_or_unknown_place(self):
        self.assertEqual(1, self.check(True, {"data/people.json": "[]"}))
        self.assertEqual(1, self.check(None, {"a": "1"}))
        self.assertEqual(0, self.check(False, {"a": "2"}))

    def test_a_deleted_family_is_still_in_the_history(self):
        self.check(True, {"data/people.json": "[]"})
        self.assertEqual(1, self.check(True, {"data/people.json": None}))

    def test_the_program_alone_can_go_anywhere(self):
        self.assertEqual(0, self.check(True, {"example/data/people.json": "[]", "tools/a": "x"}))

    def test_addresses(self):
        for url in ("https://github.com/a/b.git", "git@github.com:a/b.git", "https://x@github.com/a/b", "ssh://git@github.com/a/b.git"):
            self.assertEqual("a/b", guard.github(url))
        self.assertFalse(guard.is_public("/mnt/disk/archive.git"))


if __name__ == "__main__":
    unittest.main()

"""The updater of the online site, with a pretend docker: what it does when all goes well and when it does not."""
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCKER = """#!/bin/sh
echo "$*" >> "$LOG"
case "$*" in
  "image inspect"*) echo sha256:before ;;
  *"--no-build"*) exit 0 ;;
  "compose build"*) exit ${BUILD:-0} ;;
  "compose up"*) exit ${START:-0} ;;
esac
"""


@unittest.skipIf(os.name == "nt", "a script for Linux")
class Update(unittest.TestCase):
    def setUp(self):
        self.box = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.box)
        (self.box / "bin").mkdir()
        fake = self.box / "bin/docker"
        fake.write_text(DOCKER)
        fake.chmod(0o755)
        self.origin, self.copy, self.log = self.box / "origin", self.box / "copy", self.box / "log"
        (self.origin / "deploy").mkdir(parents=True)
        shutil.copy(ROOT / "deploy/update.sh", self.origin / "deploy")
        (self.origin / ".gitignore").write_text("deploy/state/\n")
        self.git("init", "-q", "-b", "main")
        self.commit()
        subprocess.run(["git", "clone", "-q", self.origin, self.copy], check=True)

    def git(self, *args):
        subprocess.run(["git", "-C", self.origin, "-c", "user.name=T", "-c", "user.email=t@example.com", *args], check=True)

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-q", "--allow-empty", "-m", "x")

    def update(self, **env):
        self.log.write_text("")
        done = subprocess.run(["sh", self.copy / "deploy/update.sh"], capture_output=True, text=True,
                              env={**os.environ, "PATH": f"{self.box / 'bin'}:{os.environ['PATH']}", "LOG": str(self.log), **env})
        state = self.copy / "deploy/state/update.json"
        return done.returncode, self.log.read_text(), json.loads(state.read_text())["archive"] if state.is_file() else None

    def test_a_new_version_is_built_and_started_once(self):
        code, calls, state = self.update()
        self.assertEqual((0, True), (code, state["ok"]))
        self.assertIn("compose build archive", calls)
        self.assertEqual((0, ""), self.update()[:2])
        self.commit()
        self.assertIn("compose up", self.update()[1])

    def test_a_version_that_fails_gives_way_to_the_one_before_and_is_not_tried_again(self):
        for fault in ({"BUILD": "1"}, {"START": "1"}):
            code, calls, state = self.update(**fault)
            self.assertEqual((1, False), (code, state["ok"]))
            self.assertIn("image tag sha256:before family-archive", calls)
            self.assertIn("--no-build", calls)
            self.assertEqual((0, ""), self.update()[:2])
            self.commit()


class Image(unittest.TestCase):
    def test_what_is_private_never_goes_in(self):
        rules = (ROOT / "deploy/Dockerfile.dockerignore").read_text(encoding="utf-8").split("\n")
        self.assertIn("*", rules)
        self.assertGreater(rules.index("data/private/"), rules.index("!data/"))
        for folder in ("research", "requests", "proofs", "share"):
            self.assertNotIn(f"!{folder}/", rules)


if __name__ == "__main__":
    unittest.main()

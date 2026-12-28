"""The instructions for agents: every agent must find the same ones, and what they mention must exist."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AGENTS, CLAUDE = ROOT / ".agents" / "skills", ROOT / ".claude" / "skills"


class Instructions(unittest.TestCase):
    def test_claude_reads_the_same_rules(self):
        self.assertTrue((ROOT / "CLAUDE.md").read_text(encoding="utf-8").startswith("@AGENTS.md"))

    def test_the_rules_fit_every_agent(self):
        self.assertLess((ROOT / "AGENTS.md").stat().st_size, 24_000, "Antigravity cuts longer files")

    def test_both_skill_folders_are_the_same(self):
        """Claude Code looks in one folder, Codex and Antigravity in the other. Links would break on Windows, so they are copies:
        after a change, copy .agents/skills over .claude/skills."""
        ours = {p.relative_to(AGENTS): p.read_bytes() for p in AGENTS.rglob("*") if p.is_file()}
        theirs = {p.relative_to(CLAUDE): p.read_bytes() for p in CLAUDE.rglob("*") if p.is_file()}
        self.assertEqual({}, {k: 1 for k in ours if theirs.get(k) != ours[k]})
        self.assertLessEqual(set(ours), set(theirs))

    def test_each_skill_has_a_name_a_description_and_a_row_in_the_table(self):
        rules = (ROOT / "AGENTS.md").read_text(encoding="utf-8")
        for skill in AGENTS.iterdir():
            text = (skill / "SKILL.md").read_text(encoding="utf-8")
            head = re.match(r"---\nname: (.+)\ndescription: (.+)\n---\n", text)
            self.assertIsNotNone(head, skill.name)
            self.assertEqual(skill.name, head[1])
            self.assertLess(len(head[2]), 1024)
            self.assertIn(f"`{skill.name}`", rules)

    def test_the_files_they_mention_exist(self):
        for page in [ROOT / "AGENTS.md", *AGENTS.rglob("*.md"), *(ROOT / "docs").glob("*.md"), *ROOT.glob("README*.md")]:
            for name in re.findall(r"(?:docs|tools|tests)/[\w-]+\.(?:md|py|js)", page.read_text(encoding="utf-8")):
                self.assertTrue((ROOT / name).is_file(), f"{page.name}: {name}")

    def test_the_example_diary_agrees_with_its_data(self):
        import json
        known = {x["id"] for part in ("sources", "leads") for x in json.loads((ROOT / "example/data" / f"{part}.json").read_text(encoding="utf-8"))}
        for page in (ROOT / "example").rglob("*.md"):
            text = page.read_text(encoding="utf-8")
            self.assertEqual(set(), set(re.findall(r"\b[SL]\d{3}\b", text)) - known, page.name)
            for link in re.findall(r"\]\(([^)#:]+\.md)\)", text):
                self.assertTrue((page.parent / link).is_file(), f"{page.name}: {link}")


if __name__ == "__main__":
    unittest.main()

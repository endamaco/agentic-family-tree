# Getting started

You need [Git](https://git-scm.com/), [Python](https://www.python.org/downloads/) 3.10 or later, and an AI agent that can work in a folder: Claude Code, Codex, Antigravity or another that reads `AGENTS.md`. Node is needed only to change the program.

## 1. Make a private copy

Your family's archive must live in a **private** repository. **Do not press “Fork”**: a fork of a public repository is public.

1. On GitHub, create a new, empty repository and choose **Private**.
2. Then, on your computer:

```
git clone https://github.com/endamaco/agentic-family-tree.git my-family
cd my-family
git remote rename origin public
git remote set-url --push public never-push-here
git remote add origin https://github.com/YOU/my-family.git
git push -u origin main
```

Do you want to keep everything on your computer? Do only the first two lines, then `git remote remove origin`, and make backups.

## 2. Look at the example

```
python3 tools/build.py
```

Open `dist/family-archive.html` with a double click. On Windows, write `python` or `py` instead of `python3`.

## 3. Start your own

Open the folder in your agent and write, in your own language:

> Read AGENTS.md and help me start my family archive.

It will ask who you are and what you know, then write it down. If you prefer to do it by hand:

```
python3 tools/new.py --given Nora --surname Selvani --title "The Selvani family" --language en
python3 tools/build.py
```

This also turns on a check: from then on, Git refuses to push your family to a repository that anyone can read. In a second copy of the archive, on another computer, turn it on with `git config core.hooksPath .githooks`.

## 4. Research

Some ways to begin:

- “Here is a photo of my grandfather's birth certificate. Read it and add what it proves.”
- “Who were my great-grandmother's parents? Work on that.”
- “Which is the weakest link between me and the oldest ancestor?”
- “My family comes from Italy, and I know only the surname. Where do I start?”
- “Write the letter to the town hall. I will send it.”

You sign in to websites and you send the letters. The agent prepares them. For Italy, see the [guide to Italian research](italian-research.md).

If you have rules of your own, put them in a file called `OWNER.md`. The agent follows them before the general ones.

Ask the agent to commit and push after every discovery. The history becomes the diary of your research: see [working in Git](working-in-git.md).

## 5. Get the improvements

When the public project gets better, your copy can take the changes. Your data is not touched.

```
python3 tools/update.py            # shows what would change
python3 tools/update.py --apply    # writes it
```

If you had changed the program too, the two changes are joined. When they clash, nothing is written and the files are listed. Read what arrives before you use it: it is a program, and it will run on your computer.

## 6. Share

`dist/family-archive.html` is the whole archive in one file, which you can send to a relative. It shows the names of living people. To publish it for everyone, first read the skill [`publish-safely`](../.agents/skills/publish-safely/SKILL.md).

If you want relatives to sign in and always find the latest version, there is an [online site for the family only](online-site.md).

## If something goes wrong

- **“The archive breaks its own rules”**: the message says which record and which rule. Nothing was built. Ask the agent to fix the record, not the rule.
- **A picture is missing:** its path in `artifacts.json` starts with `media/`.
- **`STOPPED` when you push:** the repository can be read by anyone. Make it private in its settings on GitHub.

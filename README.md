# Agentic Family Tree

A family archive that you build with an AI agent, where every fact names its source and every guess is drawn as a guess.

**[In italiano](README.it.md)** · [Getting started](docs/getting-started.md) · [Guide to Italian research](docs/italian-research.md) · [Library](docs/library.md)

![A fan-shaped family tree. Proven ancestors have a solid border, probable ones a dashed border, leads are hatched.](docs/images/tree.png)

*The family in the pictures is invented.*

AI agents are quick at family history, and just as quick at making it up. This project gives them rules they cannot skip: a program checks the archive and refuses to build it if a link has no source, if something is called proven and nobody saw the record, or if a living person's details slip in.

## What you get

- **A private website in one file.** Tree (fan, column, brothers and cousins), documents, timeline, map, story and open questions. It works offline, on a phone too, in English and Italian.
- **A site for the family, if you want one.** Relatives sign in with Google, you approve each of them, and a chat answers their questions. It runs on your own small server and sends no emails. [How to](docs/online-site.md).
- **Grades.** Proven, Probable, Possible, Unresolved, Disproven, each with its reason. For any ancestor you see the weakest link between them and you.
- **The diary, not only the result.** What was searched, what was not there, letters and answers, ideas that turned out wrong: it all stays, in plain files and in Git. [How it works](docs/working-in-git.md), with the [invented family's pages](example/HANDOFF.md) as a model.
- **Instructions and seven skills** that Claude Code, Codex and Antigravity all read: starting, researching, reading old handwriting, grading evidence, writing to archives, Italian sources, publishing safely.
- **A [guide to finding your family in Italy](docs/italian-research.md):** which sites and archives, which years, how to search, what the law says about copies, and a letter in Italian ready to send.
- **A Python library,** an MCP server and two LangChain agents: one answers questions about the archive, [one does research](docs/library.md#an-agent-that-does-research) and offers you what it finds. Living people are left out unless you say otherwise.

![A document with its transcription; doubtful readings are marked.](docs/images/document.png)

## Try it

```
git clone https://github.com/endamaco/agentic-family-tree.git
cd agentic-family-tree
python3 tools/build.py
```

Open `dist/family-archive.html`: you will find the invented Selvani family.

## Make your own

Your family needs a **private** copy. Do not fork: a fork of a public repository is public. [Getting started](docs/getting-started.md) takes you through it. Then open the folder in your agent and write:

> Read AGENTS.md and help me start my family archive.

When this project improves, `python3 tools/update.py` brings the changes into your copy and leaves your data alone.

## Privacy

- Living people appear by name only, and so does anyone whose death is not known.
- Git refuses to push your data to a repository that anyone can read, once `tools/new.py` has set up your copy.
- The single file makes no network requests. The online site shows nothing before the sign-in, and its chat leaves out living people who are not close family of whoever asks.
- What you give your AI agent goes to the company that runs it. Decide what you are happy to share.

## What it does not do

It does not search archives by itself: many of the best sites need your account or refuse programs, so the agent prepares the search and you open the page. It does not import GEDCOM files yet. And it cannot tell you that a record is about your ancestor: it can only make you say why you think so.

## Credits and license

The idea and the look started from [Tyler Beauchamp's family tree](https://x.com/TylerJBeauchamp/status/2135126507156906114). One view borrows ideas from [Found](https://github.com/0xBreadguy/found). Everything is in [CREDITS.md](CREDITS.md).

Open source under the [MIT license](LICENSE). [Contributions](CONTRIBUTING.md) are welcome, above all guides to other countries and regions.

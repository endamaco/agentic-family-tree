# The library

`agentic-family-tree` reads and extends an archive from Python. It has no dependencies.

```
pip install "git+https://github.com/endamaco/agentic-family-tree"
```

```python
from agentic_family_tree import Archive

archive = Archive.open("my-family")        # the folder that holds data/
archive.search("vito 1884")                # words in any order, accents ignored
archive.about("vito-selvani")              # parents, events, leads and their sources
archive.open_questions()                   # what is missing, and the record to look for
archive.weakest_link("c-nicola")           # the least certain step on the way up
archive.problems()                         # rules that are broken, in words
archive.merge({"places": [...]})           # saved only if no rule breaks
archive.without_living()                   # a copy that is safe to hand to an outside service
archive.build("tree.html")                 # the site as one file
```

The same from the command line: `agentic-family-tree --help`.

## In an agent framework

`agentic_family_tree.agent_tools.tools` returns plain functions with type hints and descriptions. **By default living people are left out and nothing can be written.**

```python
from agentic_family_tree import Archive
from agentic_family_tree.agent_tools import tools

functions = tools(Archive.open("my-family"))
```

- **LangChain:** `[langchain_core.tools.tool(f) for f in functions]`. A complete program that answers questions is in [`examples/langchain_agent.py`](../examples/langchain_agent.py).
- **Others:** most frameworks take a Python function as a tool, or wrap one. Only LangChain and MCP are tested here.

`tools(archive, include_living=True)` shows the living to the model, and so to the company that runs it. `allow_writing=True` adds `add_records`, which still refuses anything that breaks a rule.

## An agent that does research

[`examples/langchain_researcher.py`](../examples/langchain_researcher.py) helps while you build the tree. It takes an open question, checks what was already searched, searches the web, and offers you what it found.

```
pip install "git+https://github.com/endamaco/agentic-family-tree" langchain "langchain-anthropic>=1.9.3"
export ANTHROPIC_API_KEY=...
python examples/langchain_researcher.py my-family "Who were the parents of Vito Selvani?"
```

It needs Python 3.11 or later. Without a question it chooses one. The key is paid by use, searches included, and one round makes many calls to the model: `MOST_STEPS` sets the limit. To try it on the invented family, copy `example/` first, because it writes in the folder you give it.

- **You decide what goes in.** It shows each patch and waits for your yes. It can add records, not change or delete them.
- **It never writes Proven.** It reads the text of web pages, not the pictures of the originals. What it finds is a lead, or Probable at most, with the address of the page and the words it read. Open the page and compare them.
- **It keeps the diary by itself.** Each round goes in `data/research.json` and in a page of `research/findings/`, also when nothing was found. `HANDOFF.md`, `TODO.md` and the commit stay with you.
- **Living people stay out.** They are taken out of what the model reads, and a question with the full name of one is stopped before it is sent. A name that is not in the archive, or a first name alone, is not recognised.
- **It does not open sites that forbid programs or want an account,** such as FamilySearch, Matricula and Antenati. It gives you the link and what to type.

It does not read scans. For those, and for longer work, open the archive in Claude Code, Codex or Antigravity: the skills are there.

**With Gemini:** [`examples/langchain_researcher_gemini.py`](../examples/langchain_researcher_gemini.py) does the same round.

```
pip install "git+https://github.com/endamaco/agentic-family-tree" langchain "langchain-google-genai>=4.6"
export GOOGLE_API_KEY=...
python examples/langchain_researcher_gemini.py my-family "Who were the parents of Vito Selvani?"
```

The key needs billing, because Google Search is not in the free tier. The Gemini API cannot exclude websites from its search, so by default the program searches and reads through tools of its own, which leave out the sites that forbid programs. `--web=native` uses Gemini's own search and page reading instead: fewer calls, but the limit on sites is then only an instruction to the model: the program prints what Gemini searched and opened and points out those sites, without being able to stop it.

For another framework, `agentic_family_tree.research_tools` has the pieces: `research_tools(archive, approve)`, the `RULES` for the model, `NO_PROGRAMS` (the sites to block) and `living_names(archive, question)`. The web search comes from your model or framework.

## Over MCP

```
pip install "agentic-family-tree[mcp] @ git+https://github.com/endamaco/agentic-family-tree"
agentic-family-tree mcp /path/to/my-family
```

For Claude Code: `claude mcp add family -- agentic-family-tree mcp /path/to/my-family`. Add `--living` or `--write` only if you want them.

## What `without_living` does

It takes out the people who are alive or whose status is unknown, with their links, documents and events, and blacks out their names in the text that is left. A dead relative with the same first name is blacked out in running text too. It cannot read pictures, and it does not recognise a description that names nobody.

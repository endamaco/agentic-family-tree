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

- **LangChain:** `[langchain_core.tools.tool(f) for f in functions]`. A complete program is in [`examples/langchain_agent.py`](../examples/langchain_agent.py).
- **Others:** most frameworks take a Python function as a tool, or wrap one. Only LangChain and MCP are tested here.

`tools(archive, include_living=True)` shows the living to the model, and so to the company that runs it. `allow_writing=True` adds `add_records`, which still refuses anything that breaks a rule.

## Over MCP

```
pip install "agentic-family-tree[mcp] @ git+https://github.com/endamaco/agentic-family-tree"
agentic-family-tree mcp /path/to/my-family
```

For Claude Code: `claude mcp add family -- agentic-family-tree mcp /path/to/my-family`. Add `--living` or `--write` only if you want them.

## What `without_living` does

It takes out the people who are alive or whose status is unknown, with their links, documents and events, and blacks out their names in the text that is left. A dead relative with the same first name is blacked out in running text too. It cannot read pictures, and it does not recognise a description that names nobody.

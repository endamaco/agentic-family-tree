"""The archive as plain functions, which any agent framework can call.

    from agentic_family_tree import Archive
    from agentic_family_tree.agent_tools import tools
    functions = tools(Archive.open("my-archive"))

Each has type hints and a docstring, which is what LangChain, the OpenAI Agents SDK, LlamaIndex, Pydantic AI
and the MCP SDK read to describe a tool to a model. Living people are left out unless you ask for them, and
the function that writes is there only when you ask for it.
"""


def tools(archive, include_living=False, allow_writing=False):
    state = {}

    def view():
        # Worked out again only after a write.
        if state.get("of") is not archive.parts:
            state.update(of=archive.parts, seen=archive if include_living else archive.without_living())
        return state["seen"]

    def search_archive(text: str) -> list[dict]:
        """Find people, places, events, documents, leads and sources that contain every word of the text."""
        return view().search(text)

    def read_person(person_id: str) -> dict:
        """Everything known about one person: parents, children, events, documents, leads, and the sources behind them.
        Get the id from search_archive first."""
        return view().about(person_id) or {"error": f"nobody has the id {person_id}, or that person may be living"}

    def open_questions() -> list[dict]:
        """What is still unknown, and which record would answer it."""
        if include_living:
            return archive.open_questions()
        shown = {p["id"] for p in view().people}
        leads = {x["id"]: x for x in view().leads}
        out = []
        for q in archive.open_questions():
            if q["kind"] == "missing parent":
                if q["child"] in shown:
                    out.append(q | {"lookFor": view().hide(q["lookFor"])})
            elif q["id"] in leads:
                x = leads[q["id"]]
                out.append(q | {"question": x["claim"], "caution": x["caution"], "lookFor": x["toSettle"]})
        return out

    def weakest_link(ancestor_id: str) -> dict:
        """The least certain step between the archive's root person and an ancestor. Work on this one first."""
        step = archive.weakest_link(ancestor_id)
        if not step:
            return {"error": f"no line joins the root person to {ancestor_id}"}
        return step if include_living else view().hide(step)

    def add_records(patch: dict) -> dict:
        """Add or replace records: {"sources": [...], "leads": [...]}. Same id replaces.
        Refused, with the reasons, if it breaks a rule of the archive."""
        from .build import RuleBroken
        try:
            archive.merge(patch)
        except (RuleBroken, ValueError) as problem:
            return {"written": False, "problems": str(problem).splitlines()}
        return {"written": True}

    return [search_archive, read_person, open_questions, weakest_link] + ([add_records] if allow_writing else [])

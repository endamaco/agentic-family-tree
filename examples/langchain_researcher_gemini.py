"""langchain_researcher.py with Gemini: search the web, offer leads, keep the diary.

    pip install "git+https://github.com/endamaco/agentic-family-tree" langchain "langchain-google-genai>=4.6"
    export GOOGLE_API_KEY=...
    python examples/langchain_researcher_gemini.py my-family "Who were the parents of Vito Selvani?"
    python examples/langchain_researcher_gemini.py my-family                      # it chooses the question
    python examples/langchain_researcher_gemini.py my-family @question.md         # the question is read from a file

--web=filtered (the default): searching and reading are tools of this program, so sites that forbid programs are not
    opened and are not offered as sources.
--web=native: Gemini's own Google Search and URL context. Fewer calls, but the Gemini API cannot exclude domains, so
    that limit is only an instruction to the model. It prints the searches, pages and sources after Gemini has used
    them, and points out those on such sites.
--steps=N: the most calls to the model in one round (20). It limits what a round can cost.

It needs Python 3.11 or later and an API key with billing: Google Search is not in the free tier. It asks you before
it adds anything to the archive, and it never writes Proven. Living people are not sent to the model.
GEMINI_MODEL chooses the model, and GEMINI_WEB_MODEL a cheaper one for the searches and pages of --web=filtered.
"""
import json
import os
import ssl
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

import certifi
from google import genai
from google.genai import types
from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware, wrap_model_call
from langchain_core.tools import tool
from langchain_google_genai import ChatGoogleGenerativeAI

from agentic_family_tree import Archive
from agentic_family_tree.research_tools import NO_PROGRAMS, RULES, living_names, research_tools

MODEL = os.environ.get("GEMINI_MODEL", "gemini-4-carbon")
WEB_MODEL = os.environ.get("GEMINI_WEB_MODEL", MODEL)
MOST_STEPS = 20
MOST_WEB = 16  # searches and pages in one round, with --web=filtered
CHOOSE = "Choose the open question that is most worth working on now, say why, and work on it."
REDIRECT = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/"
# Python from python.org on macOS may not find the certificates of the system.
CERTIFICATES = urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=certifi.where()))


def blocked(url):
    host = (urlsplit(url).hostname or "").lower()
    return any(host == d or host.endswith("." + d) for d in NO_PROGRAMS)


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def real_url(url):
    """Google Search answers with redirect addresses. Read where one leads, without opening the page it leads to."""
    if not url.startswith(REDIRECT):
        return url
    try:
        urllib.request.build_opener(_Stay, CERTIFICATES).open(urllib.request.Request(url, method="HEAD"), timeout=20)
    except urllib.error.HTTPError as answer:
        return answer.headers.get("Location") or ""
    except OSError:
        return ""
    return ""


class Spent:
    tokens_in = tokens_out = 0

    def add(self, tokens_in, tokens_out):
        self.tokens_in += tokens_in or 0
        self.tokens_out += tokens_out or 0

    def report(self):
        return f"\nTokens: {self.tokens_in:,} in, {self.tokens_out:,} out. Searches are billed apart."


def filtered_web(archive, spent):
    client = genai.Client()
    used = 0

    def ask(prompt, web_tool):
        nonlocal used
        if used >= MOST_WEB:
            raise ValueError("no more searches or pages in this round: finish with close_round")
        if living_names(archive, prompt):
            raise ValueError("not sent: the request names someone who is, or may be, alive")
        used += 1
        answer = client.models.generate_content(model=WEB_MODEL, contents=prompt,
                                                config=types.GenerateContentConfig(tools=[web_tool]))
        if use := answer.usage_metadata:
            spent.add((use.prompt_token_count or 0) + (use.tool_use_prompt_token_count or 0),
                      (use.candidates_token_count or 0) + (use.thoughts_token_count or 0))
        return answer

    def search_web(query: str) -> dict:
        """Search the web. Gives a summary and the addresses of the pages. The summary is only a clue:
        to quote a source, read its page with read_page."""
        print(f"  search: {query}")
        try:
            answer = ask(f"Search the web and report only what the pages you find say: {query}",
                         types.Tool(google_search=types.GoogleSearch()))
            meta = answer.candidates[0].grounding_metadata
            pages, unreadable = [], 0
            for chunk in (meta.grounding_chunks or []) if meta else []:
                url = real_url(chunk.web.uri) if chunk.web else ""
                unreadable += bool(chunk.web) and not url
                if url and not blocked(url) and url not in [p["url"] for p in pages]:
                    pages.append({"title": chunk.web.title, "url": url})
            if unreadable and not pages:
                # A fault of the program is not a "not found": the model must not put it in the diary as one.
                print(f"  WARNING: {unreadable} results with an address that cannot be read")
                return {"error": "fault in the program: the addresses cannot be read. The search was NOT done"}
            if not pages:
                return {"pages": [], "note": "no page you may use: do not use what has no source"}
            return {"summary": answer.text, "pages": pages}
        except Exception as problem:  # the model is told, and the round goes on
            return {"error": str(problem)}

    def read_page(url: str, look_for: str) -> dict:
        """Read one page and give the exact words about what you look for, in their own language."""
        url = real_url(url)
        if not url.startswith(("https://", "http://")) or blocked(url):
            return {"error": "a program may not read this page: give the owner the link and what to type"}
        print(f"  read: {url}")
        try:
            answer = ask(f"Read only this page: {url}\nCopy word for word, in the original language, the passages about: "
                         f"{look_for}\nIf there are none, write NOT FOUND. Add nothing of your own.",
                         types.Tool(url_context=types.UrlContext()))
            meta = answer.candidates[0].url_context_metadata
            opened = [m for m in (meta.url_metadata or []) if str(m.url_retrieval_status).endswith("SUCCESS")] if meta else []
            # Without proof that the page was opened, the words could be invented.
            if not opened or any(blocked(m.retrieved_url or "") for m in opened):
                return {"error": "the page was not read: do not quote it"}
            return {"url": url, "text": answer.text}
        except Exception as problem:
            return {"error": str(problem)}

    return [tool(search_web), tool(read_page)]


def web_trace(message):
    """With --web=native the searches and pages happen inside Gemini: the lines that tell about them."""
    lines = []
    for block in message.content if isinstance(message.content, list) else []:
        if not isinstance(block, dict) or block.get("type") != "server_tool_call":
            continue
        args = block.get("args") or {}
        lines += [f"  search: {q}" for q in args.get("queries") or []]
        for url in args.get("urls") or []:
            lines.append(f"  WARNING: a site that forbids programs, asked for by Gemini: {url}" if blocked(url) else f"  read: {url}")
        if not args.get("queries") and not args.get("urls"):
            lines.append(f"  {block.get('name')}: {args}")
    for chunk in (message.response_metadata.get("grounding_metadata") or {}).get("grounding_chunks") or []:
        if web := chunk.get("web"):
            url = real_url(web.get("uri") or "") or web.get("uri")
            warning = "WARNING: a site that forbids programs, " if blocked(url) or blocked("https://" + (web.get("title") or "")) else ""
            lines.append(f"  {warning}source: {web.get('title')} {url}")
    return lines


@wrap_model_call
def combine_tools(request, handler):
    """What Gemini asks for, to use its own web tools together with ours."""
    config = {"include_server_side_tool_invocations": True, "function_calling_config": {"mode": "VALIDATED"}}
    return handler(request.override(model_settings={**request.model_settings, "tool_config": config}))


def brain():
    return ChatGoogleGenerativeAI(model=MODEL, max_tokens=32000)


def ask_owner(patch):
    print("\nThe researcher would like to add:\n" + json.dumps(patch, ensure_ascii=False, indent=1))
    try:
        return input("Open the links and compare the words. Add this to the archive? [y/N] ").strip().lower() in ("y", "yes", "s", "si", "sì")
    except EOFError:
        return False


def main(folder, question=CHOOSE, web="filtered", steps=MOST_STEPS):
    archive = Archive.open(folder)
    if names := living_names(archive, question):
        sys.exit(f"Nothing was sent. The question names someone who is, or may be, alive: {', '.join(names)}. Ask about a dead ancestor.")
    if not (os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")):
        sys.exit("Set GOOGLE_API_KEY first.")
    spent = Spent()
    middleware = [ModelCallLimitMiddleware(run_limit=steps, exit_behavior="end")]
    if web == "native":
        web_tools, rules = [{"google_search": {}}, {"url_context": {}}], RULES
        middleware.append(combine_tools)
    else:
        web_tools = filtered_web(archive, spent)
        rules = RULES + "\n\nFor the web use search_web and then read_page."
    before = len(archive.research.get("rounds", []))
    agent = create_agent(brain(), tools=[*map(tool, research_tools(archive, ask_owner)), *web_tools],
                         system_prompt=rules, middleware=middleware)
    print(f"Model: {MODEL}. Web: {web}. At most {steps} calls.\n")
    answer, why = "", ""
    try:
        for step in agent.stream({"messages": [{"role": "user", "content": question}]}, {"recursion_limit": 10 * steps},
                                 stream_mode="updates"):
            for update in step.values():
                for message in (update or {}).get("messages", []):
                    for call in getattr(message, "tool_calls", []):
                        print(f"- {call['name']}")
                    if message.type == "ai":
                        for line in web_trace(message):
                            print(line)
                        use = message.usage_metadata or {}
                        spent.add(use.get("input_tokens"), use.get("output_tokens"))
                        answer, why = message.text or answer, message.response_metadata.get("finish_reason", "")
        print("\n" + (answer or f"The model gave no answer ({why})."))
        if len(archive.research.get("rounds", [])) == before:
            print("\nThis round was not written in the diary: it stopped early.")
    finally:
        print(spent.report())


if __name__ == "__main__":
    options = dict(a[2:].split("=", 1) for a in sys.argv[1:] if a.startswith("--") and "=" in a)
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    flags = len(sys.argv) - 1 - len(args)
    if len(args) not in (1, 2) or flags != len(options) or set(options) - {"web", "steps"} \
            or options.get("web", "filtered") not in ("filtered", "native") or not options.get("steps", "1").isdigit():
        sys.exit(__doc__)
    if len(args) == 2 and args[1].startswith("@"):
        args[1] = Path(args[1][1:]).read_text(encoding="utf-8").strip()
    main(*args, web=options.get("web", "filtered"), steps=int(options.get("steps", MOST_STEPS)))

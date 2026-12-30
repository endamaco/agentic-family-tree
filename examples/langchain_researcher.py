"""Do a round of family history research with LangChain: search the web, offer leads, keep the diary.

    pip install "git+https://github.com/endamaco/agentic-family-tree" langchain "langchain-anthropic>=1.9.3"
    export ANTHROPIC_API_KEY=...
    python examples/langchain_researcher.py my-family "Who were the parents of Vito Selvani?"
    python examples/langchain_researcher.py my-family           # it chooses the question

It needs Python 3.11 or later. It asks you before it adds anything to the archive, and it never writes Proven: open the record yourself for that.
Living people are not sent to the model. Each round is paid to the provider of the model, searches included.
For another provider change brain() and WEB. Under zero data retention use claude-opus-5-5 instead.
"""
import json
import sys

from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware
from langchain_anthropic import ChatAnthropic
from langchain_anthropic.middleware import AnthropicPauseTurnMiddleware
from langchain_core.tools import tool

from agentic_family_tree import Archive
from agentic_family_tree.research_tools import NO_PROGRAMS, RULES, living_names, research_tools

MODEL = "claude-opus-5-6"
WEB = [{"type": "web_search_20260318", "name": "web_search", "max_uses": 8, "blocked_domains": NO_PROGRAMS},
       {"type": "web_fetch_20260318", "name": "web_fetch", "max_uses": 8, "blocked_domains": NO_PROGRAMS}]
MOST_STEPS = 30  # calls to the model in one round: the limit on what a round can cost
CHOOSE = "Choose the open question that is most worth working on now, say why, and work on it."


def brain():
    return ChatAnthropic(model=MODEL, max_tokens=32000, reuse_last_container=True)


def ask_owner(patch):
    print("\nThe researcher would like to add:\n" + json.dumps(patch, ensure_ascii=False, indent=1))
    try:
        return input("Open the links and compare the words. Add this to the archive? [y/N] ").strip().lower() in ("y", "yes", "s", "si", "sì")
    except EOFError:
        return False


def show(message):
    """What it is doing, so that you see every search as it leaves."""
    for call in getattr(message, "tool_calls", []):
        print(f"- {call['name']}")
    for block in message.content if isinstance(message.content, list) else []:
        if block.get("type") == "server_tool_use" and (what := block.get("input", {})):
            print(f"- {block['name']}: {what.get('query') or what.get('url') or '...'}")


def main(folder, question=CHOOSE):
    archive = Archive.open(folder)
    if names := living_names(archive, question):
        sys.exit(f"Nothing was sent. The question names someone who is, or may be, alive: {', '.join(names)}. Ask about a dead ancestor.")
    before = len(archive.research.get("rounds", []))
    agent = create_agent(brain(), tools=[*map(tool, research_tools(archive, ask_owner)), *WEB], system_prompt=RULES,
                         middleware=[AnthropicPauseTurnMiddleware(max_continuations=10),
                                     ModelCallLimitMiddleware(run_limit=MOST_STEPS, exit_behavior="end")])
    answer, why = "", ""
    for step in agent.stream({"messages": [{"role": "user", "content": question}]}, {"recursion_limit": 10 * MOST_STEPS}, stream_mode="updates"):
        for update in step.values():
            for message in (update or {}).get("messages", []):
                show(message)
                if message.type == "ai":
                    answer, why = message.text or answer, message.response_metadata.get("stop_reason", "")
    print("\n" + (answer or f"The model gave no answer ({why})."))
    if len(archive.research.get("rounds", [])) == before:
        print("\nThis round was not written in the diary: it stopped early.")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(*sys.argv[1:])

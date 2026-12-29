"""Ask questions to a family archive with LangChain.

    pip install "git+https://github.com/endamaco/agentic-family-tree" langchain langchain-anthropic
    export ANTHROPIC_API_KEY=...
    python examples/langchain_agent.py example "Who was Vito's father, and how sure are we?"

Any chat model LangChain supports will do: change MODEL. Living people are not sent to it.
"""
import sys

from langchain.agents import create_agent
from langchain_core.tools import tool

from agentic_family_tree import Archive
from agentic_family_tree.agent_tools import tools

MODEL = "anthropic:claude-sonnet-5-6"
RULES = ("You answer questions about a family archive, only from what the tools return. Give the grade and the source of "
         "each fact. A lead is not a fact: say what would settle it. If the archive does not say, say so.")


def main(folder, question):
    agent = create_agent(MODEL, tools=[tool(f) for f in tools(Archive.open(folder))], system_prompt=RULES)
    print(agent.invoke({"messages": [{"role": "user", "content": question}]})["messages"][-1].text)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])

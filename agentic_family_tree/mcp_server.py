"""Serve an archive over the Model Context Protocol, on standard input and output."""
from .agent_tools import tools


def server(archive, include_living=False, allow_writing=False):
    try:
        from mcp.server import MCPServer
    except ImportError:
        raise ImportError('the MCP server needs one more package: pip install "agentic-family-tree[mcp]"') from None
    app = MCPServer("agentic-family-tree", instructions=(
        "A family archive. Every fact names its source and has a grade: Proven, Probable, Possible, Unresolved or "
        "Disproven. Repeat the grade when you repeat a fact, and never present a lead as proven."))
    for function in tools(archive, include_living, allow_writing):
        app.add_tool(function)
    return app


def serve(archive, **options):
    server(archive, **options).run("stdio")

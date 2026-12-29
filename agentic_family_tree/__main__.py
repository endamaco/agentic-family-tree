"""agentic-family-tree on the command line. Without installing: python3 -m agentic_family_tree

    agentic-family-tree check [folder]                  the rules the archive breaks, if any
    agentic-family-tree search "words" [folder]         people, places, events, documents, leads, sources
    agentic-family-tree questions [folder]              what is still open, and the record that would answer it
    agentic-family-tree weakest <person id> [folder]    the least certain step on the way to an ancestor
    agentic-family-tree build <file.html> [folder]      the site as one file
        --public-from=<person id>                       without anyone living, starting from a dead ancestor
    agentic-family-tree mcp [folder]                    serve the archive to an agent over MCP
        --living, --write                               show the living, allow changes
                                                        (needs: pip install "agentic-family-tree[mcp]")
"""
import json
import sys

from . import Archive, RuleBroken


def show(value):
    print(json.dumps(value, ensure_ascii=False, indent=1))


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    flags = {a for a in args if a.startswith("--")}
    args = [a for a in args if a not in flags]
    command = args.pop(0) if args else "help"
    needs = {"check": 0, "questions": 0, "mcp": 0, "search": 1, "weakest": 1, "build": 1}
    start = next((f.split("=", 1)[1] for f in flags if command == "build" and f.startswith("--public-from=")), None)
    unknown = flags - ({"--living", "--write"} if command == "mcp" else {f"--public-from={start}"})
    if command not in needs or unknown or not needs[command] <= len(args) <= needs[command] + 1:
        print(__doc__)
        return 0 if command == "help" or "--help" in flags else 2
    try:
        archive = Archive.open(args[needs[command]] if len(args) > needs[command] else ".")
        if command == "check":
            problems = archive.problems()
            print("\n".join(problems) or "No rule is broken.")
            return 1 if problems else 0
        if command == "search":
            show(archive.search(args[0]))
        elif command == "questions":
            for q in archive.open_questions():
                print(f"- {q['question']}\n    {q['lookFor'] or 'no record chosen yet'}")
        elif command == "weakest":
            show(archive.weakest_link(args[0]))
        elif command == "build":
            print(archive.build(args[0], public_from=start))
        elif command == "mcp":
            from .mcp_server import serve
            serve(archive, include_living="--living" in flags, allow_writing="--write" in flags)
    except (RuleBroken, ValueError, ImportError) as problem:
        print(problem, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

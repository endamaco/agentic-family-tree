---
name: research-round
description: Do one round of family history research, from a question to a graded answer. Use when asked to find an ancestor, go further back, or work on an open question.
---

# One round of research

## Before you search
1. Read `HANDOFF.md` and the `checked` lists in `data/research.json`. Do not repeat a search unless the source has changed.
2. Pick **one question**: “Who were the parents of X?”. `python3 -m agentic_family_tree questions` lists the open ones, and `python3 -m agentic_family_tree weakest <id>` shows the least certain step on the way to an ancestor. A weak step near the owner comes before a new one far away, because everything above it rests on it.
3. Name the record that would answer it, who keeps it, and whether you may open it yourself. For Italy, use `italian-sources`.

## While you search
- Start from the record, not from the name. Find the register for the right town and years, then look inside.
- Try fewer fields, other spellings, the mother, the brothers and sisters.
- Note each check as you go: where, what you typed, which years, what came out. A blank result is a result.
- When a line is stuck, go sideways: siblings, godparents, witnesses, neighbors, marriage banns, the next parish, wider dates. Add those relatives too.
- Go lightly on websites: few requests, no loops. If a site refuses, stop there and give the owner the link and the fields.

## When you find something
1. Read the picture with `read-record`.
2. Decide what it proves with `grade-evidence`.
3. Look for what would prove you **wrong**: another person of the same name in the same town and years.

## Write it down
One patch for `tools/merge.py` with sources, people, links or leads, events and artifacts. Then add a round to `data/research.json` by hand:

```json
{"n": 4, "date": "2026-01-31", "summary": "…",
 "checked": [{"where": "…", "query": "…", "years": "…", "result": "…"}],
 "openSlots": [{"number": 18, "record": "the record that would name this person"}]}
```

`number` is the place in the tree: the owner is 1, the father of n is 2n, the mother is 2n+1. The last round lists **every** empty parent of a known person, each with its best next record.

Write the page in `research/findings/`: question, checks, result, what it changes, next. Model: `example/research/findings/01-vito-from-petition-to-act.md`.

Finish as `AGENTS.md` says: build, update `HANDOFF.md` and `TODO.md`, commit with a line that says what was learned, report.

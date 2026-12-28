---
name: start-archive
description: Start a family archive from nothing, or add what a relative remembers. Use when data/ does not exist, or when someone tells you about their family for the first time.
---

# Start an archive

1. **Check that this copy is private.** The owner's archive must not be in a public fork. If it is, stop and follow `docs/getting-started.md`.
2. **Ask for four things only:** the owner's name, the title of the archive, the language of the site (`en` or `it`), and what they know of parents and grandparents. Do not send a questionnaire. Names and guesses are enough to begin.
3. Create it: `python3 tools/new.py --given … --surname … --title "…" --language en`
4. Write down what they said as records that cite `S001`, the owner's own word:
   - people with `living: true`, `false` or `"unknown"`. Unknown counts as living.
   - the owner's own parents: links graded Proven.
   - everyone else: Probable at most, with a reason such as “Told by …; no record seen”.
   - names they are unsure of: leads, with a caution.
5. Ask what papers are in the house: certificates, photos with writing on the back, military papers, letters, gravestones. One photo of a document is worth more than ten searches.
6. If names were dictated or typed from memory, treat the spelling as a guess until a record shows it.
7. Run `python3 tools/build.py`, open `dist/family-archive.html`, and show them.
8. Fill in `HANDOFF.md`, which `tools/new.py` created empty: each line of the family, where it stops, and the next record to look for. Then make the first commit: it opens the diary of the research (`docs/working-in-git.md`).

Then use `research-round` on the line with the best next record. It is often not the one the owner is most curious about: say why.

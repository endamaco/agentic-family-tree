# Contributing

Thank you. The most useful things are:

- **Guides to other places.** `docs/italian-research.md` shows the shape: what exists, who keeps it, how to search it, what misleads. Say what you checked and when.
- **Corrections** to the Italian guide, above all for the south and the islands.
- **Languages.** Copy `site/js/lang/en.js`, translate it, add the code to `LANGUAGES` in `agentic_family_tree/build.py` and the file to `site/index.html`. The online site has its own words in `server/src/lang/`. The date words in `agentic_family_tree/build.py` need your language too.
- **Bugs,** with the smallest archive that shows them.

## Never send real family data
No names, documents, screenshots or test cases from a real family, not even your own and not even a long time ago. Use the invented Selvani family. Work in a clean copy of this project, not in the one that holds your archive.

No personal email addresses in the guides: link to the page of the office instead.

## Before you send a change

```
python3 -m unittest discover -s tests
node --test tests/*.test.js
(cd server && npm ci --ignore-scripts && npm test)
python3 tools/build.py example && node tools/screenshots.js /tmp/screens
```

New behavior starts from a test that fails. If you change a skill, copy `.agents/skills` over `.claude/skills`: a test checks that they match.

## Versions
Every change that reaches `main` and passes the checks becomes a release by itself, with its tag and its notes. Do not change the version by hand. A label on the pull request, put before the merge, chooses which number grows:

| Label | Example | When |
|---|---|---|
| none | 1.0.0 → 1.0.1 | a correction, a guide, a translation |
| `minor` | 1.0.0 → 1.1.0 | something new that breaks nothing |
| `major` | 1.0.0 → 2.0.0 | an existing archive or program must be changed to keep working |

The notes use the title of the pull request. To say more, add a `## Release note` section to its description, in plain words for whoever uses the project.

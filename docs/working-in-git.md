# The research is kept too, not only the result

The site shows what you know today. The folder behind it shows how you got there: what was asked, where you looked, what was not there, who was written to, which idea turned out wrong. In ten years that is worth as much as the tree, because it lets someone else continue instead of starting again.

Plain files hold the reasoning. Git holds the order in which it happened.

## The files

| Where | What it keeps | How it changes |
|---|---|---|
| `HANDOFF.md` | where each line stands, what comes next, what not to do again | rewritten at every round |
| `TODO.md` | what only the owner can do | ticked off, then removed |
| `research/findings/` | one page for each piece of research, also when it found nothing | added; an old page is not rewritten |
| `data/research.json` | the rounds: each check, and each empty place with its next record | added |
| `data/leads.json` | guesses, with a caution and the record that would settle them | the grade changes; a wrong one stays, as Disproven |
| `proofs/` | one page for each link called Proven | added |
| `requests/` | the letters, and a log of questions and answers | the log is updated |
| `media/` | the pictures of the documents, as they were found | added |
| `data/`, the other files | the facts, as known today | edited |
| `dist/` | the site. It can be rebuilt at any time, so Git does not keep it | generated |

`tools/new.py` creates all of this empty. The invented family has it filled in: start from [`example/HANDOFF.md`](../example/HANDOFF.md), then follow [the finding](../example/research/findings/01-vito-from-petition-to-act.md), [the proof](../example/proofs/001-paul-son-of-joseph.md) and [the letters](../example/requests/LOG.md).

## The commits

**One commit for each thing learned.** The record, the picture, the lead, the page of findings and the changed handoff go in together, so that the commit can be read on its own. Changes to the program go in a separate commit.

**The first line says what was learned,** not which files changed, in the language of the archive:

```
Letter 1 to Borgoselva: full copy of the act, and the parents' marriage
The counts were a story: Vito's father was a woodcutter
Finding 01: Vito's birth act is no. 47 of 1884; his parents are a lead
Paul is proven to be the son of Joseph and Rose
Start of the archive: what Nora remembers
```

Read from the bottom, that is the diary of the research. A search that found nothing gets a commit too: “Passenger lists, spring 1907: no Selvani, no Salvani”.

**When something turns out wrong, correct it in a new commit** and say why. Do not rewrite the history: the mistake, and how it was found, is part of the research.

**The site and the files are saved at the same time.** Run the checks, commit, push. A push is also your backup.

## Asking Git

```
git log --oneline                              # the diary
git log --oneline -- proofs/                   # when each thing was proven
git log -p -S"L001" -- data/leads.json         # when a lead came in, and when it left
git log -p -- data/links.json                  # how the links and their grades changed
git blame HANDOFF.md                           # since when we have been saying this
git show HEAD~20:HANDOFF.md                    # where we were twenty steps ago
```

Or ask your agent: “Why did we think his father was Nicola, and since when?”

## Keep in mind

Git forgets nothing. A name or a document deleted today is still in the history, so this history is as private as the family it describes. It belongs in a private repository, also after you take the data out. To show the archive to others, share the site and not the repository.

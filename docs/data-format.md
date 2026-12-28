# The data

Everything is in `data/`, in plain JSON files. `example/data/` shows each kind of record. `python3 tools/merge.py patch.json` adds records or replaces those with the same id. A link has no id: it is replaced by child and role.

| File | Holds |
|---|---|
| `config.json` | `rootPerson` (whose tree it is), `title`, `language` (`en`, `it`), `livingBirthDates`, `branches` (the place in the tree each branch starts from, its name and color: `sand`, `blue`, `sage`, `rose`) |
| `people.json` | `id`, `given`, `surname`, `sex`, `living` (`true`, `false`, `"unknown"`), and for the dead `birth`, `death`, `aka`, `nickname`, `story`, `photo` |
| `links.json` | `child`, `parent`, `role` (`father`, `mother`), `grade` (Proven or Probable), `reason`, `sources` |
| `leads.json` | what is not proven: `claim`, `caution`, `toSettle`, `grade` (Possible, Unresolved, Disproven), `sources`, `people`. With `candidate` a suggested parent is drawn in the tree; with `siblings`, brothers and sisters |
| `events.json` | `type` (`born`, `married`, `died`, `burial`, `funeral`, `work`, `missing`, `context`), `date`, `place`, `title`, `text`, `grade`, `sources`, `people`, `story` (show it among the main events) |
| `places.json` | `id`, `name`, `region`, `lat`, `lon`, `note` |
| `sources.json` | `id`, `type`, `title`, `repository`, `reference`, `url`, `quote`, `accessed`, `sawImage` (was the picture of the original read?). `ownParents: true` marks the owner's own word about their parents |
| `artifacts.json` | pictures of documents: `file`, `crop`, `source`, `people`, `transcription`, `language`, `translation`, `facts`. `[[…]]` marks a doubtful reading |
| `summary.json` | the story, in sections; `[^S001]` cites a source |
| `research.json` | each round: what was `checked`, and the `openSlots` still empty |

Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; `"about": true` beside a birth date means approximate. Places in the tree are counted so: the owner is 1, the father of *n* is 2*n*, the mother 2*n*+1.

Optional: `data/private/living.json` (`{"people": {"id": {"birthPlace": "…"}}}`) lets the program check that the birthplace of a living person never appears beside their name. `data/map.js` is a detailed map of your region, made with `tools/make_map.py`.

## What is refused

- a link or an event without a source, or a link without a reason
- a Proven without a picture that was seen
- anything beyond the name for someone who is, or may be, alive
- two fathers or two mothers for one child, or a person who is their own ancestor
- impossible dates: dead before being born, a parent under twelve, a child born after the mother's death
- Italian and US identity numbers
- a file that is missing, or an id that does not exist

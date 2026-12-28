---
name: grade-evidence
description: Decide whether a family link or fact is Proven, Probable, Possible, Unresolved or Disproven, and write the reason. Use before adding any link to the tree and when two records disagree.
---

# Grade the evidence

| Grade | Means | Where it goes |
|---|---|---|
| **Proven** | A record whose picture was read names the relationship, and it is certainly the same person | `links.json` |
| **Probable** | The evidence is good, and you can name the gap | `links.json` |
| **Possible** | It fits, and so might someone else | `leads.json` |
| **Unresolved** | Records disagree, or there are two candidates | `leads.json` |
| **Disproven** | A record rules it out. Keep it, so that nobody follows it again | `leads.json` |

## Two separate questions
1. **What does the record say?** For example: a Vito, son of Nicola, was born on this day.
2. **Is that our person?** This is where most trees go wrong.

A birth act can be perfectly clear on the first and prove nothing on the second. To answer the second you need something that joins the two, such as a full birth date, a spouse, a house or a note in the margin. A name and a town are not enough where many families share a surname.

## Before you write Proven
- Did I, or the owner, see the picture? If not, Probable at most.
- Have I counted one source twice? An index, its transcription and its picture are one.
- Who gave the information, and could they know? A widow knows her husband's parents by hearsay.
- Did I look for another person of the same name, born within ten years, in the same town?
- Do all the dates allow it?

## Write the reason
The reason says what the record states and what still could be wrong, in one or two sentences. “Matches” is not a reason.

A Proven link also gets a page in `proofs/`. Model: `example/proofs/001-paul-son-of-joseph.md`.

A lead needs three things: `claim`, `caution` (why it may be wrong) and `toSettle` (the one record that would decide).

When two records disagree, keep both sources, say which one you trust and why. The one written closer to the event, by someone who was there, usually wins.

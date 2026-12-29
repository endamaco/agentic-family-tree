---
name: publish-safely
description: Share or publish a family archive without exposing living people. Use before sending the file to relatives, putting it online, changing who can see a repository, or contributing to the public project.
---

# Share or publish

## Who will see it?

| Who | How |
|---|---|
| Close relatives | Send `dist/family-archive.html`. It is one file, it opens anywhere and calls no website. Whoever has it can pass it on: say so. |
| A few people, online | The site with a sign-in: `docs/online-site.md`. A secret address is not a lock. Before the chat is turned on, tell the owner what it sends about living people. |
| Everyone | Only a version without the living: `python3 -m agentic_family_tree build public.html --public-from=<id of a dead ancestor>` |

Never make the repository with `data/` public, not even after deleting the folder: Git remembers every version.

## Before anything goes public
1. Ask the owner. Publishing is their decision, and it cannot really be undone.
2. **Open every picture.** The program removes the living from the text, but it cannot read a name in a photograph, a newspaper page or a margin.
3. Search the finished file for the surname and first name of each living relative, and for addresses and ID numbers.
4. Read the stories. “His daughter, a teacher in …” names nobody and still points to someone.
5. **Whose picture is it?** Newspaper pages, obituaries and scans from an archive often may not be republished. Link to them instead.
6. Someone whose death is not known counts as living.

## Handing the archive to another program
Use `Archive.without_living()`, or the agent tools, which do it by default. Then an outside service does not receive the living.

## Contributing to the public project
Send code, translations and guides. Never your data, screenshots of your tree, or an example taken from your family. Make the change in a clean copy of the public project, not in the family's copy.

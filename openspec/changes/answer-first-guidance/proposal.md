# Make the guidance answer first

## Why

A session in FreeHand set out to show one document as an inline card and took sixteen turns to get
there. Here is where they went, from the person who spent them:

- **Five turns loading the skill.** `skill-load rich-media-markdown skill://rich-media-markdown/SKILL.md`
  failed with *"manifest is for None"* — a fault in the freehand CLI, not here — and `read-resource`
  worked on the first attempt. Nothing said so.
- **One turn costing eighty-one seconds.** A repo-wide `git grep`, because the skill says *"the
  directory this server was started at is the Space root"* without saying how anyone would find out
  what that directory is. It is `assets/knowledge` inside the repo, so grepping found nothing.
- **Three turns guessing arguments.** `list_documents` takes `directory`; `read_document` takes
  `path`. Passing `{"path": …}` to `list_documents` was answered with the root listing, which looked
  like a valid answer to a question about a subdirectory. **A wrong argument answered with a
  plausible result is worse than a refusal**: it ends the search and leaves the caller believing
  something false.

Verified against the source while writing this: `src/server/tools.ts:86` declares `directory` as
optional on `list_documents` and `:103` declares `path` as required on `read_document`; the MCP SDK's
zod objects strip unknown keys by default, so nothing complained. `SKILL_BODY` opens with "What a
Space is" and its tool list names no arguments (`src/skill/guidance.ts:37-49`). `SKILL_DESCRIPTION`
covers mappings, mounting and troubleshooting a fence, and never mentions reading a document back as
a card — the most common intent there is.

## What changes

**The guidance answers before it explains.** `SKILL.md` gains a leading section of exact invocations
for the handful of things people come here to do, and the semantic sections move below it. Every tool
is named with the argument it takes, spelled once, so nobody has to open the schema to call it.

**The description says what it is for.** It gains the phrase a host's matcher keys on when someone
asks to see a document: showing one, card and all.

**Depth goes behind progressive disclosure.** `SKILL.md` carries the answer first and points onward
for detail; the detail lives in `references/`, which this same server serves beside it. **Self-contained
here means the whole set travels with the server**: nothing a caller is sent to read comes from the
Space or from anywhere outside the process. Loading `SKILL.md` costs five kilobytes and answers the
first question; reaching for troubleshooting costs one more read, only when the first failed.

**Tools stop answering questions they were not asked.** Unknown arguments are refused by name, so a
mis-called tool says what it accepts instead of returning someone else's listing. And a listing says
which Space root it listed, ending the class of mistake where a caller searches the repository.

## Impact

- Affected code: `src/server/tools.ts` (input schemas, listing output), `src/skill/guidance.ts`
  (body order, tool list, description), `src/skill/files.ts` (a reference file joins the served set).
- Affected specs: `guidance` gains requirements; `tool-inputs` is a new capability.
- Not affected: the editing surfaces work in flight, storage, and anything a mounted app sees.
- Deliberately out of scope: the `skill-load` manifest fault, which belongs to freehand's CLI. The
  fallback is worth recording in documentation so it costs nothing next time.

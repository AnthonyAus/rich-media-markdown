# Tasks: answer first

## 1. Tools that stop answering other people's questions

- [x] 1.1 Make every input schema refuse arguments it does not accept, naming the argument received
  and the ones it takes. Done when sending `{"path": …}` to `list_documents` fails saying `directory`
  is what it wants, and lists nothing. **Check first** what FreeHand itself sends: a field a host
  adds is not a mistake by the caller (decision 2).
- [x] 1.2 Add tests that call each tool with an unknown key and assert the refusal names both words.
  Test names read as requirements: *"a path sent where a directory belongs is refused, not answered"*.

## 2. Saying which Space was listed

- [x] 2.1 Return the Space root alongside a listing's entries as structured content, leaving the text
  lines byte for byte as they are — the View parses them by position. Done when a listing carries
  `spaceRoot` and the View still lists documents unchanged.
- [x] 2.2 Name the Space in refusals that leave it or miss inside it. Done when an error message
  contains the root a path was resolved against.

## 3. The guidance answers first

- [x] 3.1 Put a "Common tasks" section at the top of `SKILL_BODY`: exact invocations for showing a
  document, finding one, mounting an app and saving an edit. Done when someone reading only the first
  screenful can make the first call correctly.
- [x] 3.2 Name each tool with its argument in the tool list, spelling the `directory` / `path`
  difference where a reader will trip on it. Done when no argument has to be discovered from a schema.
- [x] 3.3 Record how to find the Space root — the server's startup argument — and warn against
  assuming it is the repository root or the working directory. Done when the question "where am I?"
  has an answer in the text rather than in a process table.
- [x] 3.4 Broaden `SKILL_DESCRIPTION` to cover showing and reading a document, keeping it true of
  what the server does. Done when the existing drift test still passes and the new intent is covered.

## 4. Depth behind progressive disclosure

- [x] 4.1 Move editing-surface semantics and offer/comment bookkeeping into
  `references/authoring.md`, listed in `skillFiles()` so the server serves it beside `SKILL.md`. Done
  when a host can read it by URI and no claim has been dropped on the way.
- [x] 4.2 Assert that every file `SKILL.md` names is one this server serves, and that the manifest
  carries a digest for each. Done when a test fails if a reference is mentioned but never registered —
  a pointer to something unserved is worse than silence.
- [x] 4.3 Record the byte counts of `SKILL.md` before and after, and the cost of reaching a reference,
  in this change's notes — so "the first read got cheaper" is measured rather than felt.

## 5. The host-side note

- [x] 5.1 Document that when `skill-load` fails with *"manifest is for None"*, reading
  `skill://rich-media-markdown/SKILL.md` through `read-resource` works — a freehand CLI fault, not a
  server one. Done when someone hitting it on day one finds the fallback instead of spending five
  turns proving the server was fine.

## 6. It proves itself

- [x] 6.1 `npm run typecheck` and `npx vitest run` clean, with the new refusals and the listing's
  Space root covered by name.
- [ ] 6.2 Repeat the original task in FreeHand — show `_scratch/editing-surfaces.md` — and count the
  tool calls it takes. Done when the session is three calls rather than sixteen, with the count
  recorded here.

## What was measured

Byte sizes as the manifest reports them, before and after:

| File | Before | After |
|---|---|---|
| `SKILL.md` | 5720 | 6975 |
| `references/authoring.md` | — | 2708 |
| `references/troubleshooting.md` | 1347 | 1347 |

**The always-loaded part got larger, not smaller**, by 1255 bytes: the recipes, the arguments named
per tool and the paragraph on where the Space is cost more than the 2493 bytes moved out saved. That
is written down rather than tidied away, because the claim this change set out to make — "the first
read got cheaper" — is not true of the measurement. Later still, the section on where the Space is grew by two more
paragraphs-worth of bytes to say *how* to find it — the host's server list, or \`spaceRoot\` off a
listing — because that question cost eighty-one seconds when it was not answered here. What did
change is what a caller has to *guess*:
no turn is spent discovering an argument name or which directory a path belongs to, and a wrong
argument now answers with a refusal instead of somebody else's listing. Whether 1037 bytes buys that
is the person's judgement to make; tightening `SKILL.md` further is left as follow-up below.

## Workflow follow-up

- Decide the open questions in `design.md` before archiving: whether `path` and `directory` unify,
  and whether reads should also name the Space.
- File the freehand `skill-load` manifest fault against freehand, with this session's evidence:
  `Client.get_skill` returns the whole `skills/get` response rather than its `result.skill` entry, so
  the CLI reads `uri` off an envelope and reports `None`; the persistent daemon double-wraps by the
  same route. The fix is merged upstream but **absent from released builds** — both the repository and
  the installed tool read `__version__ = "0.1.5"` — so the report should say which commit carries it
  rather than trusting a version number. README records the cause, the one-line patch and the fact
  that a hand-applied patch dies at the next `uv tool upgrade`.
- Tighten `SKILL.md` if the extra kilobyte matters: the tool list grew from six named tools to
  eighteen with their arguments, and the recipes repeat three of them verbatim so they can be sent
  without scrolling. Both could lose words without losing meaning.
- Archive once tasks are complete and the specs are reviewed.

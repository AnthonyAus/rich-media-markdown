# Design

## Context

The map that produced this change (`wayfind-enhanced-markdown`) settled sixteen
decisions before any code existed. Three constrain this one directly:

- **Containment is a port, not a rewrite.** FreeHand's `safepath.py` (`check_within`,
  92 lines, stdlib only, MIT, Microsoft Corporation) already answers "is this path
  inside that one", including the symlink cases. Porting it is cheaper and safer than
  writing it again, and it must be attributed per FreeHand's `THIRD_PARTY_NOTICES.md`.
- **One codebase serves two roles.** The same package is the standalone application
  over the Space and the MCP server that offers the Space to a chat host, so the
  Storage interface sits underneath both rather than inside either.
- **Byte fidelity is a promise made here and kept later.** T13 found the reference
  parser normalises CRLF on the way out. Reading is where we can keep our side of that
  promise: return the file's bytes as they are. The write side lands in
  `add-source-editing`.

## Goals / Non-Goals

**Goals:**
- One answer to "what is inside", asked in one place.
- A Storage interface whose first implementation is the filesystem, and whose callers
  cannot tell the difference.
- A read-only server surface that cannot be talked into a write.

**Non-Goals:**
- No writing, no editing, no save path — `add-source-editing`.
- No search tool. Search stays with the tools and skills that already operate on the
  Storage.
- No rendering, no interface — `add-document-viewer`.
- No git or http mount. The interface exists so they can arrive; neither is built.
- No dashboard canvas and no comment targeting (T17 and T19 are unmapped tickets).

## Decisions

**Containment is checked after resolution, and links are not followed.** A path is
resolved against the Space root and then confirmed inside it. Nothing is read between
those two steps. A symlink or reparse point that leaves the Space is refused rather
than followed, because following it means the answer depends on where the link points
today rather than on what the Space is.

**The refusal says what happened, not that something is missing.** A path that left the
Space is refused as leaving the Space. Reporting "file not found" would send the person
looking for a file that exists, one directory too high.

**`index.md` is a resolution rule, not a convention checked at display time.** A
directory reference selects `index.md` inside it, and a directory without one is
refused by name. Deciding this at resolution means a broken reference is reported once,
where it is asked for.

**Storage carries a write capability rather than callers checking the mount.** A mount
says whether it can be written to. Callers ask and degrade, so a read-only mount is a
fact reported early rather than a failure at save time.

**The server has no write tool and no search tool.** Both are absences worth writing
down: a write tool would contradict the read-only decision, and a search tool would be
a second way to do something the existing tools already do.

## Risks / Trade-offs

- **Watching without an interface is half a feature.** "The person is told" needs
  somewhere to tell them; until `add-document-viewer` lands, the change reports the
  refusal to a caller rather than to a person. The behaviour is specified now so the
  interface has something to display.
- **The extension list is a parameter here and configuration there.** Change 2 wires
  the real source; until then the default is the only value, which is correct but means
  the override scenario is not yet exercisable end to end.
- **Porting carries FreeHand's assumptions.** `check_within` was written for a Python
  filesystem view. The port has to be tested against the same cases in Node, and its
  tests come with it rather than being written afterwards.

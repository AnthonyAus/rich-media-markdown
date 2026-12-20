# Proposal

## Why

An enhanced markdown application has arrived as one loose idea and it is plainly
too big for a single agent session: a viewer and editor for a directory of
Markdown documents, a sub-system that runs other servers' MCP applications inside
those documents, a configuration interface mapping codeblock languages to those
applications, and a preference that travels with the document. The way from here
to a buildable v1 is not visible yet, and charging at the destination would burn
the session guessing.

So this change is not a build. It is the wayfinding effort that finds the way:
it charts the space as a map of decision tickets, resolves them one at a time,
and stops when nothing is left to decide before someone implements. Wayfinder
plans by default, and this change's deliverable is decisions, not code.

## What Changes

- Charts the effort as a map at `openspec/MAP.md`, holding the destination, the
  standing constraints taken while charting, the index of decisions taken, the
  fog that cannot yet be ticketed, and what has been ruled out of scope.
- Tracks the decision tickets as this change's tasks, each carrying its type,
  its state and what blocks it. A ticket resolves into a decision, recorded
  against its task and indexed from the map.
- Establishes the vocabulary in `GLOSSARY.md` at the repo root, and the tracker
  convention in `ISSUE-TRACKER.md` so any session knows how this repo expresses
  claiming, blocking and resolution.

No capability is added, modified or removed by this change. It changes no
requirement; it decides what the requirements will be.

## Destination

A spec to hand off: OpenSpec change proposals under `openspec/changes/`, each
with its specs, design and tasks, complete enough that someone can implement v1
without further discovery.

## Capabilities

### New Capabilities

None. This change decides requirements; it does not yet own any behaviour.

### Modified Capabilities

None.

## Out of scope

Ruled beyond the destination, closed to the frontier. These return only as fresh
efforts if the destination is redrawn.

- **The rich (WYSIWYG) editor.** Settled while charting as a follow-on change
  rather than part of v1: markdown round-trip fidelity is a problem worth its
  own map.
- **The preview drawer.** FreeHand's clip-a-widget-out-to-a-drawer pattern,
  settled as a later phase behind the inline card.
- **Writing documents from a chat host.** Settled as read-only for the Workspace
  Server; host-side writes are a separate trust decision.

## Impact

No code, no APIs and no dependencies yet. Touched: `openspec/MAP.md`,
`openspec/changes/wayfind-enhanced-markdown/`, `GLOSSARY.md`,
`ISSUE-TRACKER.md`. The change produces the proposals that later changes will
implement, and it retires the `.scratch/` local-markdown tracker it was first
charted against.

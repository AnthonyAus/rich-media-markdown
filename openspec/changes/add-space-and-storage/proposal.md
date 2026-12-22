# Proposal

## Why

Everything after this change reads documents from somewhere. Until the Space is
bounded and the Storage it is reached through is defined, every later change has to
decide for itself what a path means, whether a path may escape, and where a document
actually lives — decisions that would then be made six times over, differently.

## What Changes

- Introduce the **Space**: the directory this application is started at, everything
  nested inside it, and nothing above it.
- Resolve every path against the Space before anything is read, following no symlink
  or reparse point on the way.
- Introduce the **Storage** interface, mapped to the filesystem first, so that a git
  or http mount can stand behind it in a later phase without changing what callers do.
- Expose the Space to a chat host as read-only tools: list documents, read one, and
  resolve a relative reference to a document.
- Add no search tool: search stays with the tools and skills that already exist on
  the Storage.

## Capabilities

### New Capabilities
- `space`: what the Space is, what counts as a Document, what bounds it, how links
  navigate inside it, and what happens when the files underneath change.
- `space-storage`: how a Document is reached — the Storage interface, listing,
  reading, and resolving a relative reference including the `index.md` rule.

### Modified Capabilities

None. `openspec/specs/` is empty; this is the first change to land.

## Impact

- A new Node/TypeScript package serving as both the standalone application and the
  MCP server, since one codebase plays both roles.
- Containment is ported from FreeHand's `safepath.py` (`check_within`, 92 lines,
  MIT, Microsoft Corporation) rather than written from scratch; the port is
  attributed per its `THIRD_PARTY_NOTICES.md`.
- Depends on nothing else in this map, which is why it lands first: its correctness
  is observable from a command line with no interface involved.
- Out of scope: the dashboard and the comment mini-chat, which are unmapped tickets
  (T17 and T19) and will need room in `space` for a canvas and for targeting objects.

# Proposal: add-get-neighbours

## Why

A host can list the Space and read one document, but nothing answers the question a reader
asking next always has: **what links here, and what does this link to?** Neighbourship is the
cheapest navigation a wiki-shaped Space has, and it is currently invisible — every hop must be
discovered by reading documents one by one. This adds one read-only tool that answers both
directions for the current document, built so that asking repeatedly while a person browses
costs almost nothing after the first build.

## What Changes

- A new MCP tool **`get_neighbours`** on the Workspace Server: given one document's path it
  returns the **in-links** (documents whose stored text carries a reference that resolves to it)
  and the **out-links** (references written in that document). Paths only; never content. Annotated
  read-only and idempotent.
- Links are read out of document bodies at regex grade — fenced code blocks stripped first, anchors
  removed before resolution — and every candidate rides the existing rule links are mounted by
  (`resolveLink`): same containment, same `index.md` for a directory, same refusals. A reference
  that cannot resolve produces no edge rather than an error.
- The answers come from a **lazily built link index invalidated by fingerprints**: the first call
  scans the Space once; later calls re-read only documents whose size or modification time moved,
  so steady-state asks cost stat comparisons, not reads. External editors and saves invalidate
  alike because the check is against disk, not against the server's memory of writes — no hooks,
  no background threads, no persisted state.
- The published guidance names the new tool alongside the others, keeping "guidance names only
  things that exist" true, and the README's tool list gains the line.

Not breaking: no tool is added to or changed beyond the new one, no configuration key moves, and
nothing is written. The server's no-write and no-search stance holds: `get_neighbours` is scoped
to one document, answers with paths rather than matches, and asks no query of the whole Space.

## Capabilities

### New Capabilities

- `neighbours`: how documents relate through the references written inside them — what counts as
  an edge, what `get_neighbours` answers for the current document, how fresh that answer stays
  against bytes moving underneath, and what it costs to keep answering.

### Modified Capabilities

None. The `space-storage` requirement that the server exposes listing and reading, and exposes
no writing and no search tool, continues to hold unchanged: a neighbour answer is neither a write
nor a search over the Space, and its requirement texts are untouched.

## Impact

- `src/server/tools.ts` registers the tool, following the module pattern of `registerOffers` and
  `registerLocks`; new module(s) under `src/space/` hold extraction and the index.
- `src/storage/storage.ts` and `filesystem.ts`: `StorageEntry` gains an optional fingerprint so a
  walk can detect movement without reading bytes. Mounts that cannot report one fall back to
  rebuilding when unsure — cheapness is an optimisation, correctness is not.
- Skill guidance text, README tool list, and a GLOSSARY entry for **Neighbours**.
- Tests: extraction cases, index invalidation (changed, deleted and untouched documents), and a
  tool-level end-to-end over fixture documents. Existing suites must stay green.
- Cost profile: first call reads each document once; later calls read only what changed. Nothing
  persists between runs; a restart costs one rescan.

# Design

## Context

See proposal.md — Why. The state that shapes the approach:

- The document surface is `storage.list()` and `storage.read()`; `read` already reports a
  fingerprint (`size`, `mtimeMs`). `list` today reports only name, directory-ness and
  document-ness — no way to see movement without reading bytes.
- Resolution already exists and is settled (T09): `resolveLink` in `src/space/links.ts` mounts a
  link by the same containment, `index.md` and refusal rules as `resolveReference`. Nothing in the
  codebase reads links *out* of document bodies yet; there is no extractor to reuse.
- Tools are registered in `src/server/tools.ts`, with feature modules (`registerSaving`,
  `registerOffers`, `registerLocks`) owning their behaviour beside it.
- A `SpaceWatcher` exists but serves View refreshes, not indexes; hangs nothing new on it.
- MAP.md carries the standing warning that fingerprints do not survive being invented twice: a
  staleness check must compare values from one producer, never recomputed elsewhere.

## Goals / Non-Goals

**Goals:**

- First correct answer built lazily on first ask; later asks cost stat comparisons plus reads
  proportional only to what changed.
- Freshness checked against stored bytes, so every writer — save path, editor beside it, git, a
  test touching fixtures — invalidates correctly with no hooks anywhere.
- Edge semantics identical to how links are mounted: one rule, reused, not reimplemented.

**Non-Goals:**

- No traversal beyond one hop (no "neighbours of neighbours"), no link counts, no ranking.
- No wikilink syntax, no HTML `<a>` handling beyond what inline-markdown extraction gives for free.
- No persisted index between runs, no background thread or warm-up, no UI panel for backlinks.
- No change to the watcher, the save path or the bus.

## Decisions

### D1 — Lazy index with fingerprint invalidation, not rescans or event hooks

An in-memory map keyed by document path holds `{ fingerprint, outLinks }` per document plus the
inverted edge sets. One call builds it by walking the tree once and reading each document once.
Each later call walks the tree comparing fingerprints; documents whose `(size, mtimeMs)` still
match keep their cached edges, and only changed, added or removed documents are read again and
patched into the graph.

Alternatives considered:

- **Rescan everything per call.** Correct, and honestly fine for Spaces of tens of documents —
  but O(Space) reads *per ask*, and hosts ask while browsing. Rejected on cost alone, since the
  indexed version is barely more code.
- **Event-driven maintenance** (patch the index on `_save_document` and on watcher refreshes).
  Rejected: saves and watchers do not see every writer, so fingerprint validation would be needed
  underneath anyway — the rejected design becomes a warm-up layer on top of the chosen one. It
  can be added later purely as an optimisation without touching the specs.

The fingerprints compared are the ones `stat` produces on this machine, never recomputed from
another clock or language — the exact trap recorded in MAP.md.

### D2 — Regex-grade extraction over parsed markdown

A document body yields candidates by: stripping fenced code blocks in one cheap pass (so samples
and config snippets stop becoming phantom edges), skipping a leading YAML front-matter block if
present, then matching inline markdown links `[text](target)` and bare angle targets. Each
candidate's target has its `#fragment` stripped and goes through `resolveLink`; anything thrown
(`file://`, escaping the Space, missing target) drops that candidate silently — nothing here
follows a reference, so a refused reference simply makes no edge, and one broken link in someone's
document cannot fail the whole answer.

An AST parser was rejected: it buys nothing when resolution gates every candidate anyway, and
parsing cost is what "cheap" excludes. Trade-off accepted: a false positive inside prose text is
possible until resolution refuses it; fragment-only and self-referential forms resolve under the
same rule as any other reference.

### D3 — `StorageEntry` gains an optional fingerprint

`list()` grows `fingerprint?: Fingerprint`, filled by `FilesystemStorage` from `lstat` during the
walk — stat metadata, not byte reads, so listing stays cheap. This keeps the Storage abstraction
honest: a future git or http mount may omit the field, and the index then falls back to "rebuild
when unsure" — degraded cost, unchanged correctness. Reading bodies stays exclusively through
`storage.read()`.

Alternative: have the index walk the filesystem directly. Rejected — `src/space/references.ts`
touches `lstat` for resolution checks, but the documents themselves are reached through Storage
by requirement, and bypassing it would strand non-filesystem mounts.

### D4 — Answer shape and tool placement

`registerNeighbours(server, deps)` in a new module beside the offers and locks modules, wired from
`createServer`. Input `{ path }`, annotated `readOnlyHint`/`idempotentHint` true, `_meta` viewer
meta like its siblings. Output mirrors house style: plain text lines plus `structuredContent`
`{ path, in: [...], out: [...] }`. Extraction and the index live apart from transport — a pure
extractor function and a `LinkIndex` class in `src/space/neighbours.ts` — so tests drive them
without a server, and the tool handler stays thin.

## Risks / Trade-offs

- [Coarse clocks: an edit within the same millisecond at the same size defeats the fingerprint]
  → `mtimeMs` from the filesystem carries sub-ms precision in practice, and size moves with almost
  every real edit; the failure window is vanishingly small and self-heals on the next real change.
  Documented rather than engineered away.
- [False-positive links from prose (e.g. bracket patterns in code that survived fence-stripping
  inside indented blocks)] → resolution refuses most (targets must exist inside the Space); a rare
  survivor names a real document through a real-looking reference — acceptable noise, stated here.
- [Deleted documents linger as stale nodes until the next build notices the removal] → the walk
  compares the full tree each call, so removals are patched in on the very next ask; nothing
  answers from memory alone without the walk.
- [Memory grows with the Space] → one fingerprint plus a candidate set per document; bounded by
  the Space itself, dropped on restart by design.
- [`get_neighbours` brushes against the no-search stance] → the spec scopes it: one document in,
  paths out, no query over the Space. If search-like uses emerge, they belong to the tools and
  skills that operate on Storage, as that requirement says.

## Migration Plan

Additive and internal: no data migrates, nothing persists, rollback is reverting the commit. The
guidance text update ships with the tool so guidance never names a tool before it exists.

# Tasks

## 1. Storage: fingerprints on listing

- [ ] 1.1 Add optional `fingerprint` to `StorageEntry` in `src/storage/storage.ts` and fill it
  from `lstat` in `FilesystemStorage.list()` (`src/storage/filesystem.ts`); verify with a unit test
  that listing a fixture directory reports each document's `size` and `mtimeMs` matching a direct
  `stat`, and that no bytes are read by listing (a storage spy sees only `lstat`).
- [ ] 1.2 Confirm non-fs mounts are untouched: any other `Storage` implementation still compiles
  without the field; verify `npm run build` passes with the optional field.

## 2. Extraction: links out of a document body

- [ ] 2.1 Create `src/space/neighbours.ts` with a pure extractor — strips fenced code blocks, skips
  a leading YAML front-matter block, matches inline `[text](target)` links and angle targets,
  removes `#fragments`, drops fragment-only references; verify with `test/neighbours.test.ts` cases
  for prose links, links inside fences producing nothing, anchors resolved to their document, and
  front-matter content ignored.
- [ ] 2.2 Gate every candidate through `resolveLink` so containment, `index.md` selection and
  refusals apply unchanged, and refused or missing candidates drop silently; verify with cases for
  a directory reference naming its `index.md`, an escaping `../` reference, a `file://` reference,
  and a missing target — each yielding no edge and no thrown error.

## 3. The link index

- [ ] 3.1 Implement `LinkIndex` in `src/space/neighbours.ts`: lazy first build walking the tree via
  `storage.list` recursively and reading bodies via `storage.read`, storing `{ fingerprint, out }`
  per document plus inverted in-edge sets, duplicates collapsed to one entry per neighbour; verify
  against a fixture Space that the first `neighbours(path)` names the right documents both ways.
- [ ] 3.2 Add fingerprint-checked refresh on each call: unchanged documents keep cached edges,
  changed documents are re-read, additions enter and deletions leave the graph; verify with tests
  that (a) two calls over an unchanged Space read no bodies the second time (spied), (b) editing
  one fixture document moves exactly that document's edges, and (c) deleting a referenced document
  removes it from both directions on the next call.

## 4. The tool

- [ ] 4.1 Register `get_neighbours` via a `registerNeighbours` module beside offers and locks, wired
  from `createServer` in `src/server/tools.ts`: input `{ path }`, annotations read-only and
  idempotent, viewer `_meta`; text lines plus `structuredContent { path, in, out }`; verify with a
  tool-level end-to-end test that a known pair of documents answers both directions and that an
  unlinked document answers empty lists rather than an error.
- [ ] 4.2 Refuse asks for a path that is not a document in the Space with the reason stated, using
  the existing refusal wording style; verify with a tool-level test for a missing path and for a
  directory path.

## 5. Guidance and docs

- [ ] 5.1 Name `get_neighbours` in the published skill guidance text so guidance never drifts from
  the served tools; verify the guidance test suite (drift checks) stays green.
- [ ] 5.2 Add the tool line to the README's tool list and a **Neighbours** entry to GLOSSARY.md in
  house vocabulary style; verify by reading both files against the shipped tool descriptions.

## 6. Whole-suite verification

- [ ] 6.1 Run `npm run build` and the full test suite; verify everything is green, including the
  pre-existing suites named in the proposal's Impact section.

## Workflow follow-up

- Bullets below are reference information outside tracked progress.
- Review the change with the code-review workflow once implemented.
- Archive the change with the OpenSpec archive workflow after implementation lands.

# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. The editor's code block

- [x] 1.1 Compose a `code_block` node in place of the preset's, keeping `language`
  behaving exactly as before and adding `meta` (T18). Done when the preset's CodeMirror
  view, language picker and preview panel still work on a block.
- [x] 1.2 Read an info string's attributes into `meta` on parse (T16, T18). Done when a
  fence carrying an attribute parses with it present.
- [x] 1.3 Write `meta` back out on serialise (T18). Done when a render-and-serialise
  round trip leaves the attribute in the file.
- [x] 1.4 Keep `preserveSource` on for languages we do not model (T18). Done when an
  unknown language's block round-trips byte for byte.
- [ ] 1.5 Test the round trip over CRLF, a missing trailing newline, and nested ticks
  inside a four-tick fence (T13, T16). Done when all three survive unchanged.

  **Tested, and one of the three does not survive.** Nested ticks inside a four-tick
  fence round-trip exactly. A fence ending the file without a newline comes back with
  the one markdown wants, and nothing else changes. **CRLF does not survive**: milkdown's
  serialiser writes LF whatever the document held, which `test/editor.test.ts` now records
  as a known loss rather than a hope.

  That is not a reason to weaken T13's promise. It moves the obligation: a document must
  not be round-tripped through the editor to save it, because the round trip re-flows
  every line ending in the file. `add-source-editing` already requires that a write
  preserve every byte the person did not change, and this is the evidence for why that
  requirement exists. Until the write path applies the file's own endings around whatever
  changed, saving a CRLF document would change all of it.

## 2. The shell

- [x] 2.1 Show the Space as a file tree beside the document (T10). Done when choosing a
  document in the tree shows it.
- [x] 2.2 Put the document's path in the URL and open a document from it (T10). Done
  when a pasted URL opens the document it names, and a URL outside the Space is refused.
- [x] 2.3 Show one document at a time with back and forward through followed links
  (T10). Done when following a link and going back both work.
- [x] 2.4 Deal with unsaved edits before showing a second document, so only one document
  is ever dirty (T10, T11). Done when opening a second document with the first dirty is
  handled rather than silently lost.

## 3. The command bar

- [x] 3.1 Put the view/edit toggle in the bar, switching modes over the same document
  with content and position preserved (T10). Done when switching modes keeps the
  document and its place.
- [x] 3.2 Show the save state in the bar (T10, T11). Done when it reflects whether the
  document has unsaved changes.
- [ ] 3.3 Draw the validating form over the configuration file in the bar — the model is
  `ConfigForm` from `add-configuration`, which holds no state of its own (T10, T03).
  Moved here from `add-configuration` task 3.1, which asked for the drawing and the model
  together. Done when a hand edit made outside the form is what the form shows.
- [x] 3.4 Add the table-of-contents popup (T10). Done when it opens and jumping moves
  the document.
- [x] 3.5 Leave the bar without a search (T09, T10). Done when no search control exists.

## 4. The document view

- [x] 4.1 Render a document in view mode, showing a codeblock's source (T07, T10). Done
  when a document with a fence shows the fence's source.
- [x] 4.2 Say plainly when a codeblock's language has no app mapped, rather than showing
  something that looks broken (T08). Done when the block states it and names the fix.
- [ ] 4.3 Make the choice between candidates visible before anything mounts (T08). Done
  when a block with two candidates shows the pair without mounting either.
- [x] 4.4 Show what an empty Space is and how to configure it, naming languages with
  apps and servers reachable (T10, T03). Done when an empty Space and an unreachable
  server both explain themselves.

## 5. Verification

- [ ] 5.1 End to end: open a document from the tree, follow a link, go back, switch
  modes, and reload the URL (T10). Done when the same document is shown at the same
  place.

  **Partly done.** Opening from the tree, the URL naming the document, back and forward,
  and switching modes are covered by `test/shell.test.ts`. Following a link is not: the
  shell renders a document but does not yet make its links clickable, so there is nothing
  to follow. That belongs with the renderer the editor supplies.
- [ ] 5.2 Round-trip a document containing an attributed fence, an unknown language and
  CRLF endings, and diff it against itself (T13, T16, T18). Done when the only
  difference is what a person changed.

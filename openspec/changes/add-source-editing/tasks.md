# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. The write

- [x] 1.1 Write only on an explicit save in edit mode (T11). Done when saving in edit
  mode writes and nothing else does.
- [x] 1.2 Leave a change made outside edit mode unwritten at close, and warn with the
  chance to edit and save first (T11). Done when both the warning and the silence are
  observable.
- [x] 1.3 Capture the size and modification time at open and check them before writing
  (T04). Done when a document whose file changed is refused.
- [x] 1.4 Write to a temporary file and rename it into place (T04). Done when a failed
  write leaves the original untouched.
- [x] 1.5 Write only Documents; show everything else read-only (T06). Done when a
  non-document cannot be edited.

## 2. The watcher and Storage

- [x] 2.1 Recognise our own write by the fingerprint we recorded, so the watcher's echo
  is not an outside edit (T11). Done when saving produces no false outside-edit report.
- [x] 2.2 Treat a genuine outside edit as one, and refuse a refresh over unsaved edits
  (T06). Done when an outside change to a dirty document is refused and reported.
- [x] 2.3 Write through Storage and read the mount's write capability (T09, T11). Done
  when a read-only mount opens read-only with a reason.

## 3. The choice when the file moved

- [x] 3.1 Offer a whole-file choice between the person's version and the file's when a
  write is refused (T11). Done when the choice appears on refusal.
- [x] 3.2 Show both versions side by side before writing anything (T11). Done when the
  review is visible and nothing has been written.
- [x] 3.3 Write the chosen version, and keep the unsaved edits when the choice is
  dismissed (T11). Done when all three outcomes behave as specified.

## 4. Fidelity

- [x] 4.1 Preserve line endings, trailing newline, indentation and whitespace outside the
  edit (T13, T11). Done when a CRLF file and a file without a trailing newline both
  round-trip byte for byte.

  **Done for the text the person edits, by not re-serialising.** Edits are splices into the
  file's own text, so CRLF, a missing trailing newline, indentation and tabs all survive an
  edit elsewhere in the document. This is the T13 finding's consequence: milkdown's serialiser
  writes LF whatever the document held, so a document must never be round-tripped through
  the editor to save it. `test/edit.test.ts` shows CRLF, an absent trailing newline, tabs and
  ` ```d2 app=isometric ` all surviving a save.
- [x] 4.2 Use the editor's session history for undo and let it end at a reload (T11).
  Done when undo works within a session and is empty after a reload.
- [x] 4.3 Re-render mounted cards when the source changes in view mode, and not on every
  keystroke in edit mode (T11, T15). Done when both cases behave as specified.

## 5. Verification

- [x] 5.1 End to end: edit a document, save it, then edit it again while changing the
  file on disk, and save (T04, T11). Done when the second save is refused and the choice
  is offered with both versions shown.

  **Done at the write path.** `test/edit.test.ts` edits, saves, changes the file on disk, and
  finds the second save refused with `{ mine, theirs }` and nothing written until a choice is
  made; then takes the person's version and sees it on disk, or takes the file's and sees the
  edits go. The first save writes; the refused one does not.
- [x] 5.2 Diff a saved document against the original with only the intended edit
  (T13). Done when the diff shows the edit and nothing else.

  **Done, and it is the T13 finding's whole point.** A CRLF file saves back with CRLF and a
  file with no trailing newline still has none. Had the write gone through the serialiser,
  every line ending would have appeared in the diff as a change — which is the loss the
  standing decision in `openspec/MAP.md` was written to prevent.

**4.3 is done, and the two halves are one rule.** `Shell.sourceChanged` re-renders in view mode so
a diagram does not outlive its block, and does nothing in edit mode. `test/rerender.test.ts`
counts renders: three keystrokes in edit mode produce **zero** re-renders, and going back to
viewing renders again. An app torn down mid-word reads as the document fighting back.
# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. The write

- [ ] 1.1 Write only on an explicit save in edit mode (T11). Done when saving in edit
  mode writes and nothing else does.
- [ ] 1.2 Leave a change made outside edit mode unwritten at close, and warn with the
  chance to edit and save first (T11). Done when both the warning and the silence are
  observable.
- [ ] 1.3 Capture the size and modification time at open and check them before writing
  (T04). Done when a document whose file changed is refused.
- [ ] 1.4 Write to a temporary file and rename it into place (T04). Done when a failed
  write leaves the original untouched.
- [ ] 1.5 Write only Documents; show everything else read-only (T06). Done when a
  non-document cannot be edited.

## 2. The watcher and Storage

- [ ] 2.1 Recognise our own write by the fingerprint we recorded, so the watcher's echo
  is not an outside edit (T11). Done when saving produces no false outside-edit report.
- [ ] 2.2 Treat a genuine outside edit as one, and refuse a refresh over unsaved edits
  (T06). Done when an outside change to a dirty document is refused and reported.
- [ ] 2.3 Write through Storage and read the mount's write capability (T09, T11). Done
  when a read-only mount opens read-only with a reason.

## 3. The choice when the file moved

- [ ] 3.1 Offer a whole-file choice between the person's version and the file's when a
  write is refused (T11). Done when the choice appears on refusal.
- [ ] 3.2 Show both versions side by side before writing anything (T11). Done when the
  review is visible and nothing has been written.
- [ ] 3.3 Write the chosen version, and keep the unsaved edits when the choice is
  dismissed (T11). Done when all three outcomes behave as specified.

## 4. Fidelity

- [ ] 4.1 Preserve line endings, trailing newline, indentation and whitespace outside the
  edit (T13, T11). Done when a CRLF file and a file without a trailing newline both
  round-trip byte for byte.
- [ ] 4.2 Use the editor's session history for undo and let it end at a reload (T11).
  Done when undo works within a session and is empty after a reload.
- [ ] 4.3 Re-render mounted cards when the source changes in view mode, and not on every
  keystroke in edit mode (T11, T15). Done when both cases behave as specified.

## 5. Verification

- [ ] 5.1 End to end: edit a document, save it, then edit it again while changing the
  file on disk, and save (T04, T11). Done when the second save is refused and the choice
  is offered with both versions shown.
- [ ] 5.2 Diff a saved document against the original with only the intended edit
  (T13). Done when the diff shows the edit and nothing else.

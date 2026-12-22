# Proposal

## Why

Everything so far has been read-only. The moment a person can change a document and have
it land in their file, the risk changes shape: a bug stops being a wrong pixel and
becomes lost work. The write path is where care is worth the most.

## What Changes

- **A write happens when the person says save, and only in edit mode.** A change made
  outside edit mode is not written when the window closes; they are warned, with the
  chance to toggle and save first.
- **Read-check-write.** The size and modification time captured at open are checked
  before writing; the new content goes to a temporary file renamed into place, so a
  partial write is never what the person finds.
- **Our own write is recognised** by the fingerprint we recorded, so the watcher's echo
  is never mistaken for an outside edit.
- **A file that moved underneath offers a whole-file choice**, take mine or take theirs,
  shown side by side before anything is written.
- **Byte fidelity.** Line endings, the trailing newline and every other byte are left
  alone. T13 found the reference parser normalises CRLF on the way out.
- **Writes go through Storage**, which says whether the mount may be written to, so a
  read-only mount degrades the editor rather than failing at save time.

## Capabilities

### New Capabilities
- `source-editing`: when a write happens, how it is made safe, what happens when the
  file has moved, and what the editor owes the bytes it read.

### Modified Capabilities

None. `space` requires that a refresh over unsaved edits is refused; that requirement is
unchanged, and this change supplies the unsaved edits it speaks of.

## Impact

- Depends on `add-document-viewer` for the editor and on `add-space-and-storage` for the
  Storage interface and the fingerprint a read reports.
- Undo is the editor's own session history from milkdown and ProseMirror. It does not
  survive a reload, and persistent undo is a versioning system rather than an editor
  feature.
- A line-by-line merge is **out of scope**, settled in T12 as a later phase. What ships
  is the whole-file choice with review.
- Cards re-render live as the source changes in view mode, notified through the bus
  (`add-event-bus`); in edit mode a save that finds the source moved offers the choice.

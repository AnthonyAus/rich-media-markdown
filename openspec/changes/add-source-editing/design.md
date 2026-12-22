# Design

## Context

Three decisions constrain this change and one of them came from evidence rather than
argument.

- **T04** established the write as read-check-write on size and modification time, with
  a temporary file renamed into place, and that writes are never made on the person's
  behalf beyond what they caused.
- **T06** established that the Space is watched and that a refresh over unsaved edits is
  refused.
- **T13** is the evidence: the CommonMark reference implementation normalises CRLF on the
  way out. That says nothing about the way back in, and a document we have re-flowed has
  been changed however carefully its fence was parsed.

T11 settled the policy: a write happens when the person says save and only in edit mode,
undo is session-scoped, writes go through Storage, and a file that moved offers a
whole-file choice rather than a merge.

## Goals / Non-Goals

**Goals:**
- Never lose what was in the file.
- Never write something half-finished.
- Make the refusal legible when the file has moved.

**Non-Goals:**
- No merge, line by line or otherwise. T12 settled the whole-file choice for this phase.
- No persistent undo. That is a versioning system, and the Space is presumably under git.
- No automatic saving, however tempting. One rule — nothing is written unless someone has
  said save — is worth more than a cleverer one.
- No conflict resolution beyond choosing a whole file.

## Decisions

**Explicit save only.** Saving is already the moment cards re-render, which makes it a
deliberate act rather than a background hum. An autosave would also mean a diagram
redrawing while someone is still typing the sentence that feeds it.

**The temporary file is renamed, not written over.** A rename is atomic on the same
filesystem, so the person either finds their document as it was or as it is meant to be.
Writing in place means a crash halfway leaves a half-document, which is the one outcome
this change exists to prevent.

**The fingerprint is the check, and it is cheap.** Size and modification time were
already captured at open for the watcher's sake. Using them again costs nothing and
catches the case that matters: someone else's editor saved while this document was open.

**Our own write is recognised by that same fingerprint.** The watcher will report back
what we just wrote. Without recognising it, every save would look like an outside edit —
and then the refusal rule would fire against us.

**A whole-file choice rather than a merge.** A line-level merge of markdown is a real
editor feature: conflict markers, three-way state, a UI to resolve it. Putting that in
this change would bury the write path under a diff viewer. Take mine or take theirs,
shown side by side, gives the review that was asked for at a fraction of the cost.

**Storage says whether it can be written.** A caller checking the mount type would be
guessing. A mount that reports its own capability means a read-only origin degrades the
editor at open time rather than losing an hour of typing at save time.

## Risks / Trade-offs

- **Modification time is not a content hash.** A change that preserves both — same size,
  same second — would slip through. In practice this catches every real collision, and a
  content hash on every read would cost more than it protects.
- **The whole-file choice can lose work either way.** Taking the file's version discards
  edits; keeping theirs discards the file's changes. The side-by-side review is the
  mitigation, and it is why the choice is shown before anything is written rather than
  offered as a dialog afterwards.
- **Session-scoped undo will surprise anyone who expects otherwise.** Someone will reload
  and reach for undo. Saying nothing about it makes that feel like a bug, so the editor
  should not pretend the history exists.
- **Byte fidelity is only as good as the serialiser.** milkdown's serialise writes what
  its tree holds; if the tree does not hold the original bytes outside the edit, the
  promise fails there rather than in the write. T18's `preserveSource` and the round-trip
  test are what hold it.

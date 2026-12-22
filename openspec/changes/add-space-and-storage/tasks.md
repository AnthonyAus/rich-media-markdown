# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. The Space

- [x] 1.1 Start at a directory and treat it as the root, managing everything nested
  inside and nothing above (T06). Done when starting on a directory records that root,
  and starting on a path that does not exist fails with the reason.
- [x] 1.2 List a directory's entries and mark Documents by extension, defaulting to
  `.md` and `.markdown` (T06). Done when a fixture tree yields exactly its documents,
  with other files present but not marked.
- [x] 1.3 Take the document-extension list as input, so configuration can replace it
  later (T06, T03). Done when a different list changes what is marked a Document.

## 2. Containment

- [x] 2.1 Port `check_within` from FreeHand's `safepath.py`, with the attribution its
  licence requires (T06, T01). Done when the ported tests pass in Node.
- [x] 2.2 Refuse a path that resolves above the root, reported as leaving the Space
  rather than as missing (T06). Done when a `..` escape is refused with that reason.
- [x] 2.3 Refuse a symlink or reparse point on the way rather than following it,
  whichever way it points (T06). Done when a link pointing outside is refused and so is
  one pointing to a sibling inside: no link is followed, because following one means the
  answer depends on where it points today rather than on what the Space is.
- [x] 2.4 Refuse an absolute path outside the Space (T06). Done when one is refused.

## 3. Storage

- [x] 3.1 Define the Storage interface, carrying whether the mount can be written to
  (T09). Done when list, read and the capability are all reachable through it.
- [x] 3.2 Implement the filesystem mount: list, and read a document's bytes verbatim
  (T09, T13). Done when a CRLF file and a file without a trailing newline are returned
  byte for byte.
- [x] 3.3 Return the size and modification time of a read alongside its content, so a
  later write can be checked against it (T04, T09). Done when both are present on every
  read.
- [x] 3.4 Report a mount that cannot be written to, rather than letting a caller
  discover it at save time (T09). Done when a read-only mount says so when asked.

## 4. References

- [x] 4.1 Resolve a relative reference to a document inside the Space under the
  containment rule (T09). Done when a sibling reference returns that document.
- [x] 4.2 Select `index.md` when a reference names a directory, and refuse by name when
  the directory has none (T09). Done when both cases behave as specified.
- [x] 4.3 Refuse a reference that leaves the Space, saying so (T06, T09). Done when an
  escaping reference is refused with the reason.

## 5. Links and watching

- [x] 5.1 Resolve a link against its containing document and apply the containment
  rule, refusing a `file://` link wherever it points (T06). Done when a sibling link
  opens, an escaping link is refused, and a `file://` link is refused.
- [x] 5.2 Watch the Space and report a change to a document that holds no unsaved edits
  (T06). Done when editing a file on disk is reported for the clean document.
- [x] 5.3 Refuse a refresh over a document holding unsaved edits and report why (T06,
  T11). Done when the dirty case keeps the edits and reports the refusal.

## 6. The server

- [x] 6.1 Expose listing documents and reading one as tools, both through Storage
  (T09). Done when both return what the filesystem holds.
- [x] 6.2 Expose resolving a relative reference as a tool applying the same rule as a
  link (T09). Done when a directory reference returns its `index.md`.
- [x] 6.3 Verify the tool surface contains no write tool and no search tool (T09). Done
  when listing the tools shows only what is specified.

## 7. Verification

- [x] 7.1 End to end: start at a fixture Space, list it, read a document, resolve a
  reference and a directory reference, then attempt an escape by `..`, by symlink and
  by absolute path (T06, T09, T13). Done when every refusal names its cause and every
  read is byte-faithful.

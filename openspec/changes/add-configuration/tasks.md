# Tasks

Each task names the ticket that settled it. A task is done when its behaviour is
observable, not when the code exists.

## 1. Reading configuration

- [x] 1.1 Read the person-level file from the user's configuration directory and the
  Space-level file from the Space root, treating a missing file as empty (T03). Done
  when both cases start cleanly.
- [x] 1.2 Merge the two with the Space winning on conflict (T03). Done when a key named
  in both resolves to the Space's value.
- [x] 1.3 Run with no servers and no mappings when neither file exists, reporting what
  that means (T03). Done when the application starts and says so.
- [x] 1.4 Reject a secret in the Space-level file, naming where it belongs (T03). Done
  when one is refused with the person-level path named.

## 2. Servers and candidates

- [x] 2.1 Parse a server entry naming a command, with arguments, environment and working
  directory (T03). Done when the entry launches as written.
- [x] 2.2 Parse a server entry naming a URL (T03). Done when it connects rather than
  launches.
- [x] 2.3 Parse a candidate as a resource URI plus its server, and reject one written as
  a tool (T03). Done when the malformed case is refused with the reason.
- [x] 2.4 Offer candidates in the order written, with the first as the fallback when
  nothing is chosen (T03). Done when both are observable in the chooser's list.

## 3. The form and the faults

- [ ] 3.1 Draw a validating form over the file with no state of its own, so a hand edit
  is what the form shows (T03). Done when editing the file outside the form changes what
  the form displays.

  **Half done, and the half that is not is not ours.** The stateless model is built and
  tested: `ConfigForm.show()` re-reads on every call and holds nothing, so a hand edit is
  what it displays. *Drawing* it needs the shell, which the cut put in
  `add-document-viewer` — so this task straddles two changes and should be re-cut rather
  than signed off here. The viewer owes the bar's "way into configuration" this model.

  **Found while building it:** the form first wrote the *merged* servers into the
  Space-level file, copying the person's server definitions and their environment into a
  file that may be committed beside the documents. The Space file now owns mappings
  alone. T03's split turned out to be load-bearing in a way the decision did not say.
- [x] 3.2 Write back through the same read-check-write path a document uses, so a form
  save cannot clobber a hand edit made mid-session (T04, T03). Done when a concurrent
  edit is refused rather than overwritten.
- [x] 3.3 Report a fault against the codeblocks that need it, naming the cause and the
  fix (T03). Done when an unreachable server faults only the blocks needing it and the
  rest of the document renders.
- [x] 3.4 Leave blocks whose languages are unaffected untouched by a malformed mapping
  (T03). Done when one bad candidate faults one language.

## 4. Verification

- [x] 4.1 End to end: configure two servers and two candidates for one language, open a
  document with a block of that language, then break each file in turn (T03). Done when
  every fault is reported against the block that needed it and no document fails to
  render.

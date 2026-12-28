# Tasks

This change came from the person directly rather than a wayfinder ticket, so no ticket names each
task; each one instead names what settles it — a requirement in `specs/editing-surfaces/spec.md` or
the decision in `design.md` that answers it. A task is done when its behaviour is observable, not
when the code exists.

## 1. Vocabulary and state

- [x] 1.1 Settle the vocabulary in `GLOSSARY.md`: **Editing Surface**, **Rich Surface** and
  **Verbatim Surface**, with the reasons "source mode" and `source-editing` are not reused. Done
  when reading `GLOSSARY.md` yields all three and no existing entry calls Edit Mode by another of
  these words. If the person prefers different words, they are settled here before anything else
  ships — nothing structural depends on them.
- [x] 1.2 Add surface state beside `Mode` in the shell (`Surface = "rich" | "verbatim"`), defaulting
  to rich and remembered per document within the session, never written to the Space or to
  configuration. Done when `test/editing-surfaces.test.ts` shows a document re-entering edit mode on
  the surface last used, and a first-time document on the rich surface.
- [x] 1.3 Put the toggle on the command bar, visible only in Edit Mode, named for what a click will
  do and carrying `data-surface`. Done when `test/command-bar.test.ts` finds the control while
  editing and does not find it in View.
- [ ] 1.4 Add the icon pair to `src/shell/icons.ts` and the monospace pane styling to
  `src/ui/viewer.html`. Done when the control draws in both states and the bar's edit-mode styling
  still holds (visible check in a host).

## 2. The verbatim surface

- [x] 2.1 Build the surface as our own editable field over the document's text: load, read back,
  focus, and report typing to the shell. No new dependency. Done when typing into it changes the
  text the shell holds and takes nothing from `package.json`.
- [x] 2.2 Give the field a read-only state that refuses typing and carries a reason beside it.
  Done when making it read-only leaves it untyped-into and named as read-only. **The wiring waits**: no
  writability signal reaches the shell today — `Storage.writable` lives server-side and `HostStorage`
  answers `writable = true` — so connecting it is a separate piece of work, listed below. Done when opening a read-only mount shows the
  reason without a failed save.
- [x] 2.3 Keep the keyboard out of the surrounding chrome: global handlers in the shell (Escape,
  right-click concept menu, placement modes) do not act on keystrokes made inside the field. Done
  when a test types Escape and right-clicks inside the field and the document is untouched.
- [x] 2.4 Remember the caret offset and scroll position this surface last had for the document, and
  restore them on return, defaulting to the start. Done when switching away and back lands the caret
  where it was put. Both surfaces are proved in `test/editing-surfaces.test.ts`: the field returns to
  character five, and the rendered side to the same characters mid-word in a rebuilt pane.

## 3. Crossing between the surfaces

- [ ] 3.1 Hand the text from the rich surface to the verbatim one through the existing splice path,
  so blocks the edit did not touch keep their bytes (design decision 2). Done when an edited
  paragraph arrives in the verbatim surface with its new words.
- [x] 3.2 Skip the splice entirely when the rich surface reports no change since it loaded, so a
  crossing cannot normalise a file (design decision 3). Done when a CRLF document with no trailing
  newline survives a crossing in both directions byte for byte, asserted in
  `test/round-trip.test.ts`.
- [x] 3.3 Re-parse the text into the rich surface on the way back and recompute the preserved-source
  layout from it, so a later save splices against the text now on screen. Done when editing after a
  crossing writes back every byte outside the edited region.
- [x] 3.4 Keep text the rich surface cannot represent: it stays in the document and a later save
  writes it unchanged. Done when pasted raw HTML or front matter survives a crossing and a save.
- [x] 3.5 Make a crossing itself never mark the document dirty, while typing on either surface does.
  Done when switching with nothing typed leaves Save unavailable, and typing in the verbatim surface
  enables it.

## 4. Saving from the verbatim surface

- [x] 4.1 Save writes exactly the text the verbatim surface shows, through the same
  read-check-write and fingerprint rule already in place. Done when a captured `deps.save` receives
  the shown bytes unchanged, including line endings and a missing trailing newline.
- [x] 4.2 Leave the staleness refusal and the take-mine-or-theirs choice working from the verbatim
  surface as they do from the rich one. Done when a file moved underneath is refused on a save made
  from there, with both versions offered.

## 5. Undo

- [x] 5.1 Give each surface its own history of previous texts, dropped when Edit Mode ends. Done
  when undo restores the previous text on that surface alone and survives nothing across a reload.
- [x] 5.2 Refuse to reach across a switch, and say so when a surface has nothing behind it. Done
  when undo after a crossing changes nothing and the reason is stated rather than silent.

## 6. Cards and comments

- [x] 6.1 Build no card wrapper while the verbatim surface shows, so nothing mounts over a fence
  there. Done when a document whose fences have apps shows them as text with no frame served.
- [x] 6.2 Rebuild cards through the existing render-and-mount path on return to the rich surface,
  releasing no grant and duplicating none. Done when returning mounts the cards again and
  `_unmount_codeblock_app` is not called by a crossing.
- [x] 6.3 Keep Codeblock Meta editable as ordinary text on the verbatim surface. Done when an
  attribute typed into an info string is present after saving and still present when the rich
  surface shows the document.
- [x] 6.4 Say plainly that a comment needs the rendered surface when the affordance is caused from Proved in `test/editing-surfaces.test.ts`: a thread placed while reading stands through crossings in both directions with its quoted words intact, and arming from the field arms nothing and says why.
  the verbatim one, arm nothing, and leave existing threads alone. Done when the notice appears and
  a thread set before a crossing is still there afterwards.

## 7. Published guidance

- [x] 7.1 Add the two surfaces to the "Editing" section of `SKILL_BODY`, keeping the rule that the
  guidance names only things that exist. Done when `test/skill.test.ts` passes with the updated
  manifest digests.

## 8. Integration

- [x] 8.1 Run `npm run typecheck` and `npm test` clean, with the new `test/editing-surfaces.test.ts`
  covering each requirement in `specs/editing-surfaces/spec.md` by name.
- [ ] 8.2 Check in a real host: open a document holding mounted cards and an info-string attribute,
  cross both ways, edit on both surfaces, save, and confirm the file's diff shows only what was
  changed. Record what was seen in the change's notes.

  **The walk, step by step.** FreeHand runs `dist/cli.js`, and the View it loads is
  `dist/ui/viewer.html` read from disk, so a rebuild is all it takes — no re-registration. What to
  look at, and which unfinished task each step answers:

  1. Open a document in View. The bar holds eleven controls and no surface toggle — **(1.4)**.
  2. Press Edit. The toggle appears beside Save and Abort, named *"Show the document's own text"*,
     with the angle-bracket mark; the formatting palette is showing. Fences are source, and no card
     has mounted while editing — **(6.1, as amended)**.
  3. Press the toggle. The document becomes its own text in monospace filling the pane, the caret is
     red, and the palette is gone — **(1.4)**.
  4. Type a character, then press the toggle again. Back on the rich surface with those words in the
     paragraph, the palette returned, and the document marked unsaved — **(3.1)**.
  5. Put the caret mid-paragraph on the verbatim surface, cross away and back: the caret returns to
     where it was put, not to the top of the file — **(2.4, the half jsdom cannot prove)**.
  6. Arm *Add a comment* from the verbatim surface: it says a comment needs the rendered document
     and arms nothing; a thread opened before the crossing is still standing — **(6.4)**.
  7. Save. `git diff` in the Space shows only the words changed — no re-flowed lines, no endings
     converted, no newline added to a file that had none — **(4.1 in a frame rather than in jsdom)**.
  8. Leave Edit Mode on a document whose fences have apps: the cards mount there and nowhere else,
     and nothing was released or mounted twice by the crossings above — **(6.2)**.
- [x] 8.3 Name the seam for `add-vim-keys`: its keystroke controller must ask which surface has the
  keyboard before acting. Done when the check point exists and is referenced from that change's
  tasks, whoever lands second wires it. The check point is `Shell.currentSurface`, and the reference
  is written under `add-vim-keys`' workflow follow-up.

## 9. Line endings, answered by decision mid-flight

The proposal promised CRLF documents survive; building it found they did not get that far. Fixed
here rather than filed, by the person's decision.

- [x] 9.1 A document whose lines end `\r\n` renders instead of hanging. Done when
  `test/crlf-documents.test.ts` renders headings, lists and fences from such a file. **What was
  wrong:** `.` never matches a carriage return, so `# Heading\r` matched neither the heading pattern
  nor the blank-line test, and the paragraph branch pushed nothing without moving past the line — a
  loop that filled the heap and killed the process. Every pass now moves at least one line.
- [x] 9.2 Front matter is read in a Windows-written file. Done when the closing fence is recognised
  and the block's offsets still point at the file's own bytes. Its closing fence was `---\r`, which
  is not `---`.
- [x] 9.3 An editable field folds `\r\n` into `\n`, because every browser does. Done when a save
  from the verbatim surface writes the document's endings back the way it wrote them, and a document
  that mixes them is told so when it is opened here rather than at the moment of saving.

### Found during the walk, and fixed here

- **A refusal that erased itself.** Entering Edit on a document another holder owns was answered by
  `showNotice` writing into the pane and then `setMode("view")`, which re-renders that very pane — so
  the reason appeared and vanished inside one frame, reading as a flash rather than an answer. The
  three paths that refuse an edit (held elsewhere, editor failed to start, document cannot be edited)
  now leave first and speak second. The regression test in `test/editing-surfaces.test.ts` fails
  without the reordering, having been checked against the unfixed source rather than assumed.

## Workflow follow-up

- **Wire the read-only mount to the field.** Deferred by decision: nothing tells the shell a mount
  cannot be written, so it needs a capability of its own — an optional `ShellDeps` answer wired from
  `Storage.writable` and from `HostStorage`, which answers `true` today. Until then a read-only
  mount shows up as a refused save, which is what it always did.
- **Check it in a real host.** The icon pair, the pane styling and a document holding mounted cards
  crossed both ways need eyes in FreeHand rather than in jsdom; task 8.2 is that walk.
- Archive the change once its specs and design are reviewed and the tasks are complete.
- Update `openspec/MAP.md` if the surface vocabulary settles something the map records.

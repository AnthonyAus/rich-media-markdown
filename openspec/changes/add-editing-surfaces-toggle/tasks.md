# Tasks

This change came from the person directly rather than a wayfinder ticket, so no ticket names each
task; each one instead names what settles it — a requirement in `specs/editing-surfaces/spec.md` or
the decision in `design.md` that answers it. A task is done when its behaviour is observable, not
when the code exists.

## 1. Vocabulary and state

- [ ] 1.1 Settle the vocabulary in `GLOSSARY.md`: **Editing Surface**, **Rich Surface** and
  **Verbatim Surface**, with the reasons "source mode" and `source-editing` are not reused. Done
  when reading `GLOSSARY.md` yields all three and no existing entry calls Edit Mode by another of
  these words. If the person prefers different words, they are settled here before anything else
  ships — nothing structural depends on them.
- [ ] 1.2 Add surface state beside `Mode` in the shell (`Surface = "rich" | "verbatim"`), defaulting
  to rich and remembered per document within the session, never written to the Space or to
  configuration. Done when `test/editing-surfaces.test.ts` shows a document re-entering edit mode on
  the surface last used, and a first-time document on the rich surface.
- [ ] 1.3 Put the toggle on the command bar, visible only in Edit Mode, named for what a click will
  do and carrying `data-surface`. Done when `test/command-bar.test.ts` finds the control while
  editing and does not find it in View.
- [ ] 1.4 Add the icon pair to `src/shell/icons.ts` and the monospace pane styling to
  `src/ui/viewer.html`. Done when the control draws in both states and the bar's edit-mode styling
  still holds (visible check in a host).

## 2. The verbatim surface

- [ ] 2.1 Build the surface as our own editable field over the document's text: load, read back,
  focus, and report typing to the shell. No new dependency. Done when typing into it changes the
  text the shell holds and takes nothing from `package.json`.
- [ ] 2.2 Honour a read-only mount before any edit is attempted: the field is not editable and says
  why, matching how the rich surface already degrades. Done when opening a read-only mount shows the
  reason without a failed save.
- [ ] 2.3 Keep the keyboard out of the surrounding chrome: global handlers in the shell (Escape,
  right-click concept menu, placement modes) do not act on keystrokes made inside the field. Done
  when a test types Escape and right-clicks inside the field and the document is untouched.
- [ ] 2.4 Remember the caret offset and scroll position this surface last had for the document, and
  restore them on return, defaulting to the start. Done when switching away and back lands the caret
  where it was put.

## 3. Crossing between the surfaces

- [ ] 3.1 Hand the text from the rich surface to the verbatim one through the existing splice path,
  so blocks the edit did not touch keep their bytes (design decision 2). Done when an edited
  paragraph arrives in the verbatim surface with its new words.
- [ ] 3.2 Skip the splice entirely when the rich surface reports no change since it loaded, so a
  crossing cannot normalise a file (design decision 3). Done when a CRLF document with no trailing
  newline survives a crossing in both directions byte for byte, asserted in
  `test/round-trip.test.ts`.
- [ ] 3.3 Re-parse the text into the rich surface on the way back and recompute the preserved-source
  layout from it, so a later save splices against the text now on screen. Done when editing after a
  crossing writes back every byte outside the edited region.
- [ ] 3.4 Keep text the rich surface cannot represent: it stays in the document and a later save
  writes it unchanged. Done when pasted raw HTML or front matter survives a crossing and a save.
- [ ] 3.5 Make a crossing itself never mark the document dirty, while typing on either surface does.
  Done when switching with nothing typed leaves Save unavailable, and typing in the verbatim surface
  enables it.

## 4. Saving from the verbatim surface

- [ ] 4.1 Save writes exactly the text the verbatim surface shows, through the same
  read-check-write and fingerprint rule already in place. Done when a captured `deps.save` receives
  the shown bytes unchanged, including line endings and a missing trailing newline.
- [ ] 4.2 Leave the staleness refusal and the take-mine-or-theirs choice working from the verbatim
  surface as they do from the rich one. Done when a file moved underneath is refused on a save made
  from there, with both versions offered.

## 5. Undo

- [ ] 5.1 Give each surface its own history of previous texts, dropped when Edit Mode ends. Done
  when undo restores the previous text on that surface alone and survives nothing across a reload.
- [ ] 5.2 Refuse to reach across a switch, and say so when a surface has nothing behind it. Done
  when undo after a crossing changes nothing and the reason is stated rather than silent.

## 6. Cards and comments

- [ ] 6.1 Build no card wrapper while the verbatim surface shows, so nothing mounts over a fence
  there. Done when a document whose fences have apps shows them as text with no frame served.
- [ ] 6.2 Rebuild cards through the existing render-and-mount path on return to the rich surface,
  releasing no grant and duplicating none. Done when returning mounts the cards again and
  `unmount_codeblock_app` is not called by a crossing.
- [ ] 6.3 Keep Codeblock Meta editable as ordinary text on the verbatim surface. Done when an
  attribute typed into an info string is present after saving and still present when the rich
  surface shows the document.
- [ ] 6.4 Say plainly that a comment needs the rendered surface when the affordance is caused from
  the verbatim one, arm nothing, and leave existing threads alone. Done when the notice appears and
  a thread set before a crossing is still there afterwards.

## 7. Published guidance

- [ ] 7.1 Add the two surfaces to the "Editing" section of `SKILL_BODY`, keeping the rule that the
  guidance names only things that exist. Done when `test/skill.test.ts` passes with the updated
  manifest digests.

## 8. Integration

- [ ] 8.1 Run `npm run typecheck` and `npm test` clean, with the new `test/editing-surfaces.test.ts`
  covering each requirement in `specs/editing-surfaces/spec.md` by name.
- [ ] 8.2 Check in a real host: open a document holding mounted cards and an info-string attribute,
  cross both ways, edit on both surfaces, save, and confirm the file's diff shows only what was
  changed. Record what was seen in the change's notes.
- [ ] 8.3 Name the seam for `add-vim-keys`: its keystroke controller must ask which surface has the
  keyboard before acting. Done when the check point exists and is referenced from that change's
  tasks, whoever lands second wires it.

## Workflow follow-up

- Archive the change once its specs and design are reviewed and the tasks are complete.
- Update `openspec/MAP.md` if the surface vocabulary settles something the map records.

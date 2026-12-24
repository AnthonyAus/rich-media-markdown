# Spec Delta

## Purpose

Edit Mode has two ways of showing and changing a Document: the **Rich Surface**, which shows the
document as what it means, and the **Verbatim Surface**, which shows the document's own text. This
capability is what crossing between them owes a person — their words, their mark on the disk, their
undo, and the cards standing over the fences.

## ADDED Requirements

### Requirement: Edit Mode has two surfaces

While in Edit Mode a Document SHALL be editable through two surfaces: the Rich Surface, which shows
the document as rendered meaning, and the Verbatim Surface, which shows the document's own text.
The active surface SHALL be chosen from the command bar and the surface on screen SHALL be
identifiable as such.

#### Scenario: Choosing the verbatim surface

- **WHEN** a document is being edited and the other surface is chosen
- **THEN** the document's own text is shown and can be typed into

#### Scenario: Returning to the rich surface

- **WHEN** the rich surface is chosen again
- **THEN** the document is shown as rendered meaning and can be typed into

#### Scenario: Outside edit mode there is nothing to choose between

- **WHEN** the application is not in Edit Mode
- **THEN** no surface is offered, because the document cannot be changed either way

### Requirement: A document opens on the surface used last

Within one session a document entered into Edit Mode SHALL show the surface last used for it, and
SHALL show the Rich Surface when no surface has been used yet. The choice SHALL NOT be written into
the Space or into configuration.

#### Scenario: Re-entering edit mode

- **WHEN** a document was last edited through the Verbatim Surface and Edit Mode is left and re-entered
- **THEN** the Verbatim Surface is what shows

#### Scenario: A document never edited this session

- **WHEN** Edit Mode is entered on a document no surface has yet been used on
- **THEN** the Rich Surface shows

### Requirement: Crossing between surfaces keeps every word

Switching surface SHALL NOT lose or rewrite what the person has typed. Leaving the Rich Surface
carries the text a save there would write; entering it parses the document's text as it stands. Any
part of the document the rich surface cannot represent SHALL keep its own text and be written back
unchanged by a later save, rather than being dropped.

#### Scenario: An edit survives the crossing

- **WHEN** a paragraph is edited in the Rich Surface and the Verbatim Surface is chosen
- **THEN** that paragraph's new words are in the text shown

#### Scenario: Untouched bytes survive the crossing

- **WHEN** a document holding CRLF endings, or no trailing newline, is switched between surfaces
- **THEN** the bytes outside the edited region are unchanged

#### Scenario: Markdown the rich surface cannot hold

- **WHEN** text holding something the rich surface cannot represent is switched to that surface
- **THEN** the rest of the document is editable and that text is still what a save writes

### Requirement: Choosing a surface is not an edit

Switching surface SHALL NOT by itself mark the document as changed. Dirty marking on either surface
SHALL be the same marking: a change on either marks the document, and the warning about unsaved
work is the same warning.

#### Scenario: Switching with nothing typed

- **WHEN** the surface is switched and nothing has been typed
- **THEN** the document is not marked as changed and Save stays unavailable

#### Scenario: Typing on the verbatim surface

- **WHEN** a character is typed into the Verbatim Surface
- **THEN** the document is marked as changed and Save offers to write it

### Requirement: A save from the verbatim surface writes what it shows

A save made while the Verbatim Surface is showing SHALL write the document's own text exactly as it
is shown. Nothing SHALL be re-serialised on the way out.

#### Scenario: Saving verbatim text

- **WHEN** a save is caused while the Verbatim Surface is showing
- **THEN** the file receives exactly the text on screen, byte for byte

#### Scenario: Line endings are the file's own

- **WHEN** a document with CRLF endings is edited verbatim and saved
- **THEN** its line endings are unchanged, and no trailing newline is added to a file that had none

### Requirement: Undo belongs to one surface

Undo SHALL be each surface's own history within the session and SHALL NOT reach across a switch into
the other surface's work. The limit SHALL be discoverable rather than silent: a surface with nothing
to undo SHALL say so.

#### Scenario: Undoing after a switch

- **WHEN** the surface is switched away and back and undo is asked for in the surface returned to
- **THEN** nothing from the other surface's history is restored

#### Scenario: Undo with nothing behind it

- **WHEN** undo is asked for and the surface has no history
- **THEN** the document is unchanged and that is said, not presented as a failed edit

### Requirement: No app mounts while a document is being edited

A Codeblock SHALL show its source while a Document is being edited, on either surface, and SHALL
NOT carry a mounted Codeblock App there: mounting belongs to the rendered Document. Neither surface
shall tear down or duplicate a grant belonging to a card, because switching surfaces is not a
reason to give up an app that is running elsewhere. A Codeblock Meta SHALL remain editable as
ordinary text on the Verbatim Surface.

#### Scenario: A fenced block with an app mapped

- **WHEN** a codeblock whose language has a candidate app is shown while the document is edited
- **THEN** its ticks, info string and body appear as source, and no frame is served

#### Scenario: Editing the preference by hand

- **WHEN** an attribute is typed into a codeblock's info string on the Verbatim Surface
- **THEN** it is there when the document is saved, and still there when the document is shown
  rendered

#### Scenario: Crossing between surfaces

- **WHEN** the surface is switched while editing
- **THEN** no app is released and none is mounted twice

#### Scenario: Back to the rendered document

- **WHEN** Edit Mode is left and the document is shown rendered
- **THEN** cards mount over their fences under the rules that already govern mounting

### Requirement: The edit mark belongs to edit mode, not to a surface

The mark that says a Document is being edited SHALL be taken when Edit Mode is entered and released
when it is left. Switching surface SHALL keep it, and SHALL NOT be able to release it.

#### Scenario: Switching while marked

- **WHEN** the surface is switched while a document is under edit
- **THEN** the document remains marked, and another editor is still refused

#### Scenario: Leaving edit mode

- **WHEN** Edit Mode is left from whichever surface was showing
- **THEN** the mark is released once

### Requirement: A switch hands over the keyboard

After a switch the surface just chosen SHALL hold the keyboard, so that typing goes into the
document and nowhere else.

#### Scenario: Typing immediately after switching

- **WHEN** the surface is switched and characters are typed
- **THEN** those characters arrive in the document rather than in the command bar or the tree

### Requirement: Comments belong to the rendered surface

A comment is placed on rendered content, so while the Verbatim Surface is showing the comment
affordance SHALL say plainly that a comment needs the rendered surface and SHALL arm nothing. Threads
already on the document SHALL be untouched by a switch of surface.

#### Scenario: Arming a comment from the verbatim surface

- **WHEN** the comment affordance is caused while the Verbatim Surface is showing
- **THEN** nothing is armed and the reason is said

#### Scenario: Arming one again on the rich surface

- **WHEN** the Rich Surface is chosen and the comment affordance is caused
- **THEN** placement arms as it does today

#### Scenario: Threads are not disturbed by a crossing

- **WHEN** a document with an existing comment thread is switched between surfaces
- **THEN** the thread is still there when the document is shown rendered again

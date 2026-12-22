# source-editing Specification

## Purpose

Source editing is the write path: when a document is written back, how that write is made
safe, and what happens when the file underneath has moved.

## Requirements

### Requirement: A write happens when the person says save, and only in edit mode

The application SHALL write a document only when the person causes a save, and only while
in edit mode. A change made outside edit mode SHALL NOT be written when the window
closes; the person SHALL be warned, with the chance to enter edit mode and save first.

#### Scenario: Saving in edit mode

- **WHEN** the person saves in edit mode
- **THEN** the document is written

#### Scenario: A change made outside edit mode

- **WHEN** a change was made outside edit mode and the window closes
- **THEN** nothing is written and the person is warned, offered the chance to edit and
  save first

#### Scenario: Closing with nothing unsaved

- **WHEN** the window closes with no unsaved changes
- **THEN** no warning is given

### Requirement: A write is a read-check-write into a temporary file

Before writing, the application SHALL check the document against the size and
modification time captured when it was read. New content SHALL be written to a temporary
file and renamed into place, so that a partial write is never what the person finds.

#### Scenario: The file is unchanged

- **WHEN** the size and modification time still match what was captured
- **THEN** the write proceeds

#### Scenario: The file moved underneath

- **WHEN** either has changed since the document was read
- **THEN** the write is refused and the document is refreshed rather than overwritten

#### Scenario: A write fails midway

- **WHEN** writing the temporary file fails
- **THEN** the original file is untouched

### Requirement: Only Documents are written

Only a Document SHALL be written. Anything else inside the Space SHALL be served but not
edited.

#### Scenario: A non-document file

- **WHEN** a file that is not a Document is opened
- **THEN** it is shown but cannot be edited or saved

### Requirement: Our own write is not mistaken for an outside one

The application SHALL recognise a change it made itself, using the fingerprint recorded
when it wrote, and SHALL NOT treat that change as an outside edit.

#### Scenario: The watcher echoes our write

- **WHEN** the Space is watched and our own write is reported back
- **THEN** it is ignored as our own

#### Scenario: A genuine outside edit

- **WHEN** a change arrives that is not ours
- **THEN** it is treated as an outside edit

### Requirement: A file that moved offers a reviewed choice

When a write is refused because the file has moved underneath unsaved edits, the
application SHALL offer a whole-file choice between the person's version and the file's,
shown side by side, and SHALL write nothing until the person has chosen.

#### Scenario: The person keeps their version

- **WHEN** the choice is made in favour of their edits
- **THEN** their version is written

#### Scenario: The person takes the file's version

- **WHEN** the choice is made in favour of the file
- **THEN** their edits are discarded and the file stands as it is

#### Scenario: Nothing is chosen

- **WHEN** the choice is dismissed
- **THEN** the unsaved edits are kept and nothing is written

### Requirement: Undo is the editor's session history

Undo SHALL be the editor's own history within the session and SHALL NOT survive a reload.

#### Scenario: Undoing after a reload

- **WHEN** a document is reloaded
- **THEN** its history is empty, and this is not reported as a fault

### Requirement: Writes go through Storage and honour what it says

Writes SHALL go through the Storage interface. When the current mount reports that it
cannot be written to, editing SHALL degrade to read-only with the reason stated, rather
than failing at the moment of saving.

#### Scenario: A writable mount

- **WHEN** the mount reports it can be written to
- **THEN** saving works

#### Scenario: A read-only mount

- **WHEN** the mount reports it cannot
- **THEN** the editor is read-only and says why, before any edit is attempted

### Requirement: Every other byte is preserved

Writing SHALL preserve every byte the person did not change: line endings, the trailing
newline, indentation and whitespace outside the edit.

#### Scenario: A CRLF file

- **WHEN** a file with CRLF endings is edited and saved
- **THEN** its line endings are unchanged

#### Scenario: A file with no trailing newline

- **WHEN** a file without a trailing newline is edited and saved
- **THEN** no trailing newline is added

### Requirement: Cards follow the source

In view mode a mounted card SHALL re-render as the source changes, notified through the
event bus. In edit mode a card SHALL NOT re-render on every keystroke.

#### Scenario: The source changes in view mode

- **WHEN** a document's source changes while in view mode
- **THEN** the cards over it re-render

#### Scenario: Typing in edit mode

- **WHEN** the person types in edit mode
- **THEN** mounted cards are not re-rendered until a save

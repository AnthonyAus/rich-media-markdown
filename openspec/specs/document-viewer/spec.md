# document-viewer Specification

## Purpose

The document viewer is the shell a person reads a Space through: one document at a
time, reachable by link, with the file's own claims about itself left intact.

## Requirements

### Requirement: A document is reached from a tree and by URL

The application SHALL present the Space as a file tree beside the document, and SHALL
put the document's path in the URL so that it can be linked and bookmarked.

#### Scenario: Opening from the tree

- **WHEN** a document is chosen in the tree
- **THEN** it is shown and the URL names it

#### Scenario: Opening a URL

- **WHEN** a URL naming a document in the Space is opened
- **THEN** that document is shown

#### Scenario: A URL naming something outside the Space

- **WHEN** a URL names a path outside the Space
- **THEN** it is refused under the Space's containment rule

### Requirement: One document at a time, with history

The application SHALL show one document at a time and SHALL offer back and forward
through the documents followed.

#### Scenario: Following a link

- **WHEN** a link inside a document is followed
- **THEN** the new document is shown and back returns to the first

#### Scenario: Only one document is dirty

- **WHEN** a second document is opened while the first holds unsaved edits
- **THEN** the unsaved edits are dealt with before the second is shown, so that only one
  document is ever open with unsaved work

### Requirement: The command bar holds five things and no search

The command bar SHALL hold the view/edit toggle, the save state, the way into
configuration, a table-of-contents popup, and the comment affordance. It SHALL NOT hold
a search.

#### Scenario: The bar is shown

- **WHEN** a document is open
- **THEN** those five are reachable from the bar

#### Scenario: Searching the Space

- **WHEN** a person wants to search the Space
- **THEN** they use the tools and skills that operate on the Storage, not this bar

### Requirement: View and edit are modes over one document

The viewer and the editor SHALL be modes over the same document rather than separate
screens, switched from the command bar.

#### Scenario: Switching mode

- **WHEN** the mode is switched
- **THEN** the same document is shown, with the same content and the same position

### Requirement: A codeblock shows its source until an app is mounted

In view mode a codeblock SHALL show its source. An app SHALL mount over it only when
one is available and the person has caused the mount.

#### Scenario: A block with no app mapped

- **WHEN** a codeblock's language has no candidate
- **THEN** its source is shown, and the block says plainly that no app is mapped rather
  than looking broken

#### Scenario: A block before mounting

- **WHEN** a codeblock has candidates and nothing has been mounted
- **THEN** its source is readable, and the choice between candidates is visible

### Requirement: The info string survives the document

The editor SHALL preserve everything in a codeblock's info string — the language and
every attribute after it — through rendering, editing and serialising. A document read
in and written back out SHALL differ from itself only where the person changed it.

#### Scenario: An attribute in the info string

- **WHEN** a codeblock whose info string carries an attribute is rendered and
  serialised
- **THEN** the attribute is still there

#### Scenario: A block we do not model

- **WHEN** a codeblock's language is unknown to us
- **THEN** its source is preserved exactly, with its original text kept alongside

#### Scenario: Line endings and the trailing newline

- **WHEN** a document with CRLF endings, or without a trailing newline, is read and
  written back
- **THEN** those are unchanged

### Requirement: An empty Space says what it is

When the Space holds no documents, the application SHALL say what the Space is and how
to configure it, including which languages have apps and which servers are reachable.

#### Scenario: A Space with no documents

- **WHEN** the Space is empty
- **THEN** the screen explains the Space and how to configure it, rather than being
  blank

#### Scenario: A Space with no servers reachable

- **WHEN** no server is reachable
- **THEN** that is stated, and the languages that would have had apps are named

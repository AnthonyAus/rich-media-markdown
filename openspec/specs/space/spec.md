# space Specification

## Purpose

The Space is the bounded tree of documents this application serves. It decides what
is inside, what counts as a document, and what happens when the files underneath move.

## Requirements

### Requirement: The Space is the directory the application is started at

The application SHALL treat the directory named when it starts as the root of its
Space, SHALL manage every directory nested inside that root, and SHALL manage nothing
above it.

#### Scenario: A file inside the root

- **WHEN** a document is asked for at a path nested inside the root
- **THEN** it is served

#### Scenario: A file above the root

- **WHEN** a path resolves to something above the root
- **THEN** it is refused, and the refusal says the path left the Space rather than
  that the file was missing

### Requirement: Documents are files with a document extension

The application SHALL treat files whose extension is in the document list as
Documents. The list SHALL default to `.md` and `.markdown` and SHALL be overridable in
configuration. Only Documents are editable; anything else inside the Space may still be
served as an asset.

#### Scenario: The default list

- **WHEN** a file ending `.md` or `.markdown` is listed
- **THEN** it appears as a Document

#### Scenario: The list is overridden

- **WHEN** configuration names a different set of extensions
- **THEN** those decide what is a Document and the defaults no longer apply

### Requirement: A path is resolved and contained before anything is read

The application SHALL resolve every path against the Space root and SHALL confirm the
result lies within it before reading. Resolution SHALL follow no symlink and no reparse
point on the way, and SHALL refuse a path that leaves the Space even when the link
target would have been inside.

#### Scenario: A relative escape

- **WHEN** a path contains `..` above the root
- **THEN** it is refused

#### Scenario: A symlink pointing outside

- **WHEN** a symlink inside the Space points at a file outside it
- **THEN** the link is not followed and the target is refused

#### Scenario: An absolute path outside

- **WHEN** an absolute path outside the Space is asked for
- **THEN** it is refused

### Requirement: Links navigate inside the Space and are refused outside

Following a link SHALL resolve it against the containing document and apply the same
containment rule. A `file://` link SHALL be refused outright.

#### Scenario: A link to a sibling document

- **WHEN** a document links to a relative path inside the Space
- **THEN** the link opens that document

#### Scenario: A link escaping the Space

- **WHEN** a document links outside the Space
- **THEN** the link is refused and the person is told why

#### Scenario: A file URL

- **WHEN** a document links with a `file://` URL
- **THEN** it is refused regardless of where it points

### Requirement: The Space is watched

The application SHALL watch the Space for changes to Documents. A change SHALL refresh
a Document that holds no unsaved edits. A refresh over a Document holding unsaved edits
SHALL be refused and the person SHALL be told that the file changed underneath them.

#### Scenario: A clean document changes on disk

- **WHEN** a Document with no unsaved edits is changed on disk
- **THEN** it refreshes to the new content

#### Scenario: A dirty document changes on disk

- **WHEN** a Document holding unsaved edits is changed on disk
- **THEN** the unsaved edits are kept, the refresh is refused, and the person is told

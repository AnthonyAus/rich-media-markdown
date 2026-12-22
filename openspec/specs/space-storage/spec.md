# space-storage Specification

## Purpose

The Storage interface is how a Document is reached, so that where a Document lives —
a directory on disk today, a git host or an http origin later — is a detail rather
than a premise.

## Requirements

### Requirement: Documents are reached through the Storage interface

The application SHALL reach every Document through the Storage interface and SHALL NOT
read the filesystem directly from callers. The filesystem SHALL be the first mount.

#### Scenario: Listing the Space

- **WHEN** the documents of the Space are listed
- **THEN** they are listed through the Storage interface, with Documents distinguished
  from other files

#### Scenario: Reading a document

- **WHEN** a document is read
- **THEN** its bytes are returned exactly as stored, with no re-quoting, no re-flowing
  and no change to line endings

#### Scenario: A mount that cannot be written

- **WHEN** the current mount reports that it cannot be written to
- **THEN** that is reported as a property of the mount, and editing degrades rather
  than failing at the moment of saving

### Requirement: A read reports the fingerprint a later write is checked against

A read SHALL report the document's size and modification time alongside its content,
so that a write can be checked against the state it was made from.

#### Scenario: A fingerprint is available

- **WHEN** a document is read
- **THEN** the size and modification time of that read are returned with it

### Requirement: The server exposes the Space as read-only tools

The server SHALL expose listing documents and reading one. It SHALL NOT expose a tool
that writes, and SHALL NOT expose a search tool: search stays with the tools and
skills that already operate on the Storage.

#### Scenario: The tool surface

- **WHEN** the tools of the server are listed
- **THEN** listing and reading documents appear, and no write tool appears

#### Scenario: A caller asks for a write

- **WHEN** a caller attempts to change a document through the server
- **THEN** there is no tool to do it with

### Requirement: A relative reference resolves inside the Space

A relative reference SHALL be resolved against the Space under the same containment
rule as a link. When the reference names a directory, `index.md` inside that directory
SHALL be selected. A reference that resolves outside the Space, or to a directory with
no `index.md`, SHALL be refused with the reason stated.

#### Scenario: A reference to a file

- **WHEN** a relative reference names a document inside the Space
- **THEN** that document is returned

#### Scenario: A reference to a directory

- **WHEN** a relative reference names a directory containing `index.md`
- **THEN** that `index.md` is returned

#### Scenario: A directory with no index

- **WHEN** a relative reference names a directory with no `index.md`
- **THEN** it is refused and the refusal names the missing `index.md`

#### Scenario: A reference escaping the Space

- **WHEN** a relative reference resolves above the root
- **THEN** it is refused and the refusal says the reference left the Space

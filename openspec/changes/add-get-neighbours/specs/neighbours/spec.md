# neighbours Specification

## Purpose

How documents relate through the references written inside them: what counts as an edge between
two documents, what `get_neighbours` answers for a named document in both directions, how fresh
that answer stays while bytes move underneath, and what answering costs between changes.

## ADDED Requirements

### Requirement: The server answers a document's neighbours in both directions

The server SHALL expose a read-only tool taking one document's path within the Space, returning
its **out-links** — references written in that document, resolved to documents — and its
**in-links** — documents whose stored text carries a reference resolving to it. Answers SHALL
name documents by path and SHALL NOT carry content. An ask for something that is not a document
SHALL be refused with the reason stated.

#### Scenario: The current document has known neighbours

- **WHEN** the tool is asked for a document one other document links to and which links to two others
- **THEN** the in-links name the linking document and the out-links name the two linked documents, by path

#### Scenario: An unlinked document

- **WHEN** the tool is asked for a document that neither links nor is linked to
- **THEN** the answer returns empty lists for both directions and is not an error

#### Scenario: Not a document

- **WHEN** the tool is asked for a path that names nothing in the Space, or something that is not a document
- **THEN** the refusal says so rather than returning empty lists

### Requirement: An edge exists only where a reference resolves inside the Space

A candidate link found in a document body SHALL become an edge only if it resolves under the rule
links are mounted by: resolved against the containing document's directory, with a directory
selecting its `index.md`. A `file://` reference, a reference leaving the Space, and a reference
to a missing target SHALL each produce no edge and no error.

#### Scenario: A directory reference

- **WHEN** a document contains a reference naming a directory that holds an `index.md`
- **THEN** the out-links name that directory's `index.md`

#### Scenario: A reference that leaves the Space

- **WHEN** a document contains a reference pointing outside the Space, or a `file://` URL
- **THEN** no edge results and the answer is otherwise unaffected

#### Scenario: A reference to a missing document

- **WHEN** a document references a path holding nothing
- **THEN** no edge results and the answer is otherwise unaffected

### Requirement: Edges come from prose, once per neighbour

Link-shaped text inside fenced code blocks SHALL NOT be read as a link. Fragment identifiers
(`#…`) SHALL be removed before resolution, and a fragment-only reference SHALL yield no edge.
Repeated references to the same document SHALL collapse to one entry per neighbour.

#### Scenario: A link written inside a code block

- **WHEN** link-shaped text appears only inside fenced code blocks of a document
- **THEN** it produces no edges

#### Scenario: The same document linked twice

- **WHEN** a document references another document from two places
- **THEN** that neighbour appears once in the out-links

### Requirement: An answer agrees with the Space as it stands

The answer to a call SHALL reflect the documents' bytes at the time of the call: a reference a
document no longer holds SHALL be gone from the next answer, and a document deleted or moved away
SHALL be gone from the in-links of whatever pointed at it. Changes made by anyone — the server's
save path or an editor beside it — count alike, because freshness is checked against what is
stored, not against what the server remembers writing.

#### Scenario: A link is removed

- **WHEN** a document stops referencing another document and the tool is called again
- **THEN** the out-links no longer name it

#### Scenario: An external edit

- **WHEN** a process outside the server adds a reference into a document and the tool is called again
- **THEN** the new edge appears in the answer

#### Scenario: A target moves away

- **WHEN** a referenced document is deleted and the tool is asked for its former neighbour
- **THEN** the deleted document is named by neither direction

### Requirement: Steady-state answers re-read nothing unchanged

Building and refreshing the answers SHALL require reading only documents whose stored size or
modification time has moved since they were last read. Documents whose fingerprint still matches
SHALL NOT be re-read between calls; the first answer after startup MAY read every document once.
Nothing outside the Space's documents need be stored to serve this.

#### Scenario: Two asks with nothing between

- **WHEN** the tool is called twice in a row over an unchanged Space
- **THEN** the second call reads no document bodies again

#### Scenario: One document changes

- **WHEN** exactly one document in the Space is edited between two calls
- **THEN** only that document's body is read again to refresh the answers

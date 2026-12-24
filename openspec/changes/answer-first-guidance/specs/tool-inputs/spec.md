# tool-inputs — delta

## ADDED Requirements

### Requirement: An argument a tool does not know is refused by name

A tool SHALL refuse arguments it does not accept, naming the argument it was given and the ones it
does accept, rather than ignoring the unknown key and answering with a result to someone else's
question.

#### Scenario: A path is sent where a directory belongs

- **WHEN** a caller sends `{"path": "decisions"}` to `list_documents`
- **THEN** the call fails saying `path` is not accepted and that `directory` is, and lists nothing

#### Scenario: A misspelling

- **WHEN** a caller sends an argument whose name is close but not right
- **THEN** the refusal names it rather than quietly dropping it

### Requirement: A listing says which Space it listed

The output of a listing SHALL carry the root of the Space it listed, so that a caller working from
outside the process can tell what directory their paths are relative to without starting the server
and reading its command line.

#### Scenario: The caller does not know the Space root

- **WHEN** a listing is returned
- **THEN** the Space root travels with it, alongside the entries

#### Scenario: A path is refused

- **WHEN** a path leaves the Space or names nothing
- **THEN** the report says which Space the path was resolved against

### Requirement: One thing is called one thing

Where two tools name the same idea, the same word SHALL be used, so that learning one tool does not
teach the caller the wrong habit for the next.

#### Scenario: Naming a location

- **WHEN** `list_documents` and `read_document` both take a location within the Space
- **THEN** the skill states each one's name exactly, and a decision to unify them is recorded rather
  than left to the reader to infer

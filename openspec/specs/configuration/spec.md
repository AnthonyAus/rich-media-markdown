# configuration Specification

## Purpose

Configuration decides what a codeblock language may be rendered by, from where, and
what happens when none of it works.

## Requirements

### Requirement: Two files, merged, with the Space winning

Configuration SHALL be read from two files: a person-level file holding servers and
secrets, and a Space-level file at the Space root holding mappings. Where both name the
same thing, the Space-level value SHALL win. A missing file SHALL NOT be an error.

#### Scenario: Both files present

- **WHEN** the two files name the same key differently
- **THEN** the Space-level value is used

#### Scenario: No person-level file

- **WHEN** only the Space-level file exists
- **THEN** configuration is read from it alone

#### Scenario: Neither file exists

- **WHEN** neither file exists
- **THEN** the application runs with no servers and no mappings, and reports what that
  means rather than failing to start

### Requirement: Secrets are kept out of the Space

The Space-level file SHALL NOT hold secrets. Server credentials SHALL live only in the
person-level file.

#### Scenario: A server needs a credential

- **WHEN** a server entry requires a secret
- **THEN** the secret is read from the person-level file and never written into the
  Space-level file

### Requirement: A server entry names how to reach it

A server entry SHALL describe either a command to launch with its arguments,
environment and working directory, or a URL to connect to.

#### Scenario: A launched server

- **WHEN** an entry names a command
- **THEN** it is launched with the arguments, environment and working directory given

#### Scenario: A remote server

- **WHEN** an entry names a URL
- **THEN** it is connected to rather than launched

### Requirement: A candidate names a resource URI and its server

A candidate for a codeblock language SHALL name a resource URI and the server that
serves it. A candidate SHALL NOT name a tool.

#### Scenario: A candidate is declared

- **WHEN** a language is mapped to a candidate
- **THEN** the candidate carries a resource URI and a server name

#### Scenario: A candidate names a tool

- **WHEN** a candidate is written as a tool rather than a resource URI
- **THEN** it is rejected as malformed, with the reason

### Requirement: Order is the order offered, and the first is the fallback

The candidates given for a language SHALL be offered in the order written, and the
first SHALL be the fallback when none is chosen.

#### Scenario: The chooser is opened

- **WHEN** a block with several candidates is shown
- **THEN** they appear in the order configured

#### Scenario: Nothing is chosen

- **WHEN** a block has candidates and no choice has been recorded
- **THEN** the first candidate is the fallback, and no choice is written on the person's
  behalf

### Requirement: The file is the record and the form is a view over it

Configuration SHALL be the file. A form SHALL validate against it and SHALL write back
to it, and SHALL NOT keep a second copy of what it shows.

#### Scenario: The file is edited by hand

- **WHEN** the file is changed outside the form
- **THEN** the form shows the new content rather than what it last wrote

#### Scenario: The form saves

- **WHEN** the form writes
- **THEN** the file reflects what the form shows, and nothing else changed

### Requirement: A fault is reported against the block that needs it

A configuration fault SHALL be reported against the codeblocks that need it, naming
what is wrong and what to do. A fault SHALL NOT prevent other documents or blocks from
working.

#### Scenario: A server is unreachable

- **WHEN** a language's only server cannot be reached
- **THEN** the blocks needing that language report the fault and the rest of the
  document renders

#### Scenario: A mapping is malformed

- **WHEN** a candidate is malformed
- **THEN** the blocks that would have used it report the fault, and blocks whose
  languages are unaffected are untouched

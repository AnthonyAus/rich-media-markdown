# codeblock-apps Specification

## Purpose

The codeblock app layer is what a person sees and decides: which app draws this block,
where the choice is kept, and what happens when none of it works.

## Requirements

### Requirement: The preference is written into the document

Choosing an app SHALL write a bare `key=value` token into the codeblock's info string.
Absence of the token SHALL mean the app was never chosen, and opening a document SHALL
write nothing.

#### Scenario: A choice is made

- **WHEN** an app is chosen for a block
- **THEN** the info string carries the token naming it

#### Scenario: A block nobody has chosen for

- **WHEN** a block's info string carries no token
- **THEN** the fallback candidate is used and the document is not written

#### Scenario: An attribute naming a vanished app

- **WHEN** the token names an app that no longer exists in configuration
- **THEN** the attribute is left alone rather than silently removed

### Requirement: The chooser sits in the card and is there before mounting

The chooser SHALL sit in the card's bar beside the language and SHALL be present before
anything mounts. Two candidates SHALL be shown as a pair; more than two SHALL collapse
to a dropdown; one candidate SHALL carry no chooser at all.

#### Scenario: Two candidates

- **WHEN** a block has two candidates
- **THEN** both are shown side by side and either can be chosen

#### Scenario: Five candidates

- **WHEN** a block has more than two candidates
- **THEN** they are offered as one dropdown in the configured order

#### Scenario: One candidate

- **WHEN** a block has one candidate
- **THEN** no chooser is shown, and the block simply mounts it

#### Scenario: Nothing is mapped

- **WHEN** a block's language has no candidate
- **THEN** the card says so and names the fix, rather than looking broken

### Requirement: Choosing is an edit, not a setting

Choosing an app SHALL mark the document as holding unsaved changes and SHALL NOT write
to the file until the person saves. Closing without saving SHALL warn, with the chance to
save first.

#### Scenario: A choice is made in view mode

- **WHEN** an app is chosen
- **THEN** the document is marked unsaved and the file is untouched

#### Scenario: The document is saved

- **WHEN** the person saves
- **THEN** the choice is written to the file

#### Scenario: The window is closed with an unsaved choice

- **WHEN** the window is closed while a choice is unsaved
- **THEN** the person is warned and offered the chance to save

### Requirement: A card shows its source first and mounts over it

A card SHALL show the codeblock's source before mounting, and SHALL mount over it. A
permanent way to show the source SHALL remain available once mounted.

#### Scenario: Before mounting

- **WHEN** a card has not mounted an app
- **THEN** the source is readable

#### Scenario: After mounting

- **WHEN** an app is mounted
- **THEN** the source can still be shown on demand

### Requirement: A card mounts when it is scrolled into view

A card SHALL mount when it scrolls into view rather than when the document opens, and
SHALL stay mounted once mounted.

#### Scenario: A long document

- **WHEN** a document with many cards is opened
- **THEN** only the cards in view mount

#### Scenario: Scrolling away and back

- **WHEN** a mounted card scrolls out of view and back
- **THEN** it is not remounted from scratch

### Requirement: A card takes the height the app reports, up to a cap

A card SHALL grow to the height the app reports, up to a cap, and SHALL NOT grow beyond
it.

#### Scenario: An app reports its height

- **WHEN** an app reports a height within the cap
- **THEN** the card takes that height

#### Scenario: An app reports more than the cap

- **WHEN** an app reports a height above the cap
- **THEN** the card stops at the cap and the app scrolls inside it

### Requirement: A failure names its cause and its fix

Every way a card can fail SHALL say what went wrong and what to do about it. The
failures to cover are: no server reachable, the server has no such resource, the
resource could not be served, the app failed to load, and the app reported an error.

#### Scenario: The server is down

- **WHEN** the server serving the app cannot be reached
- **THEN** the card says so and names the server

#### Scenario: The resource is missing

- **WHEN** the server is reachable but has no such resource
- **THEN** the card says the resource is missing, naming its URI

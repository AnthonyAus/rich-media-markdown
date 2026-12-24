# Spec Delta

## ADDED Requirements

### Requirement: A card in the View can reach the app it names

A card shown by the View SHALL be able to obtain the app it names, and SHALL show its source until it
does. Reaching the app means asking the server for one and placing what comes back; it happens when the
card comes into view and after the person has said the app may run.

#### Scenario: A mapped block arrives in view

- **WHEN** a document holding a block mapped to an app is open and that block is on screen
- **THEN** the app is asked for by its language and info string, and the answer is framed inside the card

#### Scenario: The block is off screen

- **WHEN** the document is open and the mapped block has not been scrolled to
- **THEN** the source stays where it is and nothing is asked for

#### Scenario: Nothing is mapped

- **WHEN** a fenced block names a language with no app mapped to it
- **THEN** the source stays on screen and no app is asked for

### Requirement: An app may run only once the person has said so

The View SHALL ask whether an app from a given server may run, and SHALL ask once per server for the life
of that View. The question SHALL be put where the document is, not behind a control this frame cannot
size. Declining SHALL leave the document usable and SHALL not be reported as a fault.

#### Scenario: The first block from a server

- **WHEN** a mapped block from a server the person has not answered about is on screen
- **THEN** a question appears beside the source naming what will run, with an answer to say yes and an
  answer to say no

#### Scenario: A later block from the same server

- **WHEN** another block from a server already answered yes is on screen
- **THEN** no question is raised again

#### Scenario: The person declines

- **WHEN** the answer is no
- **THEN** nothing is mounted, the source remains readable, and the card states the app was not permitted

#### Scenario: Consents are not remembered past the document

- **WHEN** the View closes and a fresh one is opened
- **THEN** the person is asked about that server again

### Requirement: A mounted card shows the app alone

Once a card's app has mounted, the block's own text SHALL NOT remain on screen beside it. Text SHALL return
when the app is removed, because the document was never changed and the person may want to read it again.

#### Scenario: The app arrived

- **WHEN** a card's app is framed inside the card
- **THEN** only the app is shown, and the block's source is not

#### Scenario: The app is removed

- **WHEN** a mounted card is unmounted, whether by choice or by the document going
- **THEN** the block's own text is shown again

#### Scenario: Mounting failed

- **WHEN** an app could not be mounted
- **THEN** the source stays on screen beneath the reason, so something remains readable

### Requirement: Why a language has no app is offered, not printed

A block whose language has no app mapped SHALL NOT carry extra sentences among the person's own lines. It
SHALL offer its reason behind an icon in the corner of the block, which opens a popup naming what is missing
and how to map it, and SHALL close that popup from a close control or Escape.

#### Scenario: An unmapped block is drawn

- **WHEN** a fenced block names a language with no app mapped to it
- **THEN** the card shows the block's own text and an icon, and no explanation is printed

#### Scenario: The icon is pressed

- **WHEN** the icon is clicked
- **THEN** a popup appears naming the language, why there is nothing to mount, and how to fix it

#### Scenario: Closing it

- **WHEN** the popup is open and either its close control is pressed or Escape is typed
- **THEN** the popup is gone and nothing else changed

### Requirement: A mount may be framed by the View that asked for it

A mounted app's document SHALL NOT carry a framing rule that forbids the frame this View places it in. A
host chooses its own origin, so no rule referring to sameness can be satisfied. What confines a mount is the
grant issued with it and the policy carried on the response.

#### Scenario: A host frames a mount

- **WHEN** the View places a granted URL in a card
- **THEN** the browser loads it from whatever origin the host uses

#### Scenario: Nobody was issued the URL

- **WHEN** a mount path is requested without a grant that was issued
- **THEN** it is refused, and there is nothing there to frame

### Requirement: What a language has mapped is offered, not displayed

A card SHALL NOT print how many apps are mapped to its language above the block. It SHALL offer that, and
the name of the app in use, behind an icon in the corner of the block. Where there is more than one app,
the control for choosing between them SHALL remain on screen, because choosing is what the card is for.

#### Scenario: One app is mapped

- **WHEN** a block's language has exactly one app mapped to it
- **THEN** an icon appears and no choice control, since a choice of one is not a choice

#### Scenario: The icon is pressed

- **WHEN** the icon is clicked
- **THEN** the mapped apps are listed, with the one in use marked, and the popup closes from ✕ or Escape

#### Scenario: Several apps are mapped

- **WHEN** a block's language has two or more apps mapped to it
- **THEN** the control for choosing between them is shown without being asked for

### Requirement: The View asks for the frame it places

The View SHALL declare, in its own resource, the origins it places nested frames in — the previews
origin this session serves mounted apps from. It SHALL NOT declare origins it does not use. A host applying
the strictest reading to an undeclared view blocks every app, which reads as a broken card rather than as a
permission nobody asked for.

#### Scenario: A host builds a policy from our declaration

- **WHEN** a host reads the viewer resource and composes a policy from what it declares
- **THEN** the previews origin is among the frames allowed

#### Scenario: Nothing is mounted

- **WHEN** there is no previews origin to name
- **THEN** nothing about frames is declared, and the strictest reading stands

# Spec Delta: teach-mode

## Purpose

Teaching a person the interface by performing it: requests filed from a comment thread or the
harness prompt wait on a board, an open View claims one, and a cursor badged **teach** walks the
steps — target flashing before it is acted on, a flash card saying what is happening — without
ever writing to the Space.

## ADDED Requirements

### Requirement: A teach request is filed by name

The server SHALL accept a teach request naming a task from the recipe catalogue, optionally the
document it was asked of and a note of what was asked. The request SHALL come back with an id. A
task the catalogue does not hold SHALL be refused as Invalid params, naming the tasks that are
known, and SHALL file nothing.

#### Scenario: A known task is filed

- **WHEN** a teach request names a task the catalogue holds
- **THEN** a waiting request comes back carrying its id, task, document and note

#### Scenario: An unknown task is refused

- **WHEN** a teach request names a task the catalogue does not hold
- **THEN** it is refused as Invalid params, naming the known tasks
- **AND** nothing waits on the board

### Requirement: Requests wait on a board beside the documents

A teach request SHALL live in the Space's machine state — a file beside the documents under
`.markdown-mcp`, never among them — under the same one-change-at-a-time discipline the offer
queue and comment board keep. The board SHALL be safe to delete: losing it loses waiting requests
and nothing else.

#### Scenario: A filed request waits

- **WHEN** a request is filed
- **THEN** it appears in the listing of waiting requests, oldest first, carrying its task,
  document and note

#### Scenario: The board is machine state

- **WHEN** the board file is deleted
- **THEN** the waiting requests are lost and no document is touched

### Requirement: An open View claims a waiting request

A View SHALL look for waiting requests — by polling beside its comment poll, and by reading the
mounting call's arguments at boot so a cold mount teaches too — and SHALL claim a request with a
take that hands back the script to perform. A request SHALL be claimed once: two Views looking
never both perform it.

#### Scenario: An open View picks up a request for its document

- **WHEN** a request waiting for the open document is found
- **THEN** the View claims it and begins performing its script

#### Scenario: A request for another document waits

- **WHEN** a waiting request names a document the View does not hold open
- **THEN** it is left waiting for a View of that document

#### Scenario: A request is claimed once

- **WHEN** two Views look for waiting requests at the same time
- **THEN** each waiting request is claimed by exactly one of them

#### Scenario: A cold mount teaches without polling

- **WHEN** the mounting call that opened a View carries a teach request
- **THEN** the View claims that request and performs it without waiting for a poll to find it

### Requirement: A session opens fullscreen first

When the host offers a fullscreen display mode, a session SHALL request it before its first step
and SHALL perform the walkthrough in it. A host that offers no fullscreen, or answers the request
with another mode, SHALL NOT stop the session: it performs in the mode the host has. When the
session ends — completed or abandoned — the display mode SHALL be left as the host has it:
leaving fullscreen is the person's, by the host's own gesture or the bar's control.

#### Scenario: The session opens fullscreen

- **WHEN** the host offers a fullscreen mode and a session begins
- **THEN** the fullscreen request reaches the host before the first step
- **AND** the walkthrough performs in fullscreen

#### Scenario: A host without fullscreen still teaches

- **WHEN** the host offers no fullscreen mode
- **THEN** the session performs in the mode it has and nothing fails

#### Scenario: A refused request does not stop the walkthrough

- **WHEN** the host answers the fullscreen request with a mode other than fullscreen
- **THEN** the session performs in the mode the host ended in and says nothing of the refusal

#### Scenario: Leaving fullscreen is the person's

- **WHEN** the session ends, completed or abandoned
- **THEN** the display mode is unchanged and the person can leave fullscreen themselves

### Requirement: The walkthrough travels by a badged cursor

While a session runs the View SHALL show a cursor badged **teach** that moves to each step's
target, SHALL flash the target before acting on it, and SHALL show a flash card beside the step
saying concisely what is happening. The card SHALL show where the session is in its script.

#### Scenario: A step travels, flashes, and acts

- **WHEN** a step targets a command-bar icon and the session reaches it
- **THEN** the cursor moves to the icon, the icon flashes, the step's action fires, and the flash
  card explains the step

#### Scenario: Progress is shown

- **WHEN** the session is on step two of five
- **THEN** the flash card shows its position in the script

### Requirement: A keybinding step shows the chord

A step bound to keys SHALL show the keys as pressed — the chord drawn as key caps — with a one-line
description of what the chord does. Where the recipe marks the chord performable, the player SHALL
dispatch it to the surface; where the recipe marks it demonstrated, the chord SHALL stay a picture
and nothing happen.

#### Scenario: The chord is shown

- **WHEN** the session reaches a step bound to a chord
- **THEN** a popup shows the chord's key caps and a brief description of what it does

#### Scenario: A performable chord is dispatched

- **WHEN** the recipe marks the chord performable and the session reaches the step
- **THEN** the player dispatches the chord and the surface responds to it as if pressed

#### Scenario: A demonstrated chord stays a picture

- **WHEN** the recipe marks the chord demonstrated
- **THEN** the popup shows the keys and no action is performed

### Requirement: A teach session never writes

A session SHALL NOT mark the document dirty, save, change configuration or mappings, or
mount or unmount an app. A step whose action would write the document SHALL be demonstrated, not
performed. A finished or abandoned session SHALL leave the document byte for byte as it was.

#### Scenario: Teaching the save path leaves the document clean

- **WHEN** a save recipe is performed to its end on a clean document
- **THEN** the document is not marked dirty, nothing is written, and its fingerprint is unchanged

#### Scenario: A writing step is demonstrated

- **WHEN** a step's action would change the document
- **THEN** the target flashes and the flash card explains, and no change is made

### Requirement: The person can leave at any time

A session SHALL be endable at any step by Escape or by the flash card's Exit. Leaving SHALL end
the session at once, close what the session opened, and report the outcome so the request is not
performed again. The display mode is not among what leaving restores. Escape pressed during a
session SHALL end the session before any other Escape handling applies.

#### Scenario: Escape ends the session

- **WHEN** Escape is pressed while a session is running
- **THEN** the player disappears, the interface returns to how it was, and the request is reported
  abandoned

#### Scenario: Leaving closes what the session opened

- **WHEN** a session that opened a panel is left
- **THEN** that panel is closed

### Requirement: The catalogue is served

The server SHALL list the recipe catalogue as a tool — each recipe's name, description and step
count — and the skill SHALL serve a `references/teach.md` carrying the same catalogue, so the
agent picks a task from one record.

#### Scenario: The catalogue is listed

- **WHEN** the catalogue tool is called
- **THEN** each recipe comes back with its name, description and step count

### Requirement: The skill carries the teaching contract

The skill's main document SHALL carry a teaching section: when a person asks "show me how to…" or
"teach me how to…" — in a comment thread or from the harness prompt — the agent SHALL confirm what
was asked, and only then file the request. The names the skill carries SHALL be load-bearing:
every tool it names SHALL exist.

#### Scenario: A comment asks to be taught

- **WHEN** a waiting comment carries a "show me how" or "teach me how" ask
- **THEN** the skill directs the agent to confirm on the thread first, then file the request

#### Scenario: The harness prompt asks to be taught

- **WHEN** a person asks from the harness prompt with this app in context
- **THEN** the skill directs the agent to confirm what was asked, then file the request

#### Scenario: The skill names only tools that exist

- **WHEN** the guidance test checks the names in the skill
- **THEN** every tool, prompt and file it names is one the server registers

### Requirement: The v1 catalogue covers the surfaces that exist

The catalogue SHALL carry a recipe for each of: asking a comment, saving work, choosing a
codeblock app, reading with the table of contents, and opening the context menu by its keys. Every
step of every recipe SHALL target something the View actually holds — a command-bar control, a
documented chord, or a region of the document — and a test SHALL assert each target resolves.

#### Scenario: Every target resolves

- **WHEN** the catalogue test walks every recipe's steps
- **THEN** each step's target resolves against the surface the View holds, or the test fails

#### Scenario: The context-menu recipe shows its chord

- **WHEN** the context-menu recipe is performed
- **THEN** the chord's key caps are shown and the surface's own context menu opens, because the
  recipe marks the chord performable

### Requirement: The player is script-driven and reusable

The player SHALL take a script and a surface adapter — how to resolve a target, how to dispatch an
action, where to place a card — and SHALL carry no knowledge of this app's shell. Recipes SHALL be
data served by the server and handed to the player on claim, so the script has one source. Another
surface SHALL be able to perform its own scripts with the same player.

#### Scenario: The player runs over a fake surface

- **WHEN** the player is given a script and a stand-in surface
- **THEN** it drives cursor, flash and cards purely from the script, with no knowledge of the shell

#### Scenario: A second surface reuses the player

- **WHEN** another surface supplies its own adapter and recipes
- **THEN** the same player performs them unchanged

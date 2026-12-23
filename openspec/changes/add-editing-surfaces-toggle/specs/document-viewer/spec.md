# Spec Delta

## MODIFIED Requirements

### Requirement: The command bar holds five things and no search

The command bar SHALL hold the view/edit toggle, the save state, the way into configuration, a
table-of-contents popup, and the comment affordance. It SHALL NOT hold a search. What the bar shows
beyond those five is transient chrome owned by another requirement and governed by the mode that
raises it: while a document is in Edit Mode the bar carries the control that chooses between the Rich
Surface and the Verbatim Surface, and when Edit Mode ends that control SHALL be gone, leaving the bar
as it was.

#### Scenario: The bar is shown

- **WHEN** a document is open
- **THEN** those five are reachable from the bar

#### Scenario: Searching the Space

- **WHEN** a person wants to search the Space
- **THEN** they use the tools and skills that operate on the Storage, not this bar

#### Scenario: The surface control comes and goes with edit mode

- **WHEN** Edit Mode is entered and then left
- **THEN** the surface control appears with Edit Mode and is gone when it ends

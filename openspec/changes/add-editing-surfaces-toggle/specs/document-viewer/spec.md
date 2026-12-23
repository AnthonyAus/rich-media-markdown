# Spec Delta

## MODIFIED Requirements

### Requirement: The command bar holds five things and no search

The command bar SHALL hold the view/edit toggle, the save state, the way into configuration, a
table-of-contents popup, and the comment affordance. It SHALL NOT hold a search. What the bar shows
beyond those five is transient chrome owned by another requirement: while a document is in Edit Mode
it carries the control choosing between the Rich and Verbatim Surfaces, and that control is gone when
Edit Mode ends.

#### Scenario: The bar is shown

- **WHEN** a document is open
- **THEN** those five are reachable from the bar

#### Scenario: Searching the Space

- **WHEN** a person wants to search the Space
- **THEN** they use the tools and skills that operate on the Storage, not this bar

#### Scenario: The surface control comes and goes with edit mode

- **WHEN** Edit Mode is entered and then left
- **THEN** the surface control appears with Edit Mode and is gone when it ends

# document-viewer Specification

## MODIFIED Requirements

### Requirement: The command bar holds five things and no search

The command bar SHALL hold the view/edit toggle, the save state, the way into configuration, a
table-of-contents popup, and the comment affordance. It SHALL NOT hold a Space search. What the
bar shows beyond those five is transient chrome owned by another requirement and governed by the
mode that raises it: while vim mode is active the bar may carry the vim-entry-bar row and the
result-navigation controls, and when vim mode ends they SHALL be gone, leaving the bar as it
was.

#### Scenario: The bar is shown

- **WHEN** a document is open
- **THEN** those five are reachable from the bar

#### Scenario: Searching the Space

- **WHEN** a person wants to search the Space
- **THEN** they use the tools and skills that operate on the Storage, not this bar

#### Scenario: Vim chrome comes and goes with the mode

- **WHEN** vim mode is entered and then left
- **THEN** the entry bar and result icons appear with the mode and are removed when it ends

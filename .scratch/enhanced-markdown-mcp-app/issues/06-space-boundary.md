# How is the Space defined, and what bounds it?

Type: grilling
Status: open

## Question

The **Space** is the directory tree this application is bound to, and it is the
one boundary everything else respects: nothing it shows, edits or writes lives
outside it.

Settle: how the **Space** is declared and at what point (launch argument, config
file, discovery); whether one or several roots; which files count as **Documents**
and which are merely carried (images, attachments); how paths are checked so a
crafted document cannot reach outside the **Space** — FreeHand's `md.js` notes that
local links are buttons whose paths are checked by the server, so the check has a
home; whether **Documents** are watched for external change; and how relative
links and images inside a **Document** resolve.

/**
 * The guidance this server gives about itself.
 *
 * There is no "skill" primitive in MCP: the capabilities are tools, prompts and resources, and
 * the apps extension never mentions skills either. So the guidance is published the ways a host
 * actually surfaces — as a **prompt** it can offer, and as a **resource** an agent can read — and
 * both are drawn from this one text so they cannot drift apart.
 *
 * The shape is Agent Skills' `SKILL.md`: frontmatter with a name and a description, then the
 * body. A host that knows that convention can read it as a file; a host that speaks only MCP sees
 * prompts and resources. Nothing has to be installed either way, which is the point.
 *
 * **The names in here are load-bearing.** A test asserts the files, tools and commands this
 * names actually exist, because guidance that has drifted is worse than no guidance: it sends
 * someone to fix a file that was renamed.
 */

export const SKILL_NAME = "rich-media-markdown";

export const SKILL_DESCRIPTION =
  "Read, show and author a Space of markdown served over MCP, with codeblock apps mounted inside " +
  "fenced blocks. Use when showing a document, finding or reading one inside a Space, saving an " +
  "edit, mapping an app in a codeblock, answering a comment asked from highlighted words, or working " +
  "out why a block shows source instead of an app."

/** The guidance itself, without the frontmatter a host may add. */
export const SKILL_BODY = `# Rich-media markdown

A **Space** is a directory of markdown. This server serves one Space, mounts apps inside its
fenced code blocks, and writes back what a person edited.

## Common tasks

Four calls cover most visits. Each argument is spelled exactly as it must be sent: **a tool refuses
an argument it does not take, by name**, so a wrong word comes back saying what belongs there
instead of being quietly dropped and answered anyway.

**Show a document, cards and all** — path relative to the Space root:

\`\`\`
read_document {"path": "notes/index.md"}
\`\`\`

Its result carries a UI resource URI, which is what a host draws; mount nothing yourself to display
a block that is already mapped.

**Find where something lives** — \`.\` is the root, directories come first:

\`\`\`
list_documents {"directory": "decisions"}
\`\`\`

**Change one** — \`size\` and \`mtimeMs\` come from the read that preceded it, because a save is
checked against what was shown rather than against the disk:

\`\`\`
_save_document {"path": "notes/index.md", "text": "# Title\\n...", "size": 512, "mtimeMs": 1734000000000}
\`\`\`

**Answer a question asked from highlighted words:**

\`\`\`
pending_comments {}    reply_comment {"id": "c12", "text": "It was the edge service."}
\`\`\`

There is **no search tool**. Search stays with whatever already works over this storage.

## Where the Space is

The Space root is **the directory this server was started with**. It is not the repository holding it
and not necessarily the working directory, so find it before searching anything:

1. **Ask the host.** Your host lists each server's command line, and the directory passed to
   \`markdown mcp\` *is* the Space:
   \`freehand mcp list\`.
2. **Or ask the server.** \`list_documents {"directory": "."}\` answers with \`spaceRoot\`, and a
   missing document or a path that leaves the Space names the root too.

Search inside that directory and nowhere above it. Grepping the repository around a Space finds
files that are not in it — which reads as though the document does not exist.

\`_save_document\` is the only way anything is written, and it refuses when the file has changed since
it was read rather than overwriting it. It is a person's save, not a chat host's: it writes what the
document was edited *into*, and nothing else.

## The tools

Every one of these takes only what is named here; anything else sent to it is refused by name.
A name that begins with an underscore belongs to the View's own machinery — saving, edit records, the card's
comment traffic, mounting — called by name from inside a frame rather than chosen from a menu;
it stays callable, and it is simply not something a person picks.

- \`list_documents\` — takes \`directory\`, which defaults to \`.\`, the Space root. A directory's
  entries, directories first; the result names the root it listed. Called with nothing at all, it
  lists the root: a host's app picker can run it as drawn.
- \`read_document\` — takes \`path\`; blank reads the Space's front page, \`index.md\` where there
  is one and otherwise the first document the root lists, named in the answer. One document's text,
  size and mtime, byte for byte.
- \`describe\` — takes \`path\`. A title and a brief description of one document, derived
  from what it already says — front matter, first heading, opening prose — answering
  \`{ title, summary }\`. Hosts name cards by this when they show several at once; the
  convention is plain so any MCP app can answer it the same way. Mounts nothing itself.
- \`resolve_reference\` — takes \`reference\`, and optionally \`from\`. A relative markdown
  reference; a directory selects \`index.md\`.
- \`_save_document\` — takes \`path\`, \`text\`, \`size\`, \`mtimeMs\`. The only way anything is
  written, and it refuses when the file changed since it was read rather than overwriting it.
- \`_begin_edit\` / \`_end_edit\` — take \`path\`, optional \`holder\`; \`_end_edit\` also takes
  optional \`force\`. An edit is marked beside the document while someone works on it.
- \`_edit_status\` — takes \`path\`. Whether it is under edit, and whether it has moved since.
- \`_note_edit\` — takes \`path\` and \`text\`. Leaves word in the edit record for someone watching.
- \`pending_offers\` / \`take_offers\` — optional \`document\` and \`ids\` respectively. Concepts
  asked for from highlighted words, waiting beside the documents.
- \`_offer_concept\` — takes \`document\`, \`anchor\`, optional \`body\` and \`prompt\`.
- \`pending_comments\` / \`_comment_replies\` / \`reply_comment\` / \`_drop_comment\` — questions
  asked from highlighted words: \`document\` optional on listings, \`id\` or \`ids\` and the answer
  where an answer is given.
- \`_send_comment\` — takes \`document\`, \`anchor\`, optional \`body\`.
- \`_mount_codeblock_app\` — takes \`language\` and optional \`meta\`; \`_unmount_codeblock_app\`
  takes \`grant\`. Only the CLI registers these two; a host that mounts nothing does not see them.

## Reading the configuration

Two files, deliberately split:

- \`~/.config/markdown-mcp/config.json\` — yours. Servers, secrets, defaults.
- \`markdown-mcp.json\` at the Space root — **mappings only**. Which language maps to which app.

The Space file may be committed, so it never holds a server or a secret. A Space file carrying
secrets is refused outright.

\`\`\`json
{
  "mappings": {
    "d2": [{ "uri": "ui://d23d/isometric-scene", "server": "isometric-diagram" }]
  }
}
\`\`\`

Configuration is read once, at start: editing either file answers only after this server has
been restarted, and a host that keeps one running in the background serves the old
configuration until it is killed.

**Mapping a language no app is mapped to yet** — where the resource URI comes from, what a
server entry in your own config looks like, and how to prove the mount before trusting it:
\`skill://rich-media-markdown/references/mapping-apps.md\`.

## Mounting an app

A fenced block's info string names the language; \`app=\` names which app among that language's
candidates. The block shows its source until it scrolls into view.

\`\`\`d2 app=isometric-diagram
A -> B
\`\`\`

An app's bytes are fetched from the server that serves them and re-served from this server's
**previews origin** — a second port on the same process — under a Content-Security-Policy set on
the response. An app declaring nothing gets the restrictive floor, not an open door.

**A codeblock degrades to its source rather than failing.** If the host will not frame an app,
that is a fact about the host, not a fault in the document.

## Choosing between apps

Keys, the card's band and what its history answers live in\n\`skill://rich-media-markdown/references/using-the-view.md\`, read when somebody\nis about to use the thing rather than maintained here in passing.\n\nThe card's bar carries the choice, present before anything mounts: two candidates read as a pair,
more than two collapse to a dropdown, one carries no control. **A choice belongs to that card and
nothing else** — it is not written back into the file, and it does not mark the document changed.

## Writing back, and what waits beside the Space

Saves are explicit, only in edit mode, and preserve every byte that was not edited: the write splices
into the file's own text rather than round-tripping a parsed tree, so line endings, indentation and a
missing final newline survive. Edit Mode has two surfaces over one document — the rich surface, which
edits meaning, and the verbatim surface, which shows and writes the file's own bytes.

Offer, edit marks and comments are records kept **beside** the documents, never among them:
\`.markdown-mcp/offers.jsonl\` for concepts asked for, \.name.md.swp while someone edits, and the
comment board for questions asked from highlighted words. What each record means, who may act on it,
and how not to race an editor are in
\`skill://rich-media-markdown/references/authoring.md\`, served by this server beside this one.

## Vim, for whoever keeps their hands on the keyboard

\`Command-/\` raises the **Vim Entry Bar** over the open document: motions, \`/\` search with \`n\`/
\`N\` travel, \`:%s\` replace, surrounds, and \`:toc\`. \`Escape\` lowers it and puts focus back where
it stood. The whole table lives in \`skill://rich-media-markdown/references/vim.md\`, read when
somebody is about to use it rather than maintained here in passing.

## Starting it

\`\`\`sh
npm ci && npm run build
node dist/cli.js markdown mcp /path/to/space
\`\`\`

The server speaks JSON-RPC over stdio and reports its previews origin on stderr. It exits when
its host does.`;

/**
 * The depth that is not needed to make a first call correctly, served beside `SKILL.md` by this
 * same server so a pointer in the main file leads somewhere real. One source and one builder: the
 * manifest is computed over these bytes, so nothing else may assemble them.
 */
export const AUTHORING_BODY = `# Authoring a Space

Served at \`skill://rich-media-markdown/references/authoring.md\`, by the server that serves
\`SKILL.md\`. Nothing here has to be fetched from anywhere else.

## The two surfaces in edit mode

Edit Mode has two surfaces over one document, chosen from the command bar: the **rich** surface,
which edits the document as meaning, and the **verbatim** surface, which shows and writes the file's
own bytes. Crossing between them keeps every word, and neither crossing nor choice marks the
document changed.

Saves are explicit and only in edit mode. A change made outside edit mode is not written when the
window closes. A file that moved underneath offers a whole-file choice shown side by side before
anything is written.

Saving preserves every byte that was not edited — line endings, a missing trailing newline,
indentation — because the write splices into the file's own text rather than round-tripping a
parsed tree.

## What waits beside the documents

A concept asked for from a highlighted selection is left behind as an **offer**: a record in the
Space's queue at \`.markdown-mcp/offers.jsonl\` — machine state beside the documents, never among
them, safe to delete. Nothing about an offer runs itself and nothing is sent into anyone's chat.
\`pending_offers\` lists what waits, oldest first; \`take_offers\` removes and returns it, and
taking is how an offer stops waiting. An offer waiting is a request for the work it names.

While someone is editing, their edit is marked by a vim-style swap file beside the document
(\.name.md.swp). \`_edit_status\` says whether a document is under edit and whether it has moved
since the editor opened it. When you act on an offer whose document **is being edited**, do not
race the editor: make your change, then \`_note_edit\` to leave word in the edit record — the
editor is watching that record and will offer its person a reload. A document nobody is editing
takes your change directly, as ever; \`_note_edit\` refuses there, because a note no one is
reading serves no one.

A **comment** is a question asked from highlighted words: \`pending_comments\` lists the ones
waiting for a first answer, oldest first, each carrying its document, anchor and the words of the
question. Answer one with \`reply_comment\`, giving its id and the answer; the card that asked
reads answers back by id and shows them under the question, so an answer lands where it was asked.
Answers may keep coming while a thread stands — a person may ask again under their own answer. A
thread that has been closed takes its records off the board, and answering a dropped id says so
rather than landing unheard: check \`pending_comments\` before believing an old id still lives.

`;

/**
 * The document, frontmatter and body, in Agent Skills' shape.
 *
 * One builder for one document: a host verifies each file's size and SHA-256 against the
 * manifest, so two builders producing two byte sequences would fail every verification.
 */
export function skillDocument(): string {
  return [
    "---",
    `name: ${SKILL_NAME}`,
    `description: ${SKILL_DESCRIPTION}`,
    "---",
    "",
    SKILL_BODY,
    "",
  ].join("\n");
}

export const SKILL_RESOURCE_URI = "skill://rich-media-markdown/SKILL.md";

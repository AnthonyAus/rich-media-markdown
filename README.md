# Rich-media markdown

An MCP application over a **Space**: a directory of markdown documents served to a chat host,
with **codeblock apps** mounted inside its fenced code blocks. A host reads; the interface edits.

The directory you name is the Space. Everything nested inside it is managed; nothing above it
is, and a reference that leaves it is refused rather than followed.

**Status: built and wired end to end.** A host can list the Space's documents, read one, resolve
a reference, load the interface, and **mount a codeblock app** — an app served from a second origin
with its own CSP, framed inside the document, granting nothing that outlives its card. Editing is
built too: the interface opens documents in an editor, saves them explicitly, and refuses a save
when the file has moved underneath. The server publishes how to use it over the **Skills
extension**, so nothing has to be installed beside it.

What is *not* built is listed under [What is deliberately not built](#what-is-deliberately-not-built).

## Requirements

- Node 26 (the version this was built and tested on). `package.json` declares no
  `engines` field, so nothing here is pinned — but nothing here has been tried elsewhere either.
- No global install; everything comes from `node_modules`.

## Build

```sh
npm ci          # install dependencies
npm run build   # compile src/, then inline the interface
```

`dist/` is gitignored. The build is two steps: `tsc` compiles `src/` to `dist/`, and then
`scripts/build-ui.mjs` bundles `src/ui/entry.ts` and **inlines the bundle into `dist/ui/viewer.html`**
— the app arrives in one file, so a host reads one resource rather than fetching a script beside it.
The server refuses to serve an unbundled template rather than putting an empty page on screen.

## Start

```sh
node dist/cli.js markdown mcp /path/to/space
```

or, once linked, the binary `package.json` declares:

```sh
rich-media markdown mcp /path/to/space
```

The words are not decoration: **`markdown`** names what is rendered and **`mcp`** names how it
is reached, so the same Space can later be reached another way. The server speaks JSON-RPC
over **stdio** and stays up until the transport closes.

It says what is wrong and exits rather than starting quietly:

| Situation | Exit | Message |
|---|---|---|
| Bad or missing words | 2 | `Usage: rich-media markdown mcp <directory>` |
| No directory given | 2 | `No directory given: the Space must be named.` |
| Directory does not exist | 1 | `The Space does not exist: /nope/nowhere` |

Try it without a chat host:

```sh
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' \
  | node dist/cli.js markdown mcp /path/to/space
```

## Tools

Nineteen tools, plus the interface, three prompts and the skill. **Editing is live**: the interface
opens a document in an editor and writes it through `_save_document`, which refuses when the file
has moved underneath and offers both versions rather than overwriting either.

There is still **no search tool**, and nothing removes a document. The write tool is a change of
kind, and it amends the decision that a chat host does not write into a Space: the interface writes,
through the same checked path a person's own editor would take.

The editor is **the document's own text in a field**, deliberately. A rich editor keeps its own
model of the document and writes back what it can serialise, which re-flows the file; the text in a
field is the text in the file, so what a person reads is what gets written and nothing else moves.

### The tools a person or their conversation reaches

| Tool | Arguments | What it does |
|---|---|---|
| `list_documents` | `directory` — default `"."`, the Space root | Lists a directory. Directories come first. |
| `read_document` | `path` — blank reads the front page | Reads one document; returns its text, size and mtime. |
| `describe` | `path` | The title and a brief description of one document, for hosts that caption cards. |
| `resolve_reference` | `reference` (required), `from?` | Resolves a relative markdown reference. A directory selects `index.md`. |
| `pending_offers` / `take_offers` | `document?` / `ids?` | What is waiting in the concept queue, and taking it out of the queue. |
| `pending_comments` / `reply_comment` | `document?` / `id`, `text` | What is waiting for an answer, and answering it. |

**Both arguments of the two document tools carry defaults, and they require nothing.** A host's app
picker draws a field per argument and offers to run the tool as drawn, so an argument without a
default is a field nobody can leave blank: `list_documents {}` lists the Space root, and
`read_document {}` opens the front page — `index.md` where there is one, else the first document
the root lists, named in the answer so no substitution is invisible. Where the root holds no
Document at all, the ask is refused plainly rather than answered with something made up.

### The tools whose caller is code this project ships

Every one of these begins with `_`, because the name says who may call it. They are the View's own
machinery — saving, the edit records, the card's comment traffic, mounting — reached by name from
inside a frame, not picked from a menu by a person.

| Tool | Arguments | What it does |
|---|---|---|
| `_save_document` | `path`, `text`, `size`, `mtimeMs` | Writes what the person edited, refusing a file that moved underneath. |
| `_begin_edit` / `_end_edit` | `path`, `holder?` | Takes and releases a document's edit record. |
| `_note_edit` / `_edit_status` | `path` and co. | Notes who is writing, and reports who holds a document. |
| `_send_comment` / `_comment_replies` / `_drop_comment` | `document`, `anchor`, `body?` and ids | The card's own side of a comment thread. |
| `_offer_concept` | `document`, `anchor`, `body?`, `prompt?` | Puts an offer in the queue, where `take_offers` picks it up. |
| `_mount_codeblock_app` | `language` (required), `meta?`, `source?` | Serves a codeblock's app and returns `{url, grant, policy, bytes}`. |
| `_unmount_codeblock_app` | `grant` (required) | Spends a grant, so nothing it served resolves afterwards. |

A `_`-prefixed tool stays callable by exact name from anywhere — including a harness run answering
one comment thread through `reply_comment` — but it is not presented as something to choose from.

The three document tools came first and the two mount tools were **added later by decision, not by
drift**: how a mount URL reaches a frame was never settled, and a tool was the answer. That amends
the document surface's original scope, which was list and read and nothing more — mounting is a
capability documents never had, and a tool count was never a reason to avoid one.

A markdown reference resolves **two ways by one rule** — a tool takes a relative reference, and
following a link inside a rendered document does the same thing. Both go through the Space's
containment check.

Every tool carries `_meta.ui` naming the interface it renders through, so a host that
renders applications can render them.

### The interface

| Resource | MIME type |
|---|---|
| `ui://rich-media-markdown/viewer.html` | `text/html;profile=mcp-app` |
| `skill://rich-media-markdown/SKILL.md` | `text/markdown` |
| `skill://rich-media-markdown/references/authoring.md` | `text/markdown` |
| `skill://rich-media-markdown/references/troubleshooting.md` | `text/markdown` |

Three prompts sit beside them: `how_do_i_use_this`, `how_do_i_map_an_app` and
`why_is_my_codeblock_showing_its_source`.

The server declares **two extensions** in its capabilities: `io.modelcontextprotocol/ui`, which is
how a host is told this is an application server rather than one that happens to serve HTML, and
`io.modelcontextprotocol/skills`. The first was missing until it was found by installing into
FreeHand and watching it compute a flag that nothing consumed — working by luck rather than by
design, and one host change away from refusing an app that was serving perfectly well.

It is one self-contained document: the shell's code is bundled **inside** it rather than
fetched beside it, because a host puts the resource in an iframe and there is no second
request for it to make. `npm run build` produces it (`dist/ui/viewer.html`, about 19 KB);
the server refuses to serve the unbundled template rather than put an empty page on screen.

Inside the iframe the interface is an **MCP client**: it handshakes with `initialize`, sends
`ui/notifications/initialized` — a host must not send anything before that — and then asks
for documents through `tools/call`. It holds no copy of the Space.

**The viewer resource declares no `ui.csp`.** That is unchanged since before mounting existed, but
the reason below it is no longer true and is worth stating plainly rather than quietly reusing:
the document *does* open nested frames now, on the previews origin, whose own responses carry a
composed CSP. What has never been settled is what the **viewer's** `frameDomains` should say, and
a spec that never mentions `frameDomains` is a gap rather than a decision — a host that applies
`frame-src 'none'` because nothing was declared would refuse to frame a mounted app. Declaring an
origin we have not thought through is not the answer either; this is recorded as open.

## Configuration

Two files, deliberately.

| File | Location | Holds |
|---|---|---|
| **Your configuration** | `~/.config/markdown-mcp/config.json` | Servers, secrets, and any defaults |
| **The Space's** | `markdown-mcp.json` at the Space root | **Mappings alone** — which language maps to which app |

The split is load-bearing, not stylistic. The Space file sits beside the documents and may be
committed; earlier in this build it was writing the *merged* configuration into it, which copied
your server definitions and environment variables into a file you might publish. It now owns
mappings and nothing else, and a Space file carrying secrets is refused outright.

A mapping names a language and the apps available for it, in preference order:

```json
{
  "mappings": {
    "d2": [{ "uri": "ui://d23d/isometric-scene", "server": "isometric-diagram" }]
  }
}
```

Configuration is read **once**, at start.

## Using it in FreeHand

FreeHand speaks the same protocol, so this server is just another MCP server to it. Add it with the
command and arguments that start it — **the directory is the Space**, and it is a separate argument
from the binary:

```sh
freehand mcp add markdown-mcp -- \
  node "/absolute/path/to/this/repo/dist/cli.js" markdown mcp "/absolute/path/to/your/space"
```

Then check that it answers:

```sh
freehand mcp tools markdown-mcp     # the five document tools
freehand mcp skills markdown-mcp    # the skill it publishes
```

`mcp add` writes the server to `~/.freehand/config.json`; **new sessions are told about it**, and
running ones are not. To take it away, `freehand mcp remove markdown-mcp`.

The paths matter more than the flags: `dist/cli.js` must exist, so **build first**, and the Space is
whatever directory holds your markdown and optional `markdown-mcp.json`. Quote both paths if they
contain spaces — this repository's own path does.

### The skill, and the FreeHand bug it used to hit

FreeHand requires a grant before it will load a skill, and it is right to:

```sh
freehand mcp trust-skills markdown-mcp           # withdraw with --revoke
freehand mcp skill-load markdown-mcp skill://rich-media-markdown/SKILL.md
```

That second command **fails** against this server with `the manifest is for None, not
skill://rich-media-markdown/SKILL.md`. The fault is in FreeHand, not here, and it is worth writing
down precisely because the failure looks like ours: we serve what the extension asks for and are
refused anyway.

**What each side does.** This server answers `skills/get` with the four keys the specification names
— `resultType`, `skill`, `ttlMs`, `cacheScope` — the manifest under `result.skill.uri`. FreeHand's
installed client returns the whole response instead of that entry, and its CLI then reads `uri` off
the envelope, finds nothing, and prints `None`. Two paths hit it: `Client.get_skill` in
`freehand/mcp.py`, and the persistent daemon, which re-wraps that same raw result and unwraps only
one level on the way out.

**Unreleased, despite the version number.** The fix exists in FreeHand's repository
(`fix-skills-get-envelope`, merged 22 Dec 2026) but not in the released build a `uv tool` install
gives you: `__version__` reads `0.1.5` in both, one carrying the fix and one not. So a version string
here says nothing about whether the fault is present. Check the code if it matters.

**One line fixes it**, taken from that repository rather than written fresh — unwrap the entry and
refuse loudly when there is none:

```python
# site-packages/freehand/mcp.py, Client.get_skill
result = self.request("skills/get", {"uri": uri})
entry = result.get("skill") if isinstance(result, dict) else None
if not isinstance(entry, dict) or not entry.get("uri"):
    raise McpError("the server's skills/get response carried no skill entry")
return entry
```

A patch applied by hand survives until the next `uv tool upgrade freehand-ai`, at which point the
message returns unchanged. Back up the file before editing it; nothing else in the package needs to
move.

**Until then, read the file directly** — which works whatever `skill-load` does:

```sh
freehand mcp read-resource markdown-mcp skill://rich-media-markdown/SKILL.md
```

A session that hit this spent five turns proving this server was fine before finding the above. That
is the reason the note exists.

## Answering comment asks

A comment ask normally waits for a person who has time to notice it. The server can also hand a
waiting ask to a headless answering run the moment it is recorded — a **Dispatch** — so an ask
raised from a rendered concept comes back answered while nobody watches. The board is the queue:
a waiting ask is the job, the reply row landing under it is the completion, and nothing else is
tracked anywhere.

Three modes, read from the environment at start and reported there once:

| `MARKDOWN_MCP_AUTO_ANSWER` | What happens when an ask lands |
| --- | --- |
| `off` *(default)* | Nothing leaves the module. The board behaves exactly as before. |
| `dry-run` | The framed task is written to `.markdown-mcp/dispatch-<id>.md` beside the board and one line goes to `.markdown-mcp/dispatch.log`. Nothing is launched. |
| `live` | As above, plus a configured command is spawned detached with the frame as a single argument. |

To watch dry-run without touching the code: start the server with
`MARKDOWN_MCP_AUTO_ANSWER=dry-run` in its environment, raise a question from any rendered
concept, and read the frame and the log under `<space>/.markdown-mcp/`.

Two further knobs shape the launch, both optional:

- `MARKDOWN_MCP_DISPATCH_CMD` — the command template, whitespace-split into argv. `{task}` marks
  where the frame is placed as exactly one argument; without the marker the frame is appended.
  No shell is involved, ever, and the body never passes through one: a question asking for
  `$(rm -rf)` travels as the characters `$(rm -rf)`. The default is a headless Freehand run,
  `freehand -p {task} --json`; any harness works as long as it can be handed text and reach this
  Space's MCP server.
- `MARKDOWN_MCP_DISPATCH_CWD` — the directory the run spawns in. Absent means the Space root;
  cwd decides which project configuration, skills and trust gates the harness loads, so it is
  declared rather than inherited by accident.

The frame is the contract. It names the ask's id, quotes the question between markers as data
(capped, with the cut written down when it exceeds two thousand characters), and limits the run
to reading documents and answering that one thread: `reply_comment` is the only write, a concept
change is proposed in the reply rather than made, and saving a document is not part of a
dispatch. Attempts are counted in the dispatch log and capped at three per ask: a question whose
runs have burned their attempts is given up on, once, visibly — a harness that cannot reach the
board fails loudly per start and then stops costing tokens. Start-up reconciles whatever a
crashed life left waiting, oldest first, one run in flight per Space.

The honest limits: a live run holds the owner's full tooling — the frame scopes it, the dispatch
log and normal review audit it, and dry-run exists precisely so that scoping is checked before
tokens move. And a run without this Space's MCP server configured and trusted simply never
answers; its asks stay pending until the cap says so.

## What is deliberately not built

Every item here is a decision rather than unfinished work — the build is complete, and these are
the things that were left out on purpose:

- **Writing documents from a chat host.** The interface writes, in edit mode, with a person
  watching. A host does not write into a Space.
- **A line-by-line merge of a document that has moved underneath.** A moved file offers a
  **whole-file** choice of yours or theirs; a merge of two texts nobody has composed together was
  out of scope for v1.
- **Writing a codeblock's choice back into the file.** A choice belongs to the card it was made on:
  it is not persisted into the info string and it does not mark the document changed. Reopening a
  document starts from the configuration's default.
- **The preview drawer, theming, narrow layouts and accessibility work.** Later phases.
- **A mini-chat around a comment thread.** An ask can be answered without a person watching — see
  *Answering comment asks* below — but the answer is one message, not a back-and-forth. The thread
  is a record with one reply hanging under it, by design.

A `rich-media-dashboard` codeblock is a **Dashboard**: a canvas of cells, each an app named
through the configuration or a paragraph read from the Space, placed by coordinates in the fence
itself. There is no dashboard variant of the server — a board is a fence, and the one viewer
draws it.

Also undecided, and written down rather than guessed at: what a non-filesystem **Storage** mount
owes us; what `oncalltool` obliges an author of a mapped tool to do; and what a consent that lasts
longer than one session means.

### The guidance

The server publishes how to use it through the **Skills extension** — `io.modelcontextprotocol/skills`,
SEP-2640 (Final) — so nothing has to be installed beside it:

| | |
|---|---|
| `skills/list`, `skills/get` | Discovery, with a manifest of every file |
| `skill://rich-media-markdown/SKILL.md` | The instructions, with frontmatter |
| `skill://rich-media-markdown/references/troubleshooting.md` | What to do when a card says no |
| `how_do_i_use_this` and two more | Prompts, for a host that offers them |

The manifest carries each file's **SHA-256 digest and byte size, computed from the bytes actually
served** — a host verifies both before loading, so a manifest that disagrees with the bytes is a
skill no host will load. An unknown URI is refused as **Invalid params**, which stops loading.

The three prompts are kept because a host surfaces them as instructions and not every host reads
skills. They are cut from the same text, so they cannot contradict it.

## Test

```sh
npm test              # 319 tests in 37 files
npm run typecheck     # typecheck src and test together
```

Tests run under vitest with jsdom, where the shell and editor need a DOM. Nothing touches your
real configuration or a real Space: every test builds a Space in a temporary directory and
removes it afterwards.

## Reading the code

| Path | What it is |
|---|---|
| `src/space/` | The Space: containment, references, links, watching |
| `src/storage/` | Reading a Space; whether a mount may be written to |
| `src/config/` | Configuration, its faults, and the form drawn over the file |
| `src/io/` | Atomic read-check-write |
| `src/edit/` | The write path: when a save happens and what it costs |
| `src/editor/` | Milkdown with our own code block |
| `src/shell/` | The interface: tree, URL, history, command bar, document view |
| `src/client/` | The MCP client side: servers we connect to, kept open once needed |
| `src/preview/` | The previews origin: a second listener, a composed CSP, a grant per mount |
| `src/mount/` | Cards, the mounter, the loader, and the faults a card names |
| `src/bus/` | The event bus: what a change is, and who is told |
| `src/skill/` | The guidance, as the files a skill is made of |
| `src/server/` | The MCP server, the resource it serves, and the Skills extension |
| `src/ui/` | The View: the host bridge and the entry a host loads |
| `scripts/` | `build-ui.mjs`, which bundles the View into the HTML |

`GLOSSARY.md` defines the vocabulary — **Space**, **View**, **Nested Host**, **Storage**,
**Mount**, **Edit Mode** — and the words here mean what it says.

The reasoning lives in `openspec/`: `MAP.md` holds the standing decisions and what is still
unknown, `changes/` holds the work, and `specs/` holds what has been settled.

## Licence

MIT. See `NOTICE.md` for attribution — the path-containment code derives from Microsoft's
FreeHand, MIT licensed.

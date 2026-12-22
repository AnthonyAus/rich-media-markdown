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

Six tools, plus the interface, three prompts and the skill. **Editing is live**: the interface
opens a document in an editor and writes it through `save_document`, which refuses when the file
has moved underneath and offers both versions rather than overwriting either.

There is still **no search tool**, and nothing removes a document. The write tool is a change of
kind, and it amends the decision that a chat host does not write into a Space: the interface writes,
through the same checked path a person's own editor would take.

The editor is **the document's own text in a field**, deliberately. A rich editor keeps its own
model of the document and writes back what it can serialise, which re-flows the file; the text in a
field is the text in the file, so what a person reads is what gets written and nothing else moves.

| Tool | Arguments | What it does |
|---|---|---|
| `list_documents` | `directory?` (relative; `"."` is the root) | Lists a directory. Directories come first. |
| `read_document` | `path` (required) | Reads one document; returns its text, size and mtime. |
| `resolve_reference` | `reference` (required), `from?` | Resolves a relative markdown reference. A directory selects `index.md`. |
| `mount_codeblock_app` | `language` (required), `meta?`, `uri?` | Serves a codeblock's app and returns `{url, grant, policy, bytes}`. |
| `unmount_codeblock_app` | `grant` (required) | Spends a grant, so nothing it served resolves afterwards. |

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

That second command **used to fail** against this server with `the manifest is for None`. The
extension specifies that `skills/get` carries its entry under `result.skill`; FreeHand's loader read
`uri` off the envelope instead, so it refused a skill the server had served correctly. It is fixed
in FreeHand (`fix-skills-get-envelope`, merged) along with the fixtures that hid it — both fake
servers there returned the entry bare, which is not the shape the extension defines.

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
- **Two questions are still open, and both are additive:** what a dashboard codeblock does, and
  what the comment mini-chat does. They block nothing.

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

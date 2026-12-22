# Rich-media markdown

An MCP application over a **Space**: a directory of markdown documents served read-only to a
chat host, with **codeblock apps** mounted inside its fenced code blocks.

The directory you name is the Space. Everything nested inside it is managed; nothing above it
is, and a reference that leaves it is refused rather than followed.

**Status: the server and the interface are both wired; mounting is not.** A host can list the
Space's documents, read one, and load the interface — a real document served as an MCP App
resource, talking to the host over the bridge. What is *not* built is mounting: fenced code
blocks show their source and say when nothing is mapped to them, but the apps that would
replace them are not hosted yet. See [What is not built yet](#what-is-not-built-yet).

## Requirements

- Node 26 (the version this was built and tested on). `package.json` declares no
  `engines` field, so nothing here is pinned — but nothing here has been tried elsewhere either.
- No global install; everything comes from `node_modules`.

## Build

```sh
npm ci          # install dependencies
npm run build   # compile src/ to dist/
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

Three tools, all read-only, plus one resource. There is no write tool and no search tool, on purpose: search stays with
the tools and skills that already exist over this storage, and a write path is not exposed to a
chat host at all.

| Tool | Arguments | What it does |
|---|---|---|
| `list_documents` | `directory?` (relative; `"."` is the root) | Lists a directory. Directories come first. |
| `read_document` | `path` (required) | Reads one document; returns its text, size and mtime. |
| `resolve_reference` | `reference` (required), `from?` | Resolves a relative markdown reference. A directory selects `index.md`. |

A markdown reference resolves **two ways by one rule** — a tool takes a relative reference, and
following a link inside a rendered document does the same thing. Both go through the Space's
containment check.

Every tool carries `_meta.ui` naming the interface it renders through, so a host that
renders applications can render them.

### The interface

| Resource | MIME type |
|---|---|
| `ui://rich-media-markdown/viewer.html` | `text/html;profile=mcp-app` |

It is one self-contained document: the shell's code is bundled **inside** it rather than
fetched beside it, because a host puts the resource in an iframe and there is no second
request for it to make. `npm run build` produces it (`dist/ui/viewer.html`, about 11 KB);
the server refuses to serve the unbundled template rather than put an empty page on screen.

Inside the iframe the interface is an **MCP client**: it handshakes with `initialize`, sends
`ui/notifications/initialized` — a host must not send anything before that — and then asks
for documents through `tools/call`. It holds no copy of the Space.

No `ui.csp` is declared, which is the strictest answer available: with no `frameDomains` a
host must apply `frame-src 'none'`, and we have no nested frames yet. Declaring origins we
do not use would be granting ourselves permission we cannot justify.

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

### The skill, and a FreeHand bug worth knowing about

FreeHand requires a grant before it will load a skill, and it is right to:

```sh
freehand mcp trust-skills markdown-mcp          # withdraw with --revoke
freehand mcp skill-load markdown-mcp skill://rich-media-markdown/SKILL.md
```

**`skill-load` is currently broken against any conforming server, including this one.** It reports
`the manifest is for None, not skill://rich-media-markdown/SKILL.md`. The extension specifies that
`skills/get` returns *"a skill entry under `result.skill`"*, and that is what we return — but
FreeHand's loader reads `uri` from the envelope rather than from inside it, so it never finds the
URI. Its own tests pass because their fake server returns the entry bare, which hides it.

Until that is fixed, **`mcp skills` and `mcp tools` work and `skill-load` does not.** The tools are
what this server is for; the skill is guidance for a host that reads it.

## What is not built yet

The honest state of the fence:

- **A fenced code block shows its source, and names the problem when nothing is mapped to its
  language.** It does not mount an app. Hosting is `add-codeblock-apps`, unbuilt.
- **The interface renders with the plain renderer.** The editor arrives with source editing;
  bundling a browser editor into the first servable interface would have meant two changes
  landing together instead of one.
- **No previews origin.** Mounted apps would run in a second origin with a strict CSP; that
  arrives with hosting.
- **Re-rendering on change.** Documents can be watched; cards re-rendering live as the source
  changes is the event bus, unbuilt.

Two decisions are still open and both are additive: what a dashboard codeblock does, and what
the comment mini-chat does.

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
npm test              # 138 tests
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
| `src/server/` | The MCP server and the resource it serves |
| `src/ui/` | The View: the host bridge and the entry a host loads |

`GLOSSARY.md` defines the vocabulary — **Space**, **View**, **Nested Host**, **Storage**,
**Mount**, **Edit Mode** — and the words here mean what it says.

The reasoning lives in `openspec/`: `MAP.md` holds the standing decisions and what is still
unknown, `changes/` holds the work, and `specs/` holds what has been settled.

## Licence

MIT. See `NOTICE.md` for attribution — the path-containment code derives from Microsoft's
FreeHand, MIT licensed.

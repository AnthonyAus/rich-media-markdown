/**
 * The skill, as a directory of files.
 *
 * A skill is a directory holding a `SKILL.md` and whatever it refers to, and the extension's
 * manifest is computed **from the bytes served** — so the files live here rather than being
 * strings scattered through the server.
 *
 * Two rules from the specification shape this: `SKILL.md` must begin with YAML frontmatter
 * carrying `name` and `description`, and **the final segment of its parent directory's path must
 * match `name`**. A skill called `rich-media-markdown` therefore lives at
 * `skill://rich-media-markdown/SKILL.md` and nowhere else.
 */

import { createHash } from "node:crypto";
import {
  AUTHORING_BODY,
  SKILL_DESCRIPTION,
  SKILL_NAME,
  skillDocument,
} from "./guidance.js";

export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
export const SKILL_ROOT = `skill://${SKILL_NAME}`;
export const SKILL_MD_URI = `${SKILL_ROOT}/SKILL.md`;

/** How long a listing stays fresh, and who it may be shared between. */
export const TTL_MS = 300_000;
export const CACHE_SCOPE = "public";

export interface SkillFile {
  readonly uri: string;
  readonly text: string;
  readonly mimeType: string;
}

/** Every file the skill serves, `SKILL.md` first. */
export function skillFiles(): SkillFile[] {
  return [
    { uri: SKILL_MD_URI, text: skillMd(), mimeType: "text/markdown" },
    {
      uri: `${SKILL_ROOT}/references/mapping-apps.md`,
      text: mappingApps(),
      mimeType: "text/markdown",
    },
    {
      uri: `${SKILL_ROOT}/references/authoring.md`,
      text: authoring(),
      mimeType: "text/markdown",
    },
    {
      uri: `${SKILL_ROOT}/references/using-the-view.md`,
      text: usingTheView(),
      mimeType: "text/markdown",
    },
    {
      uri: `${SKILL_ROOT}/references/troubleshooting.md`,
      text: troubleshooting(),
      mimeType: "text/markdown",
    },
  ];
}

export interface ManifestEntry {
  readonly uri: string;
  readonly digest: string;
  readonly size: number;
}

export interface SkillEntry {
  readonly uri: string;
  readonly frontmatter: Record<string, string>;
  readonly resources: ManifestEntry[];
}

/** The manifest for one skill, computed from the bytes that will actually be served. */
export function skillEntry(): SkillEntry {
  return {
    uri: SKILL_MD_URI,
    frontmatter: { name: SKILL_NAME, description: SKILL_DESCRIPTION },
    resources: skillFiles().map((file) => ({
      uri: file.uri,
      digest: `sha256:${createHash("sha256").update(file.text, "utf8").digest("hex")}`,
      size: Buffer.byteLength(file.text, "utf8"),
    })),
  };
}

/** The frontmatter fields, preserved unchanged — the specification asks for them as they are. */
export function frontmatterOf(): Record<string, string> {
  return { name: SKILL_NAME, description: SKILL_DESCRIPTION };
}

function skillMd(): string {
  return skillDocument();
}

/**
 * What a document means once someone starts writing to it, kept out of `SKILL.md` because nobody
 * needs it to make their first call correctly. It is served by this server beside the main file, so
 * the pointer in `SKILL.md` leads somewhere real rather than somewhere guessed at.
 */
function authoring(): string {
  return `${AUTHORING_BODY}\n`;
}

/**
 * The procedure for a language nobody has mapped yet, kept out of `SKILL.md` because most visits
 * never branch into it. Served beside the main file, so the pointer there leads somewhere real.
 */
function mappingApps(): string {
  return `# Mapping a codeblock language to an app

What it takes to make a fenced block mount an app that was never mapped before. Nothing here
needs source reading: four things must agree, and each step checks one.

## Find the resource URI the app is drawn from

Ask the host rather than guess. A host that lists MCP servers can list one server's tools,
and a tool that draws carries its UI resource:

    freehand mcp tools <server> <tool>

The listing names the resource, \`ui://…\`, and that exact string is what a mapping takes. A
server whose tools name no UI resource draws nothing and cannot be mapped.

## Map the language in the Space

Add the language to \`markdown-mcp.json\` at the Space root, naming the resource and the server
under the name your own config gives that server:

    {
      "mappings": {
        "mermaid": [{ "uri": "ui://mermaid/view.html", "server": "mermaid" }]
      }
    }

Several apps may carry one language; the card lets a reader choose between candidates.

## Register the server, if your config does not know it

\`~/.config/markdown-mcp/config.json\` says how to reach each named server. A command server
is started as a child process and spoken to over stdio:

    {
      "servers": {
        "mermaid": {
          "command": "node",
          "args": ["/full/path/to/the/server/index.js"],
          "env": { "PORT": "8831" },
          "cwd": "/full/path/to/the/repo",
          "allowSameOrigin": false,
          "allowUnsafeEval": false
        }
      }
    }

\`env\`, \`cwd\` and the two trust flags are optional; absent means unset, and both flags default
to no. \`allowSameOrigin\` keeps a card on the origin serving it; \`allowUnsafeEval\` permits
compiled code beyond WebAssembly. What tells them apart is which field is present: an entry
carrying \`url\` instead of \`command\` is reached over the network rather than started.

## Restart, then prove the mount

Configuration is read once, at start. Stop the server and let it come back — a host keeping
one alive in the background answers with the old configuration until it is killed — then ask
for the mount yourself:

    mount_codeblock_app {"language": "mermaid"}

A URL on this server's previews origin coming back means every link held: the Space mapping
resolved, the server reached, the app's bytes fetched, the policy set. A refusal names the
link that broke. Open a document holding the fence and the card shows the app; mounting an
already-mapped language alongside costs one call and proves the rewritten config serves both.

## What the policy allows when an app declares nothing

The floor: inline scripts, blob workers and wasm compilation allowed; everything else closed
except the origin serving the card. A self-contained single-file viewer needs nothing wider.
An app fetching assets from elsewhere loads halfway and fails quietly unless its server
declares those domains or a trust flag covers it — see what the viewer fetches before
concluding the mapping itself is wrong.
`;
}

/**
 * What a person sitting in front of the view meets, and what their keys do.
 *
 * Worth serving rather than printing into SKILL.md: this is detail nobody acts on until they are
 * looking at the thing, and the manifest already carries one digest per file so a host can
 * fetch exactly what a question needs. Written for someone about to use it, not for a maintainer.
 */
function usingTheView(): string {
  return `# Using the view

What appears on screen, and the handful of keys that change it. Nothing here needs doing before
reading a document; it is written for the moment something looks wrong or a key does something
unexpected.

## What a card is

A fenced block whose language has an app mapped becomes a **card**: the app draws inside it and
the block's own text goes out of sight. That is deliberate — the drawing is the answer, the code
is the question, and showing both makes a reader work out which to act on. Unmounting brings the
text back, because nothing is deleted to make room.

The card's band (its thin strip above the content) holds three questions, each answered in place:

- **ⓘ** why the card says what it says — a refusal, a missing permission, a file we could not serve.
- **?** what happened to this block: when it asked, where it was served from, whether its ports
  were moved, how many lines were handed over. The history belongs to the card, not the page, so
  opening another document does not erase it.
- The app picker, when more than one app is mapped to a language. The choice belongs to that card
  alone and is forgotten with the document.

## Keys

| Key | What it does |
| --- | --- |
| \`Escape\` | Undoes the last thing the command bar did. Full screen returns to inline, an open panel closes, Edit returns to View. Inside a text field Escape means leaving the field instead, and leaves the document alone. |
| \`⌘⇧M\` / \`Context-menu\` / \`F10\` | Comments on the selection under the pointer. |
| \`Enter\` | Confirms what a dialog has typed, unless Shift is held. |

Full screen asks the host rather than resizing itself, so whether a diagram grows with the window
depends on that app; ours scales what it reports rather than inventing a height.

## Before asking why something failed

Read the card's history first. It records being asked, being served, any ports moved, and how
many lines reached the app — which separates "never mounted", "mounted but empty" and "mounted and
waiting on you", the three things that all look like a blank rectangle.
`;
}

function troubleshooting(): string {
  return `# Troubleshooting a codeblock

Work through these in order. Each names what to look at rather than what to hope for.

## The card says no app is mapped

Nothing in \`markdown-mcp.json\` offers that language. Add a mapping for it at the Space root,
naming a resource the server serves and a server your own config knows how to reach —
registering one belongs to the mapping when the language is new. The card says this itself,
and names the file.

Added the mapping and nothing changed? Configuration is read once, at start: restart this
server, because a host keeping one alive in the background answers with the old configuration
until it is killed. The whole procedure, finding the URI included:
\`skill://rich-media-markdown/references/mapping-apps.md\`.

## The card shows its source and says nothing mounted

It mounts when it scrolls into view, so a block far down a long document has not yet. Scroll to
it, or mount it from the card.

## The card says the host will not frame an app

**Nothing is wrong with the document.** A host may be stricter than we are — no nested frames, a
policy we cannot satisfy — and a codeblock degrades to its source rather than failing. The same
document renders wherever apps are allowed.

## The card names a cause and a fix

The app was reached and failed. The cause is the server's own error, passed through rather than
translated, because a translated error is a guessed one.

## A choice was made and nothing happened

**That is expected.** A choice belongs to the card it was made on: it is not written back into the
file and it does not mark the document changed. Reopening the document starts from the
configuration's default.

## A save was refused

The file moved underneath. The card offers both versions side by side and writes nothing until
one is chosen.
`;
}

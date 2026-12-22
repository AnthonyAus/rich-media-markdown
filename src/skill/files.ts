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
import { SKILL_DESCRIPTION, SKILL_NAME, skillDocument } from "./guidance.js";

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

function troubleshooting(): string {
  return `# Troubleshooting a codeblock

Work through these in order. Each names what to look at rather than what to hope for.

## The card says no app is mapped

Nothing in \`markdown-mcp.json\` offers that language. Add a mapping for it at the Space root.
The card says this itself, and names the file.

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

/**
 * Links inside a document. A link is a reference written in a document rather than
 * asked for by a chat host, and T09 settled that the two are mounted **by one rule**:
 * the same containment, the same `index.md` for a directory, the same refusals. A
 * `file://` link is refused wherever it points, before any of that is consulted.
 */

import path from "node:path";
import { resolveReference } from "./references.js";
import { Space } from "./space.js";

export class LinkRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LinkRefused";
  }
}

/**
 * Resolve a link written in `containingDocument` (relative to the Space root) and
 * return the target's path relative to the Space root.
 */
export function resolveLink(space: Space, link: string, containingDocument: string): string {
  if (/^file:\/\//i.test(link.trim())) {
    throw new LinkRefused(`The link "${link}" is a file:// URL and is refused wherever it points`);
  }
  const from = path.dirname(containingDocument);
  const absolute = resolveReference(space, link, from === "." ? "." : from);
  return path.relative(space.root, absolute);
}

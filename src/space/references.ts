/**
 * Resolving a relative reference inside the Space. A directory selects `index.md`;
 * anything else is refused with the reason stated, once, where it is asked for.
 */

import { lstatSync } from "node:fs";
import path from "node:path";
import { Space } from "./space.js";

/** The file a directory reference selects. */
export const INDEX_DOCUMENT = "index.md";

export class ReferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReferenceError";
  }
}

export class ReferenceNotFound extends ReferenceError {
  constructor(message: string) {
    super(message);
    this.name = "ReferenceNotFound";
  }
}

/**
 * Resolve a reference written inside a document. `from` is the directory of the document
 * the reference was written in, relative to the Space root.
 */
export function resolveReference(space: Space, reference: string, from = "."): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(reference)) {
    throw new ReferenceNotFound(
      `The reference "${reference}" is a URL. Only references inside the Space can be resolved.`,
    );
  }
  const directory = space.contain(path.join(space.root, from));
  const candidate = space.contain(path.join(directory, reference));

  let info;
  try {
    info = lstatOrNull(candidate);
  } catch (error) {
    throw new ReferenceNotFound(`The reference "${reference}" could not be read: ${String(error)}`);
  }

  if (info === undefined) {
    throw new ReferenceNotFound(`No such reference: ${reference}`);
  }
  if (info.isDirectory()) {
    const index = path.join(candidate, INDEX_DOCUMENT);
    const indexInfo = lstatOrNull(index);
    if (indexInfo === undefined || !indexInfo.isFile()) {
      throw new ReferenceNotFound(
        `${reference} is a directory and has no ${INDEX_DOCUMENT} in it`,
      );
    }
    return index;
  }
  if (!info.isFile()) {
    throw new ReferenceNotFound(`${reference} is neither a file nor a directory`);
  }
  return candidate;
}

function lstatOrNull(target: string) {
  try {
    return lstatSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

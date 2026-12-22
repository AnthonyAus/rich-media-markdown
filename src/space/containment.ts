/**
 * Containment: is a path, without following links, a real entry under a trusted root?
 *
 * Ported from Microsoft FreeHand's `src/freehand/safepath.py` (`check_within`),
 * copyright Microsoft Corporation, MIT — see NOTICE.md. The behaviour is FreeHand's;
 * the language is not.
 *
 * A path is taken apart from the root one name at a time. The root itself is the
 * person's choice — a Space opened through a link is fine — so it is resolved once.
 * Everything below it is checked with lstat, and a link or a non-directory on the way
 * is refused rather than followed. The last name is not inspected: it may be anything,
 * and reading it is the caller's business.
 */

import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";

/** The path is not, without following links, a real entry under its root. */
export class OutsideRoot extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutsideRoot";
  }
}

export interface CheckWithinOptions {
  /** Allow the root itself rather than only things under it. */
  allowRoot?: boolean;
}

/**
 * True for anything that would send us somewhere we were not asked to go: a symlink,
 * and on Windows a reparse point. Node reports junctions and symlinks through the same
 * flag, so a junction is caught here; a reparse point that is neither is not, and is
 * recorded as a known gap rather than assumed away.
 */
function isLink(info: { isSymbolicLink(): boolean; isDirectory(): boolean }): boolean {
  return info.isSymbolicLink();
}

/**
 * Return `candidate` when it lies under `root` through real directories only, and throw
 * {@link OutsideRoot} otherwise.
 */
export function checkWithin(root: string, candidate: string, options: CheckWithinOptions = {}): string {
  const givenRoot = path.resolve(root);
  const resolved = path.resolve(candidate);

  const relative = path.relative(givenRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new OutsideRoot(`${candidate} is outside ${root}`);
  }

  const parts = relative === "" ? [] : relative.split(path.sep);
  if (parts.length === 0 && !options.allowRoot) {
    throw new OutsideRoot(`${candidate} is the root itself`);
  }
  if (parts.some((part) => part === ".." || part === "")) {
    throw new OutsideRoot(`${candidate} is not a plain path under ${root}`);
  }

  const realRoot = realpathSync(givenRoot);
  const realStat = safeLstat(realRoot);
  if (!realStat?.isDirectory()) {
    throw new OutsideRoot(`${realRoot} is not a directory`);
  }

  let current = realRoot;
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part);
    const info = safeLstat(current);
    if (info === undefined) {
      // Nothing further down exists yet, so nothing there is a link either.
      break;
    }
    if (isLink(info) || !info.isDirectory()) {
      throw new OutsideRoot(`${current} is a link or not a directory`);
    }
  }

  return path.join(realRoot, ...parts);
}

function safeLstat(target: string): ReturnType<typeof lstatSync> | undefined {
  try {
    return lstatSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

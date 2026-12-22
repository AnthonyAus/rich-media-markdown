/**
 * The Space: the directory this application is started at, everything nested inside it,
 * and nothing above it.
 */

import { lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { OutsideRoot, checkWithin } from "./containment.js";

/** What counts as a Document unless configuration says otherwise. */
export const DEFAULT_DOCUMENT_EXTENSIONS: readonly string[] = [".md", ".markdown"];

export interface SpaceOptions {
  /** The directory the application was started at. */
  root: string;
  /** Which extensions count as Documents. Defaults to {@link DEFAULT_DOCUMENT_EXTENSIONS}. */
  documentExtensions?: readonly string[];
}

export class SpaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpaceError";
  }
}

/** A path we were told to read, but it is a link and links are not followed. */
export class RefusedLink extends SpaceError {
  constructor(message: string) {
    super(message);
    this.name = "RefusedLink";
  }
}

/** A path that left the Space. Reported as leaving, never as missing. */
export class LeftTheSpace extends SpaceError {
  constructor(message: string) {
    super(message);
    this.name = "LeftTheSpace";
  }
}

export interface SpaceEntry {
  /** Path relative to the Space root, with the platform's separator. */
  readonly relativePath: string;
  readonly name: string;
  readonly absolutePath: string;
  readonly isDirectory: boolean;
  readonly isDocument: boolean;
}

export class Space {
  readonly root: string;
  readonly documentExtensions: readonly string[];

  constructor(options: SpaceOptions) {
    let info;
    try {
      info = statSync(options.root);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      throw new SpaceError(
        code === "ENOENT"
          ? `The Space does not exist: ${options.root}`
          : `The Space could not be read: ${options.root} (${String(code ?? error)})`,
      );
    }
    if (!info.isDirectory()) {
      throw new SpaceError(`The Space is not a directory: ${options.root}`);
    }
    // The root is resolved through the filesystem, not merely normalised. On macOS
    // `/var` is a link to `/private/var`, and a Space named through one while its paths
    // come out the other would have every reference refused as outside itself.
    this.root = safeRealpath(options.root);
    this.documentExtensions = options.documentExtensions ?? DEFAULT_DOCUMENT_EXTENSIONS;
  }

  /** True when this path's extension is in the document list. */
  isDocument(absolutePath: string): boolean {
    return this.documentExtensions.includes(path.extname(absolutePath).toLowerCase());
  }

  /**
   * Confirm a candidate lies inside the Space and return its absolute path. A relative
   * candidate is relative to the Space, not to wherever the process happened to start.
   * Anything outside is reported as leaving the Space, not as missing.
   */
  contain(candidate: string): string {
    const absolute = path.isAbsolute(candidate) ? candidate : path.join(this.root, candidate);
    try {
      return checkWithin(this.root, absolute, { allowRoot: true });
    } catch (error) {
      if (error instanceof OutsideRoot) throw new LeftTheSpace(error.message);
      throw error;
    }
  }

  /**
   * Contain a path we are about to read as a file. Containment inspects every directory
   * on the way down but not the last name — a document may legitimately be named anything
   * — so a link in that last position would be read straight through to wherever it
   * points, inside the Space or out. We follow no link, so this refuses one.
   */
  containFile(candidate: string): string {
    const absolute = this.contain(candidate);
    let info;
    try {
      info = lstatSync(absolute);
    } catch {
      return absolute;
    }
    if (info.isSymbolicLink()) {
      throw new RefusedLink(`${candidate} is a link, and links are not followed`);
    }
    return absolute;
  }

  /** List one directory of the Space, Documents marked. */
  list(relativeDirectory = "."): SpaceEntry[] {
    const directory = this.contain(path.join(this.root, relativeDirectory));
    let names;
    try {
      names = readdirSync(directory);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      throw new SpaceError(`The directory could not be listed: ${directory} (${String(code ?? error)})`);
    }
    return names
      .map((name) => {
        const absolutePath = path.join(directory, name);
        const info = lstatSafe(absolutePath);
        if (info === undefined) return undefined;
        return {
          relativePath: path.join(relativeDirectory, name),
          name,
          absolutePath,
          isDirectory: info.isDirectory(),
          isDocument: !info.isDirectory() && this.isDocument(absolutePath),
        } satisfies SpaceEntry;
      })
      .filter((entry): entry is SpaceEntry => entry !== undefined)
      .sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
  }
}

function lstatSafe(target: string) {
  try {
    return lstatSync(target);
  } catch {
    return undefined;
  }
}

/**
 * The same directory, spelled the way the filesystem spells it. A Space is a place, and a
 * place does not change name because someone reached it by a link.
 */
function safeRealpath(directory: string): string {
  try {
    return realpathSync(directory);
  } catch {
    return directory;
  }
}

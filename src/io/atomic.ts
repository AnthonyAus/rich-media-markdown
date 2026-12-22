/**
 * Read-check-write. The size and modification time captured when something was read are
 * checked before it is written, and new bytes go to a temporary file renamed into place —
 * so the reader either finds what was there or what was meant to be there, never
 * half of one.
 *
 * This is the path both the configuration form and a document save use. It lives in one
 * place so the two cannot drift apart.
 */

import { renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Fingerprint {
  readonly size: number;
  readonly mtimeMs: number;
}

/** The file was not there when it was read. */
export const ABSENT: unique symbol = Symbol("absent");
export type Expected = Fingerprint | typeof ABSENT;

export class StaleWrite extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaleWrite";
  }
}

/** What the file looks like now, or {@link ABSENT} when it is not there. */
export function fingerprintOf(file: string): Expected {
  try {
    const info = statSync(file);
    return { size: info.size, mtimeMs: info.mtimeMs };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return ABSENT;
    throw error;
  }
}

function same(a: Expected, b: Expected): boolean {
  if (a === ABSENT || b === ABSENT) return a === b;
  return a.size === b.size && a.mtimeMs === b.mtimeMs;
}

/**
 * Write `bytes` to `file` unless it has changed since `expected` was taken. A change is
 * refused rather than overwritten: the file belongs to whoever last saved it.
 */
export function writeChecked(file: string, expected: Expected, bytes: Uint8Array): void {
  const current = fingerprintOf(file);
  if (!same(current, expected)) {
    throw new StaleWrite(
      current === ABSENT
        ? `${file} is no longer there; it was when this was read`
        : `${file} changed since it was read, and was not overwritten`,
    );
  }

  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`,
  );
  try {
    writeFileSync(temporary, bytes, { flag: "wx" });
    renameSync(temporary, file);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // Nothing to clean up; the write itself is the error worth reporting.
    }
    throw error;
  }
}

/**
 * Copy a file into place without following anything over it. Kept separate from
 * {@link writeChecked} because it writes a whole new file rather than replacing one.
 */
export function writeNew(file: string, bytes: Uint8Array): void {
  writeFileSync(file, bytes, { flag: "wx" });
}

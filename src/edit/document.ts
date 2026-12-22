/**
 * The write path: when a document is written back, how that write is made safe, and what
 * happens when the file underneath has moved.
 *
 * Three rules shape this file. A write happens when the person says save, and only in
 * edit mode. A write is a read-check-write into a temporary file renamed into place, so
 * the person never finds a half-document. And every byte the person did not change is
 * preserved — which is why edits are made against the file's own text rather than against
 * a re-serialised tree. milkdown's serialiser writes LF whatever the document held, so
 * round-tripping a document through the editor would re-flow every line ending in it.
 */

import path from "node:path";
import { readFileSync } from "node:fs";
import { ABSENT, fingerprintOf, writeChecked, type Expected } from "../io/atomic.js";
import { Space } from "../space/space.js";
import type { Storage } from "../storage/storage.js";

export type Mode = "view" | "edit";

export class SaveRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SaveRefused";
  }
}

export class ChoiceRequired extends SaveRefused {
  constructor(
    readonly reason: string,
    /** What the person has. */
    readonly mine: string,
    /** What the file holds. */
    readonly theirs: string,
  ) {
    super(reason);
    this.name = "ChoiceRequired";
  }
}

export class NotEditable extends SaveRefused {
  constructor(message: string) {
    super(message);
    this.name = "NotEditable";
  }
}

export interface OpenOptions {
  readonly relativePath: string;
  /**
   * The version the person is editing, when it is not the version on disk right now.
   *
   * A document edited somewhere else — in a View talking to this server over a bridge — was read
   * at some earlier moment, and the staleness check has to be against **that**, not against what
   * happens to be on disk when the save arrives. Checking against the disk instead would make the
   * check theatre: it could only ever agree with itself.
   */
  readonly expected?: Expected;
}

export class EditableDocument {
  private content: string;
  private readonly atOpen: Expected;
  private known: Expected;
  private dirty = false;
  private readonly undoStack: string[] = [];
  private mode: Mode = "view";

  private constructor(
    private readonly storage: Storage,
    private readonly space: Space,
    readonly relativePath: string,
    content: string,
    atOpen: Expected,
    private readonly absolutePath: string,
  ) {
    this.content = content;
    this.openedWith = content;
    this.atOpen = atOpen;
    this.known = atOpen;
  }

  static async open(storage: Storage, space: Space, options: OpenOptions): Promise<EditableDocument> {
    if (!space.isDocument(options.relativePath)) {
      throw new NotEditable(
        `${options.relativePath} is not a document, so it is shown but not edited`,
      );
    }
    const absolutePath = space.containFile(options.relativePath);
    const expected = options.expected ?? fingerprintOf(absolutePath);
    if (expected === ABSENT) {
      throw new NotEditable(`No document at ${options.relativePath}`);
    }
    const read = await storage.read(options.relativePath);
    return new EditableDocument(
      storage,
      space,
      options.relativePath,
      read.text,
      expected,
      absolutePath,
    );
  }

  get text(): string {
    return this.content;
  }

  get isDirty(): boolean {
    return this.dirty;
  }

  get currentMode(): Mode {
    return this.mode;
  }

  setMode(mode: Mode): void {
    this.mode = mode;
  }

  /**
   * Change the document. Refused outside edit mode: a change made there is not written,
   * and pretending otherwise is how work goes missing.
   */
  replace(start: number, end: number, replacement: string): void {
    if (this.mode !== "edit") {
      throw new NotEditable("The document is not in edit mode, so it cannot be changed");
    }
    this.undoStack.push(this.content);
    this.content = this.content.slice(0, start) + replacement + this.content.slice(end);
    this.dirty = true;
  }

  /** The editor's own history, within this session. It does not survive a reload. */
  undo(): boolean {
    const previous = this.undoStack.pop();
    if (previous === undefined) return false;
    this.content = previous;
    this.dirty = this.content !== this.openedWith;
    return true;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  private readonly openedWith: string;

  /**
   * Write the document, if the person has said save and the file has not moved.
   *
   * A file that has moved underneath raises {@link ChoiceRequired} carrying both
   * versions, and nothing is written until the person chooses. A whole-file choice rather
   * than a merge: a line-level merge of markdown is an editor feature of its own.
   */
  save(): { written: true } | { written: false } {
    if (this.mode !== "edit") {
      throw new NotEditable("Only a document in edit mode is written, and only on save");
    }
    if (!this.storage.writable) {
      throw new SaveRefused(
        this.storage.readOnlyReason ?? "This mount cannot be written to",
      );
    }
    const onDisk = fingerprintOf(this.absolutePath);
    if (!sameFingerprint(onDisk, this.known)) {
      throw new ChoiceRequired(
        `${this.relativePath} changed on disk since it was opened`,
        this.content,
        readSafely(this.absolutePath),
      );
    }
    writeChecked(this.absolutePath, this.known, new TextEncoder().encode(this.content));
    this.known = fingerprintOf(this.absolutePath);
    this.dirty = false;
    return { written: true };
  }

  /**
   * Take the person's version after a refused save. The file has moved, so the check
   * cannot be against what was read; it is against what is there now, chosen knowingly.
   */
  chooseMine(): { written: true } {
    writeChecked(this.absolutePath, fingerprintOf(this.absolutePath), new TextEncoder().encode(this.content));
    this.known = fingerprintOf(this.absolutePath);
    this.dirty = false;
    return { written: true };
  }

  /** Take the file's version: the person's edits are discarded and the file stands. */
  chooseTheirs(): { written: false } {
    this.content = readSafely(this.absolutePath);
    this.known = fingerprintOf(this.absolutePath);
    this.dirty = false;
    this.undoStack.length = 0;
    return { written: false };
  }

  /** Whether a change that just arrived is one we made ourselves. */
  isOurWrite(fingerprint: Expected): boolean {
    return sameFingerprint(fingerprint, this.known);
  }

  /** Close without saving. Returns whether anything was lost. */
  close(): { lost: boolean } {
    const lost = this.dirty;
    this.dirty = false;
    return { lost };
  }
}

function sameFingerprint(a: Expected, b: Expected): boolean {
  if (a === ABSENT || b === ABSENT) return a === b;
  return a.size === b.size && a.mtimeMs === b.mtimeMs;
}

function readSafely(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

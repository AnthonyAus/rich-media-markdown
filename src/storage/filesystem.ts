/**
 * The filesystem mount. Reads return the file's bytes as they are: no re-quoting, no
 * re-flowing and no change to line endings. T13 found the reference markdown parser
 * normalises CRLF on the way out; this side of the promise is kept here.
 */

import { lstatSync, openSync, readSync, closeSync, statSync } from "node:fs";
import { Space, type SpaceEntry } from "../space/space.js";
import { NotFound, type Fingerprint, type ReadResult, type Storage, type StorageEntry } from "./storage.js";

export class FilesystemStorage implements Storage {
  readonly writable = true;
  readonly readOnlyReason = undefined;

  constructor(private readonly space: Space) {}

  async list(directory: string): Promise<StorageEntry[]> {
    const entries: SpaceEntry[] = this.space.list(directory);
    return entries.map(({ name, isDirectory, isDocument }) => ({ name, isDirectory, isDocument }));
  }

  async read(relativePath: string): Promise<ReadResult> {
    const absolutePath = this.space.containFile(relativePath);
    let info;
    try {
      info = lstatSync(absolutePath);
    } catch {
      // The Space travels with the refusal. A caller working from outside this process has never
      // seen the directory, so "no document at notes/x.md" leaves them guessing whether they were
      // in the wrong place or the file was missing — and the two need different fixes.
      throw new NotFound(`No document at ${relativePath}; the Space is rooted at ${this.space.root}`);
    }
    if (!info.isFile()) {
      throw new NotFound(`${relativePath} is not a file; the Space is rooted at ${this.space.root}`);
    }
    const bytes = readBytes(absolutePath);
    const fingerprint: Fingerprint = { size: bytes.byteLength, mtimeMs: info.mtimeMs };
    return { bytes, text: new TextDecoder().decode(bytes), fingerprint };
  }
}

/** Read a whole file without ever rewriting how its bytes are held. */
function readBytes(absolutePath: string): Uint8Array {
  const handle = openSync(absolutePath, "r");
  try {
    const { size } = statSync(absolutePath);
    const buffer = new Uint8Array(size);
    let read = 0;
    while (read < size) {
      const got = readSync(handle, buffer, read, size - read, read);
      if (got === 0) break;
      read += got;
    }
    return read === size ? buffer : buffer.subarray(0, read);
  } finally {
    closeSync(handle);
  }
}

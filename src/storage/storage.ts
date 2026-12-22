/**
 * The Storage interface: how a Document is reached, so that where it lives is a detail
 * rather than a premise. The filesystem is the first mount; a git host or an http origin
 * can stand behind the same interface later.
 */

/** What a read reports, so a later write can be checked against the state it came from. */
export interface Fingerprint {
  /** Size in bytes. */
  readonly size: number;
  /** Modification time in milliseconds since the epoch. */
  readonly mtimeMs: number;
}

export interface ReadResult {
  /** The document's bytes, exactly as stored. */
  readonly bytes: Uint8Array;
  /** The same bytes decoded as UTF-8. */
  readonly text: string;
  readonly fingerprint: Fingerprint;
}

export interface StorageEntry {
  readonly name: string;
  readonly isDirectory: boolean;
  readonly isDocument: boolean;
}

export class StorageError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "StorageError";
  }
}

/** A Document is not where we were told to look. */
export class NotFound extends StorageError {
  constructor(message: string) {
    super(message);
    this.name = "NotFound";
  }
}

export interface Storage {
  /**
   * Whether this mount can be written to. A caller asks rather than guessing at the
   * mount's type, so a read-only origin is known before anyone starts typing.
   */
  readonly writable: boolean;
  /** Why a mount cannot be written to, when it cannot. */
  readonly readOnlyReason: string | undefined;
  list(directory: string): Promise<StorageEntry[]>;
  read(relativePath: string): Promise<ReadResult>;
}

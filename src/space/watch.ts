/**
 * Watching the Space. A change refreshes a Document that holds no unsaved edits; a
 * refresh over one that does is refused and the person is told. Until an interface
 * exists to tell them through, the refusal is reported to a caller.
 */

import { watch, type FSWatcher } from "node:fs";
import path from "node:path";
import { Space } from "./space.js";

export interface WatchOptions {
  /** Called when a clean Document changed on disk. */
  onRefresh(relativePath: string): void;
  /** Whether the Document at this path holds unsaved edits. */
  hasUnsavedEdits(relativePath: string): boolean;
  /** Called when a refresh was refused because the Document was dirty. */
  onRefused?(relativePath: string, reason: string): void;
}

export class SpaceWatcher {
  private watchers = new Map<string, FSWatcher>();

  constructor(private readonly space: Space, private readonly options: WatchOptions) {}

  start(): void {
    this.walk(this.space.root, this.space.root);
  }

  stop(): void {
    for (const watcher of this.watchers.values()) watcher.close();
    this.watchers.clear();
  }

  /** Report a change that arrived by other means — a test, or a file system that does not watch. */
  reportChange(absolutePath: string): void {
    const relativePath = path.relative(this.space.root, absolutePath);
    if (this.options.hasUnsavedEdits(relativePath)) {
      this.options.onRefused?.(
        relativePath,
        `${relativePath} changed on disk while it holds unsaved edits; the refresh was refused`,
      );
      return;
    }
    this.options.onRefresh(relativePath);
  }

  private walk(directory: string, root: string): void {
    let watcher: FSWatcher;
    try {
      watcher = watch(directory, {}, (_event, filename) => {
        if (filename === undefined || filename === null) return;
        this.reportChange(path.join(directory, filename.toString()));
      });
    } catch {
      return;
    }
    this.watchers.set(directory, watcher);
    for (const entry of this.space.list(path.relative(root, directory))) {
      if (entry.isDirectory) this.walk(entry.absolutePath, root);
    }
  }
}

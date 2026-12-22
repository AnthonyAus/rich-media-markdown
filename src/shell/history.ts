/**
 * One document at a time, with back and forward through the documents followed. Tabs
 * would mean several documents held dirty at once, and the write path would then have to
 * reason about which of them a staleness refusal applies to.
 */

export class DocumentHistory {
  private entries: string[] = [];
  private position = -1;

  get current(): string | undefined {
    return this.entries[this.position];
  }

  get canGoBack(): boolean {
    return this.position > 0;
  }

  get canGoForward(): boolean {
    return this.position < this.entries.length - 1;
  }

  /** Show a document. Following a link replaces what was ahead. */
  push(path: string): void {
    if (this.current === path) return;
    this.entries = this.entries.slice(0, this.position + 1);
    this.entries.push(path);
    this.position = this.entries.length - 1;
  }

  back(): string | undefined {
    if (!this.canGoBack) return this.current;
    this.position -= 1;
    return this.current;
  }

  forward(): string | undefined {
    if (!this.canGoForward) return this.current;
    this.position += 1;
    return this.current;
  }
}

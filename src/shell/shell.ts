/**
 * The shell: a file tree beside the document, the document's path in the URL, one
 * document at a time with back and forward, and a command bar holding five things.
 *
 * The shell is handed its storage, its renderer and its configuration faults rather than
 * reaching for them, so what it does can be tested without an editor or a server.
 */

import type { Candidate, Configuration } from "../config/config.js";
import type { Fault } from "../config/faults.js";
import { DocumentHistory } from "./history.js";
import type { RenderedDocument, Renderer } from "./renderer.js";
import { documentPathToHash, hashToDocumentPath } from "./url.js";

export interface ShellDeps {
  readonly root: HTMLElement;
  /** Every entry in a directory of the Space, relative paths included. */
  list(directory: string): Promise<ShellEntry[]>;
  read(relativePath: string): Promise<string>;
  render: Renderer;
  configuration(): Configuration;
  faultsFor(language: string): Promise<Fault[]>;
  hasUnsavedEdits(): boolean;
  setUnsavedEdits(dirty: boolean): void;
  onOpen?(relativePath: string): void;
  /** Resolve a link written in a document. Absent means links do nothing yet. */
  resolveLink?(target: string, containingDocument: string): string | undefined;
  /** Draws the configuration form over the file. */
  drawConfiguration?(): void;
}

export interface ShellEntry {
  readonly name: string;
  readonly relativePath: string;
  readonly isDirectory: boolean;
  readonly isDocument: boolean;
}

export type Mode = "view" | "edit";

export class Shell {
  readonly history = new DocumentHistory();
  private mode: Mode = "view";
  private rendered: RenderedDocument | undefined;
  private readonly elements: Record<string, HTMLElement> = {};

  constructor(private readonly deps: ShellDeps) {
    this.build();
  }

  get currentMode(): Mode {
    return this.mode;
  }

  get currentDocument(): string | undefined {
    return this.history.current;
  }

  private build(): void {
    const root = this.deps.root;
    root.innerHTML = "";
    const bar = el(root, "div", "command-bar");
    this.elements["mode"] = button(bar, "mode", "View", () =>
      this.setMode(this.mode === "view" ? "edit" : "view"),
    );
    this.elements["save"] = el(bar, "span", "save-state");
    this.elements["config"] = button(bar, "config", "Configure", () => {
      this.toggle("config-panel");
      this.deps.drawConfiguration?.();
    });
    this.elements["toc"] = button(bar, "toc", "Contents", () => this.toggle("toc-panel"));
    this.elements["comment"] = button(bar, "comment", "Comment", () => this.startComment());
    this.elements["comment"].setAttribute("aria-disabled", "true");
    this.elements["comment"].title = "The comment mini-chat is not decided yet (T19).";

    const body = el(root, "div", "body");
    this.elements["tree"] = el(body, "nav", "tree");
    const pane = el(body, "main", "document");
    this.elements["document"] = el(pane, "div", "document-view");
    this.elements["config-panel"] = el(body, "aside", "config-panel");
    this.elements["config-panel"].hidden = true;
    this.elements["toc-panel"] = el(body, "aside", "toc-panel");
    this.elements["toc-panel"].hidden = true;
  }

  /** The five things the bar holds, in order. Search is not among them. */
  commandBarContents(): string[] {
    return ["mode", "save", "config", "toc", "comment"].map((key) => this.elements[key]?.className ?? "");
  }

  hasSearch(): boolean {
    return Boolean(this.deps.root.querySelector('input[type="search"], [data-role="search"]'));
  }

  async start(): Promise<void> {
    await this.renderTree(".");
    const fromUrl = hashToDocumentPath(globalThis.location?.hash ?? "");
    const first = fromUrl ?? (await this.firstDocument());
    if (first !== undefined) await this.open(first, { replace: true });
    else this.showEmptySpace();
  }

  private async firstDocument(): Promise<string | undefined> {
    const entries = await this.deps.list(".");
    return entries.find((entry) => entry.isDocument)?.relativePath;
  }

  async renderTree(directory: string): Promise<void> {
    const tree = this.elements["tree"];
    if (!tree) return;
    tree.innerHTML = "";
    let entries: ShellEntry[];
    try {
      entries = await this.deps.list(directory);
    } catch (error) {
      el(tree, "p", "tree-fault").textContent = `This directory could not be listed: ${String(error)}`;
      return;
    }
    for (const entry of entries) {
      const item = el(tree, entry.isDocument ? "button" : "span", entry.isDirectory ? "tree-dir" : "tree-doc");
      item.textContent = entry.name;
      if (entry.isDocument) {
        item.dataset["path"] = entry.relativePath;
        item.addEventListener("click", () => void this.open(entry.relativePath));
      }
    }
  }

  async open(relativePath: string, options: { replace?: boolean } = {}): Promise<void> {
    if (this.deps.hasUnsavedEdits()) {
      // Only one document is ever held dirty, so this is dealt with before moving on.
      this.showNotice(`${relativePath} was not opened: this document holds unsaved edits.`);
      return;
    }
    let text: string;
    try {
      text = await this.deps.read(relativePath);
    } catch (error) {
      this.showNotice(String(error));
      return;
    }
    if (options.replace) this.history.push(relativePath);
    else this.history.push(relativePath);
    this.rendered = this.deps.render(text);
    const view = this.elements["document"];
    if (view) {
      view.innerHTML = this.rendered.html;
      this.wireLinks(view, relativePath);
    }
    this.deps.setUnsavedEdits(false);
    this.updateSaveState();
    this.updateUrl(relativePath);
    await this.decorateCodeBlocks();
    this.deps.onOpen?.(relativePath);
  }

  /** A link opens the document it names, under the Space's own rule. */
  private wireLinks(view: HTMLElement, containingDocument: string): void {
    for (const anchor of Array.from(view.querySelectorAll<HTMLElement>("a[data-link]"))) {
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        const target = anchor.dataset["link"];
        const resolve = this.deps.resolveLink;
        if (target === undefined || resolve === undefined) return;
        const resolved = resolve(target, containingDocument);
        if (resolved === undefined) {
          this.showNotice(`The link "${target}" was refused.`);
          return;
        }
        void this.open(resolved);
      });
    }
  }

  back(): void {
    const path = this.history.back();
    if (path !== undefined) void this.open(path, { replace: true });
  }

  forward(): void {
    const path = this.history.forward();
    if (path !== undefined) void this.open(path, { replace: true });
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    const toggle = this.elements["mode"];
    if (toggle) toggle.textContent = mode === "view" ? "View" : "Edit";
    this.elements["document"]?.setAttribute("data-mode", mode);
  }

  private updateSaveState(): void {
    const state = this.elements["save"];
    if (!state) return;
    state.textContent = this.deps.hasUnsavedEdits() ? "unsaved change" : "saved";
    state.dataset["dirty"] = String(this.deps.hasUnsavedEdits());
  }

  private updateUrl(relativePath: string): void {
    const hash = documentPathToHash(relativePath);
    if (globalThis.history?.replaceState) {
      globalThis.history.replaceState(null, "", hash);
    } else if (globalThis.location) {
      globalThis.location.hash = hash;
    }
  }

  private toggle(key: string): void {
    const panel = this.elements[key];
    if (panel) panel.hidden = !panel.hidden;
  }

  /** The comment affordance exists but does nothing yet: T19 is undecided. */
  private startComment(): void {
    this.showNotice("The comment mini-chat is not decided yet (T19).");
  }

  private showNotice(message: string): void {
    const view = this.elements["document"];
    if (view) el(view, "p", "notice").textContent = message;
  }

  /** A codeblock shows its source, and says plainly when nothing is mapped to it. */
  private async decorateCodeBlocks(): Promise<void> {
    const view = this.elements["document"];
    if (!view || this.rendered === undefined) return;
    const cards = Array.from(view.querySelectorAll<HTMLElement>(".card"));
    for (const [index, card] of cards.entries()) {
      const language = card.dataset["language"] ?? "";
      const faults = await this.deps.faultsFor(language);
      const nothingMapped = faults.some((fault) => fault.code === "no-candidates");
      if (!nothingMapped) continue;
      const note = el(card, "p", "unmapped");
      note.textContent = faults.find((fault) => fault.code === "no-candidates")?.fix ?? "";
      card.dataset["unmapped"] = "true";
      void index;
    }
  }

  /** The table of contents, built from the document's own headings. */
  contents(): readonly { level: number; text: string; id: string }[] {
    return this.rendered?.headings ?? [];
  }

  /** What an empty Space says: what it is, and how to configure it. */
  private showEmptySpace(): void {
    const view = this.elements["document"];
    if (!view) return;
    const configuration = this.deps.configuration();
    const languages = Object.keys(configuration.mappings);
    const servers = Object.keys(configuration.servers);
    view.innerHTML = "";
    el(view, "h2", "empty-title").textContent = "This Space holds no documents.";
    el(view, "p", "empty-body").textContent =
      `A Space is the directory this was started at. Add a .md file to it and it will appear here. ` +
      `Configuration: ${languages.length > 0 ? `languages with apps: ${languages.join(", ")}` : "no language has an app yet"}; ` +
      `${servers.length > 0 ? `servers: ${servers.join(", ")}` : "no server is configured"}.`;
  }

  /** The candidates offered for a codeblock's language, in the order written. */
  candidatesFor(language: string): readonly Candidate[] {
    return this.deps.configuration().mappings[language] ?? [];
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const node = globalThis.document.createElement(tag);
  node.className = className;
  parent.appendChild(node);
  return node;
}

/** A bar control: named by what it does, styled by what it looks like. */
function button(
  parent: HTMLElement,
  role: string,
  label: string,
  onClick: () => void,
): HTMLElement {
  const node = el(parent, "button", `bar-${role}`);
  node.textContent = label;
  node.dataset["role"] = role;
  node.addEventListener("click", onClick);
  return node;
}

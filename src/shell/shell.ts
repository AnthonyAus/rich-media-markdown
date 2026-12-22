/**
 * The shell: a file tree beside the document, the document's path in the URL, one
 * document at a time with back and forward, and a command bar holding five things.
 *
 * The shell is handed its storage, its renderer and its configuration faults rather than
 * reaching for them, so what it does can be tested without an editor or a server.
 */

import { chooseCandidate, candidatesFor } from "../config/choice.js";
import { drawChooser } from "./chooser.js";
import { Card } from "../mount/card.js";
import { Mounter, type ObserverFactory } from "../mount/mounter.js";
import { ConsentLedger } from "../mount/consent.js";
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
  /**
   * The display modes this host can show, and the one it is showing now. Absent means the host has
   * said nothing, and the shell falls back to filling the browser window itself.
   */
  displayModes?(): { available: readonly string[]; current: string };
  /** Ask the host to show the View another way. Refusing is the host's to do. */
  setDisplayMode?(mode: string): Promise<void>;
  /**
   * Write the document the person edited, against the version they read.
   *
   * `expected` is not optional in spirit: a save checked against anything other than what the
   * person was looking at cannot refuse anything, and a check that cannot refuse is theatre.
   */
  /**
   * The version a document was read as. Optional: a Space that cannot say what version it served
   * cannot be checked against, and saying so is better than inventing one.
   */
  versionOf?(relativePath: string): { size: number; mtimeMs: number } | undefined;
  save?(
    relativePath: string,
    text: string,
    expected: { size: number; mtimeMs: number },
  ): Promise<{ written: boolean; message?: string; bothVersions?: boolean }>;
  /** Resolve a link written in a document. Absent means links do nothing yet. */
  resolveLink?(target: string, containingDocument: string): string | undefined;
  /**
   * Mount one codeblock's app. Absent means cards show their source and nothing mounts —
   * which is the honest state until there is a client to the app's own server.
   */
  mount?(card: Card): Promise<void>;
  /** Ask whether an app from this server may run. Once per server, and remembered. */
  consent?(server: string): Promise<boolean>;
  /** Tell a card's app it is going away, before its frame is removed. */
  teardownCard?(card: Card): void;
  /** How a card is noticed to have come into view. Injected so a test can drive it. */
  observe?: ObserverFactory;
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
  private cards: Card[] = [];
  private mounter?: Mounter;
  readonly history = new DocumentHistory();
  private mode: Mode = "view";
  private rendered: RenderedDocument | undefined;
  /** The document as it is stored, which is also what an edit starts from. */
  private text = "";
  private dirty = false;
  /** The version this document was read as, which a save is checked against. */
  private readAs: { size: number; mtimeMs: number } | undefined;
  private readonly elements: Record<string, HTMLElement> = {};

  constructor(private readonly deps: ShellDeps) {
    // Consent is asked once per server for the life of this shell, which is the document's
    // session and no further. Remembering it longer is a decision nobody has made.
    this.consent = new ConsentLedger(async (server) => (await this.deps.consent?.(server)) ?? false);
    this.mounter = new Mounter({
      observe: this.deps.observe,
      mount: async (card) => {
        // The card's own choice, if it was toggled; otherwise what the block or the
        // configuration says. One rule, applied where the mount happens.
        const spec = card.chosen ?? card.spec;
        const permitted = await this.consent.mayMount(spec.server ?? "");
        if (permitted !== "granted") {
          card.fail(
            `Nothing was mounted: ${spec.server ?? "that server"} was not permitted to run.`,
            "Allow it, or read the source below.",
          );
          return;
        }
        if (this.deps.mount === undefined) {
          // No client to the app's own server exists yet, so there is nothing to mount.
          // Saying so is better than a frame that never appears.
          throw new Error(
            `No app can be mounted yet: nothing here speaks to ${spec.server}'s server.`,
          );
        }
        await this.deps.mount(card);
      },
      teardown: (card) => this.deps.teardownCard?.(card),
    });
    this.build();
  }

  private readonly consent: ConsentLedger;

  /** How many times a person has been asked, so "once per server" is observable. */
  get timesConsentAsked(): number {
    return this.consent.timesAsked;
  }

  /** The cards this shell has built, in document order. */
  get cards2(): readonly Card[] {
    return this.cards;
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
    this.elements["save"] = button(bar, "save", "Save", () => void this.saveCurrent());
    this.elements["save"].setAttribute("aria-disabled", "true");
    this.elements["config"] = button(bar, "config", "Configure", () => {
      this.toggle("config-panel");
      this.deps.drawConfiguration?.();
    });
    this.elements["toc"] = button(bar, "toc", "Contents", () => this.toggle("toc-panel"));
    this.elements["fullscreen"] = button(bar, "fullscreen", "Full screen", () => this.toggleFullScreen());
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
    return ["mode", "save", "config", "toc", "fullscreen", "comment"].map(
      (key) => this.elements[key]?.className ?? "",
    );
  }

  /**
   * Fill the screen, or come back.
   *
   * The host is asked first, because a host that shows this View decides how big it may be: it has
   * the last word and it tells us what it can do. A host that says nothing gets the browser's own
   * fullscreen, which fills the window rather than the page's slot — a worse answer, and better
   * than a control that does nothing.
   */
  async toggleFullScreen(): Promise<void> {
    const root = this.deps.root;
    const wanted = this.isFullScreen ? "inline" : "fullscreen";

    const modes = this.deps.displayModes?.() ?? { available: [], current: "inline" };
    if (modes.available.includes(wanted)) {
      try {
        await this.deps.setDisplayMode?.(wanted);
        // The shell asked, so the shell records what it asked for; a host that ends up elsewhere
        // says so through host-context-changed, and that corrects it.
        this.setFullScreen(wanted === "fullscreen");
        return;
      } catch {
        // The host refused; falling back is better than stopping.
      }
    }
    if (wanted === "fullscreen") {
      try {
        await root.requestFullscreen?.();
      } catch {
        this.showNotice("This host will not show the View full screen.");
      }
      return;
    }
    if (globalThis.document?.fullscreenElement) await globalThis.document.exitFullscreen?.();
  }

  get isFullScreen(): boolean {
    return this.elements["fullscreen"]?.dataset["mode"] === "fullscreen";
  }

  /** Called when the way the View is shown changes, whichever way it changed. */
  setFullScreen(on: boolean): void {
    const button = this.elements["fullscreen"];
    if (!button) return;
    button.dataset["mode"] = on ? "fullscreen" : "inline";
    button.textContent = on ? "Close" : "Full screen";
    button.setAttribute("aria-pressed", String(on));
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
    this.readAs = this.deps.versionOf?.(relativePath);
    this.text = text;
    this.rendered = this.deps.render(text);
    const view = this.elements["document"];
    if (view) {
      view.innerHTML = this.rendered.html;
      this.wireLinks(view, relativePath);
    }
    this.dirty = false;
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

  /**
   * The source of the document under the cursor changed.
   *
   * In view mode the cards re-render, because a diagram that no longer matches its block is a
   * lie on screen. In edit mode it does **not**: re-rendering on every keystroke would tear down
   * and rebuild an app while someone is mid-word, which reads as the document fighting back.
   * The edit mode's own history and an explicit save are where changes land.
   *
   * Returns whether the view was re-rendered, so a caller can tell which happened.
   */
  sourceChanged(text: string): boolean {
    if (this.mode === "edit") return false;
    const view = this.elements["document"];
    if (view === undefined) return false;
    this.rendered = this.deps.render(text);
    view.innerHTML = this.rendered.html;
    void this.decorateCodeBlocks();
    return true;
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
    if (mode === "edit") this.showEditor();
    else this.showRendered();
  }

  /**
   * The editor is the document's own text in a field.
   *
   * Not a rich editor on purpose: a rich editor keeps its own model of the document and writes
   * back what it can serialise, which re-flows the file — a round trip through milkdown changes
   * CRLF endings and re-wraps. The text in a field is the text in the file, so what a person
   * reads is what gets written and nothing else moves.
   */
  private showEditor(): void {
    const view = this.elements["document"];
    if (!view) return;
    view.innerHTML = "";
    const field = globalThis.document.createElement("textarea");
    field.className = "editor";
    field.value = this.text;
    field.setAttribute("spellcheck", "false");
    field.addEventListener("input", () => {
      this.text = field.value;
      this.dirty = true;
      this.deps.setUnsavedEdits(true);
      this.updateSaveState();
    });
    view.appendChild(field);
    field.focus();
  }

  private showRendered(): void {
    const view = this.elements["document"];
    if (!view || this.rendered === undefined) return;
    view.innerHTML = this.rendered.html;
    this.wireLinks(view, this.currentDocument ?? "");
  }

  /** Write what is in the field, or say why it cannot be. */
  async saveCurrent(): Promise<void> {
    const path = this.currentDocument;
    if (path === undefined) return;
    const expected = this.readAs ?? this.deps.versionOf?.(path);
    if (expected === undefined) {
      this.showNotice("This Space does not say what version it served, so a save cannot be checked.");
      return;
    }
    const result = await this.deps.save?.(path, this.text, expected);
    if (result === undefined) return;
    if (result.written) {
      this.dirty = false;
      this.deps.setUnsavedEdits(false);
    } else if (result.bothVersions) {
      this.showNotice(result.message ?? "The document changed underneath; choose a version.");
    } else {
      this.showNotice(result.message ?? "The document was not written.");
    }
    this.updateSaveState();
  }

  private updateSaveState(): void {
    const state = this.elements["save"];
    if (!state) return;
    const dirty = this.dirty || this.deps.hasUnsavedEdits();
    state.textContent = dirty ? "Save (unsaved)" : "Save";
    state.dataset["dirty"] = String(dirty);
    state.setAttribute("aria-disabled", String(!dirty));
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

    // The document is going, whatever happens next: cards are told before they are removed.
    this.mounter?.teardownDocument();
    this.cards.length = 0;

    const elements = Array.from(view.querySelectorAll<HTMLElement>(".card"));
    for (const element of elements) {
      const language = element.dataset["language"] ?? "";
      const source = element.querySelector(".src")?.textContent ?? "";
      const faults = await this.deps.faultsFor(language);
      const unmapped = faults.find((fault) => fault.code === "no-candidates");
      const meta = element.dataset["meta"] ?? "";

      // The control is drawn whether or not there is anything to choose: "no app mapped" is
      // an answer, and an absent control would read as an oversight rather than a state.
      const chooser = drawChooser({
        card: element,
        language,
        candidates: candidatesFor(this.deps.configuration(), language),
        chosen: chooseCandidate(this.deps.configuration(), language, meta),
        noAppsFix: unmapped?.fix,
        onChoose: (candidate) => this.choose(element, language, candidate),
      });

      if (unmapped !== undefined) {
        const note = el(element, "p", "unmapped");
        note.textContent = unmapped.fix;
        // Nothing is mapped, so there is nothing to consent to and nothing to mount.
        this.cards.push(new Card({ language, meta, source }, element));
        continue;
      }

      const chosen = this.chosenCandidate(meta, language);
      const card = new Card(
        {
          language,
          meta: element.dataset["meta"] ?? "",
          source,
          server: chosen?.server,
          uri: chosen?.uri,
        },
        element,
      );
      this.cards.push(card);
      if (this.mounter !== undefined && chosen?.server !== undefined) {
        this.mounter.watch(card);
      }
    }
  }

  /**
   * Which candidate a block's info string names.
   *
   * `app=` names a *language*, not a server: it says which app the block wants mounted, and
   * the mappings say which servers offer that language. Naming something unmapped is left
   * alone rather than silently replaced — the block asked for a thing and we say so.
   */
  /**
   * A choice was made, and it belongs to **this card and no further**.
   *
   * It is not written back to the info string and it does not mark the document dirty. Both
   * follow from the same decision: a choice that is not written is not a change to the
   * document, and marking one dirty would be a promise the save cannot keep — the person would
   * press Save and nothing would change.
   *
   * What loads is the default: the first candidate the configuration offers for that language,
   * or the one the block names if it names one.
   */
  private choose(element: HTMLElement, language: string, candidate: Candidate): void {
    element.dataset["chosenServer"] = candidate.server;
    // Recorded against the card, not the language: the toggle is about *this* fence, so a
    // second block in the same language is untouched by it and keeps its own default.
    const card = this.cards.find((c) => c.element === element);
    if (card !== undefined) card.chosen = candidate;
    this.updateSaveState();
  }

  /** What each card has chosen. A card that has not been touched has chosen nothing. */
  get choicesByCard(): readonly { card: Card; chosen: Candidate | undefined }[] {
    return this.cards.map((card) => ({ card, chosen: card.chosen }));
  }

  private chosenCandidate(meta: string, language: string): Candidate | undefined {
    // The same rule a mount tool applies, so a card cannot mount something other than what
    // the block named.
    return chooseCandidate(this.deps.configuration(), language, meta);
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

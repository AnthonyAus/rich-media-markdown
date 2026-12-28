/**
 * The shell: a file tree beside the document, the document's path in the URL, one
 * document at a time with back and forward, and a command bar holding five things.
 *
 * The shell is handed its storage, its renderer and its configuration faults rather than
 * reaching for them, so what it does can be tested without an editor or a server.
 */

import type { Candidate, Configuration } from "../config/config.js";
import { chooseCandidate, candidatesFor } from "../config/choice.js";
import type { Fault } from "../config/faults.js";
import { drawChooser } from "./chooser.js";
import type { FormatKind } from "../editor/format.js";
import type { TableKind } from "../editor/table-edit.js";
import { conceptPrompt, conceptStageLabel } from "./concept.js";
import { PinStore, drawPins } from "./pins.js";

/** How big the picker grid is: enough to reach for, small enough to be a grid. */
const PICKER_ROWS = 8;
const PICKER_COLUMNS = 10;
import { drawIcon, type IconName } from "./icons.js";
import { Card } from "../mount/card.js";
import {
  DASHBOARD_LANGUAGE,
  cellAddress,
  findFences,
  moveCell,
  parseDashboard,
  serialiseLayout,
  spliceBody,
  type DashboardCell,
  type DashboardLayout,
} from "../dashboard/layout.js";
import { buildCanvas, renderCellFault, renderFenceFault, type Canvas } from "../dashboard/canvas.js";
import { extractSection } from "../dashboard/paragraph.js";
import { Mounter, type ObserverFactory } from "../mount/mounter.js";
import { ConsentLedger } from "../mount/consent.js";
import { DocumentHistory } from "./history.js";
import type { RenderedDocument, Renderer } from "./renderer.js";
import { createMilkdownEditor, type MilkdownEditor } from "../editor/edit.js";
import type { BlockGroup } from "../editor/vim-edit.js";
import { VimController, type VimActions } from "./vim/controller.js";
import type { Intent as VimIntent, SurroundTarget } from "./vim/parser.js";
import type { VimMotion } from "../editor/vim-edit.js";
import type { Compiled, Hit, SubstituteCommand } from "./vim/search.js";
import { compilePattern, findMatches, parseSubstitute, expandReplacement } from "./vim/search.js";
import { addSurround, changeSurround, deleteSurround } from "./vim/surround.js";
import { ViewSurface } from "./vim/viewops.js";
import { walkWord, wordAt as vimWordAt } from "./vim/words.js";
import type { FlatEdit } from "./vim/flatedits.js";
import { applyEditsToString, caretAfterEdits, shiftEdits } from "./vim/flatedits.js";
import { createTextSurface, type TextSurface } from "../editor/text-surface.js";
import { documentPathToHash, hashToDocumentPath } from "./url.js";

/**
 * The frame the menu is answered to, which is the window rather than the document: a press anywhere
 * in the card, including outside the panes, is what should close a menu.
 */
/**
 * The word under a point, through the browser's own caret geometry — where it exists. A frame
 * without that geometry gets nothing, and the placement falls back to selection alone: a gap said,
 * not papered over with invented coordinates.
 */
function wordAt(x: number, y: number): string | undefined {
  const doc = globalThis.document as Document & {
    caretRangeFromPoint?: (px: number, py: number) => Range | null;
  };
  const range = doc.caretRangeFromPoint?.(x, y);
  if (range === undefined || range === null) return undefined;
  const node = range.startContainer;
  if (node.nodeType !== 3) return undefined;
  const text = node.textContent ?? "";
  const offset = range.startOffset;
  const before = text.slice(0, offset).match(/\S*$/)?.[0] ?? "";
  const after = text.slice(offset).match(/^\S*/)?.[0] ?? "";
  const word = `${before}${after}`.trim();
  return word.length > 0 ? word : undefined;
}

function aboveFrame(): {
  addEventListener: (name: string, f: (event: Event) => void) => void;
  removeEventListener: (name: string, f: (event: Event) => void) => void;
} {
  // A frame with nothing to listen on is a frame with nothing listening, and a menu that threw
  // because the test double had no window would be a menu that throws in a test double.
  const whole = (globalThis as unknown as {
    addEventListener?: (n: string, f: (e: Event) => void) => void;
    removeEventListener?: (n: string, f: (e: Event) => void) => void;
  });
  const quiet = { addEventListener: () => {}, removeEventListener: () => {} };
  if (whole.addEventListener === undefined || whole.removeEventListener === undefined) return quiet;
  const view = globalThis as unknown as {
    window?: {
      addEventListener: (n: string, f: (e: Event) => void) => void;
      removeEventListener: (n: string, f: (e: Event) => void) => void;
    };
  };
  return view.window ?? (whole as { addEventListener: (n: string, f: (e: Event) => void) => void; removeEventListener: (n: string, f: (e: Event) => void) => void });
}

/** What one answer of the edit record says: notes counted, and the document's version right now. */
/** One thing said under a comment, as it comes back from the board. */
export interface CommentReplyView {
  readonly commentId: string;
  readonly text: string;
}

export interface EditRecordStatus {
  readonly notesTotal: number;
  readonly size?: number | undefined;
  readonly mtimeMs?: number | undefined;
}

/**
 * Where a dashboard fence lands in the document, whichever surface put it there.
 *
 * The view renders a fence as a card with the source under `.src`; milkdown's rich surface renders
 * it as its own `pre` with a `code` inside. Both are the fence, and a board has to be found in
 * either, because a person arranges one in the rich surface and reads one in the view.
 */
const DASHBOARD_SELECTOR =
  '.card[data-language="rich-media-dashboard"], pre[data-language="rich-media-dashboard"]';

/**
 * A block's own text, whichever surface put it on screen.
 *
 * The view's renderer puts it under `pre.src`; milkdown's editor leaves it in a `code`. Reading
 * the wrong one of the two is not a small mistake: an empty string is a fence that parses as
 * nothing at all, and a board would be reported as broken on the one surface it can be arranged on.
 */
function blockSource(element: HTMLElement): string {
  const held = element.querySelector<HTMLElement>(".src") ?? element.querySelector<HTMLElement>("code");
  return held?.textContent ?? "";
}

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
  /**
   * The edit record beside a document. Absent means this host cannot mark edits, and the shell
   * simply does not ask. `acquireEdit` answers with the reason the edit was refused — or nothing,
   * when it was taken; the holder is named by whoever wires these, not by the shell.
   */
  acquireEdit?(relativePath: string): Promise<string | undefined>;
  releaseEdit?(relativePath: string): Promise<void>;
  /** What the record and the document say now, so a poller can compare against what it last saw. */
  editStatus?(relativePath: string): Promise<EditRecordStatus | undefined>;
  /** How often to ask while editing. A detail of wiring, defaulted where the poller is built. */
  editPollIntervalMs?: number;
  /**
   * Comment traffic: a question goes out through `sendComment` and answers come back read by id.
   * Absent means this host cannot carry them, and the box says so rather than pretending to send.
   */
  sendComment?(ask: { document: string; anchor: string; body: string }): Promise<string>;
  fetchReplies?(ids: readonly string[]): Promise<readonly CommentReplyView[]>;
  dropComment?(id: string): Promise<void>;
  /** How often open threads are asked for answers. Defaulted where the poller is built. */
  commentPollIntervalMs?: number;
  /**
   * The document the mount asked for, when the host delivered the call's own arguments. Absent
   * means the View was opened without one, and the Space's own order decides.
   */
  initialDocument?(): Promise<string | undefined>;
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
  /**
   * Ask the host to carry a link that leaves the Space, the address in hand. Absent means such links go nowhere:
   * the shell cannot open a browser nor fetch the wide web from inside a frame a host placed here. Returns whether
   * the host took it, and when it did not, what it said — words the shell puts where they can be read.
   */
  openOutside?(url: string): Promise<{ opened: boolean; message?: string }>;
  /**
   * Resolve a link written in a document. Absent means links do nothing yet.
   *
   * Async, because the one rule for a markdown reference lives on the server — a tool and a
   * followed link resolve the same way, and a second rule here would be a second answer.
   * What comes back is either the path the Space settled on, or its own words about why it
   * could not: a refusal repeated as a generic sentence loses the only part worth reading.
   */
  resolveLink?(
    target: string,
    containingDocument: string,
  ): Promise<string | { readonly path?: string; readonly message?: string } | undefined>;
  /**
   * Mount one codeblock's app. Absent means cards show their source and nothing mounts —
   * which is the honest state until there is a client to the app's own server.
   */
  mount?(card: Card): Promise<void>;
  /**
   * Put an offer in the Space's queue of concepts asked for from highlighted words.
   *
   * An app inside a card cannot start a turn in a chat the person is having, so what it leaves is
   * a record that waits: durable, and acted on by an agent turn or by the person asking for one.
   * Rejection surfaces here — a queue that refused must not be drawn as a pin that was kept.
   * Absent means nothing can be offered, which is said rather than pretended.
   */
  offerConcept?(offer: { document: string; anchor: string; body: string; prompt: string }): Promise<void> | void;
  /** What the harness is called, for the words on a button that sends to it. */
  harnessName?(): string;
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

/**
 * How a Document is edited while in Edit Mode: as what it means, or as the text it is.
 *
 * Beside `Mode` rather than a third value of it. Edit Mode means "the position where a change may
 * be written", and every safety rule hangs off that meaning; the surface is a question about how
 * the document is shown *inside* it, and folding the two together would put it into every place
 * asking whether a save is allowed.
 */
export type Surface = "rich" | "verbatim";

export class Shell {
  private cards: Card[] = [];
  /**
   * The boards this document holds, in the order their fences appear, and the bodies any of them
   * has been moved into but not yet saved.
   *
   * A move is held here rather than written anywhere: T11's rule is that nothing reaches the disk
   * until someone has said save, and a cell that moved under the hand has not said anything yet.
   */
  private dashboards: { element: HTMLElement; ordinal: number; layout: DashboardLayout; canvas: Canvas }[] = [];
  private readonly dashboardBodies = new Map<number, string>();
  /** The body each move replaced, oldest first. This session's history, and no further. */
  private readonly movesUndo: { ordinal: number; body: string | undefined }[] = [];
  private mounter?: Mounter;
  readonly history = new DocumentHistory();
  private mode: Mode = "view";
  private rendered?: RenderedDocument;
  /** The document as it is stored, which is also what an edit starts from. */
  private text = "";
  private dirty = false;
  /** Vim's furniture and keyboard contract, raised by the chord while a document is open. */
  private vim?: VimController | undefined;
  /** The last search's hits and where the travel keys stand among them, per surface. */
  private vimHits: Hit[] = [];
  private vimActiveHit = -1;
  private vimCompiled: Compiled | undefined;
  private vimBackward = false;
  /** What a `c` flag is waiting on: how many questions remain. */
  private vimConfirm: { count: number } | undefined;
  /** The pane the view-mode walks read, cached until the pane itself is replaced. */
  private vimView?: HTMLElement | undefined;
  private vimViewIndex?: ViewSurface | undefined;
  private editor?: MilkdownEditor | undefined;
  /** Which surface the document is being edited through. */
  private surface: Surface = "rich";
  /** The surface each document was last edited through, within this session and no further. */
  private readonly surfacesByDocument = new Map<string, Surface>();
  private textSurface?: TextSurface | undefined;
  /** Where each surface last left the caret in this document, within this session. */
  private readonly caretBySurface: Partial<Record<Surface, number>> = {};
  /** The version this document was read as, which a save is checked against. */
  private readAs?: { size: number; mtimeMs: number } | undefined;
  // The edit-mark machinery: whether the document carries our swap file, the timer asking whether
  // anything changed, and the versions and note counts already answered for.
  private holdingLock = false;
  private lockTimer?: ReturnType<typeof setInterval> | undefined;
  private acknowledgedFingerprint = "";
  private acknowledgedNotes = 0;
  private lastFingerprint = "";
  private lastNotes = 0;
  private changeBanner?: HTMLElement | undefined;
  private reloadingOver = false;
  // Comment mode and its live threads: questions on their way out, answers waited for by id, and
  // one shared timer asking every open thread at once.
  private commenting = false;
  private cursorBadge: HTMLElement | undefined = undefined;
  private stopBadgeFollow: (() => void) | undefined = undefined;
  private readonly threads: { id: string; el: HTMLElement; seen: Set<string> }[] = [];
  private threadTimer?: ReturnType<typeof setInterval> | undefined;
  /**
   * The document the View was opened on, which "return to home" goes back to.
   *
   * It is the first document opened and never changes after that: following links, going back and
   * editing all move away from it, and the whole point of the control is that it does not.
   */
  private home?: string | undefined;
  private stopWatchingFormat?: (() => void) | undefined;
  private readonly pins = new PinStore();
  /** What was last highlighted, and the document it was highlighted in. */
  private selection?: { text: string; from: string } | undefined;
  private readonly elements: Record<string, HTMLElement | undefined> = {};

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
          throw new Error(`No app can be mounted yet: nothing here speaks to ${spec.server}'s server.`);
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
    this.elements["command-bar"] = bar;
    // Where you have been comes first: a Space explored through links is a place with no way out
    // of it otherwise, and a document reached by clicking is a document you have to find again.
    this.elements["back"] = button(
      bar,
      "back",
      "Back to the document you came from",
      () => this.back(),
      "arrow-left",
    );
    this.elements["home"] = button(
      bar,
      "home",
      "Return to the document this was opened at",
      () => this.goHome(),
      "house",
    );
    // What is on screen was read at one moment, and documents keep being written by everyone
    // but this view. The door back to the disk sits with the doors.
    this.elements["reload"] = button(
      bar,
      "reload",
      "Reload the document from disk",
      () => void this.reloadNow(),
      "refresh-cw",
    );
    this.elements["mode"] = button(bar, "mode", "Edit", () => {
      const was = this.mode;
      this.rememberUndo(() => this.setMode(was));
      this.setMode(was === "view" ? "edit" : "view");
    }, "pencil");
    this.elements["save"] = button(bar, "save", "Save", () => void this.saveCurrent(), "save");
    this.elements["save"].setAttribute("aria-disabled", "true");
    // Leaving the edit and throwing it away is a different act from saving, and it needs its
    // own control: without one, the only way out of an edit is to save it.
    this.elements["abort"] = button(bar, "abort", "Abort the edit", () => this.abortEditing(), "x");
    this.elements["abort"].hidden = true;
    // Edit Mode holds two surfaces over one document, and the control that moves between them sits
    // with the other acts on the file. Named for what a click will do, like the mode button is,
    // and drawn only while there are two things to choose between.
    this.elements["surface"] = button(bar, "surface", "Show the document's own text", () =>
      this.setSurface(this.surface === "rich" ? "verbatim" : "rich"),
    "code");
    this.elements["surface"].hidden = true;
    this.elements["surface"].dataset["surface"] = "rich";
    this.elements["config"] = button(bar, "config", "Configure", () => {
      this.toggle("config-panel");
      this.deps.drawConfiguration?.();
    }, "layout-grid");
    // Read when pressed rather than when built: the bar is drawn before the body below it exists, so
    // naming the column here would be naming something not yet made.
    this.elements["files"] = button(bar, "files", "Show the files in this Space", () => {
      const tree = this.elements["tree"];
      if (tree === undefined) return;
      tree.hidden = !tree.hidden;
      this.elements["files"]?.setAttribute("aria-pressed", String(!tree.hidden));
    }, "folder");
    this.elements["files"].setAttribute("aria-pressed", "false");
    // Drawn when it is asked for, not when the panel was built: the aside exists empty at this
    // point and holds nothing until a document has been read. Opening it is the moment the
    // headings are wanted, so it is where they are collected.
    this.elements["toc"] = button(bar, "toc", "Contents", () => this.toggleContents(), "list");
    this.elements["fullscreen"] = button(
      bar,
      "fullscreen",
      "Full screen",
      () => this.toggleFullScreen(),
      "presentation",
    );
    this.elements["comment"] = button(
      bar,
      "comment",
      "Add a comment",
      () => this.toggleCommentMode(),
      "message-square",
    );
    this.elements["comment"].setAttribute("aria-pressed", "false");
    this.setMode("view");
    // Registered once the buttons exist: pressing Escape should walk back through the bar's acts,
    // and only being able to recognise them as the bar's is what makes "the last thing I did" mean
    // anything. Typing is left alone — Escape inside a field is for leaving the field.
    globalThis.document.addEventListener("keydown", (event) => {
      const pressed = event as unknown as { key: string; target: EventTarget | null };
      if (pressed.key !== "Escape") return;
      if (pressed.target instanceof HTMLElement) {
        const writing = pressed.target.tagName;
        if (writing === "TEXTAREA" || writing === "INPUT" || pressed.target.isContentEditable) return;
      }
      const last = this.undone.pop();
      if (last === undefined) return;
      event.preventDefault();
      void last();
    });
    const body = el(root, "div", "body");
    this.elements["tree"] = el(body, "nav", "tree");
    // Shut to begin with: nothing here has been chosen by anyone yet, and a list of every file in the Space
    // in front of a document someone opened to read it is a decision made for them.
    this.elements["tree"].hidden = true;
    const pane = el(body, "main", "document");
    this.elements["document"] = el(pane, "div", "document-view");
    this.elements["config-panel"] = el(body, "aside", "config-panel");
    this.elements["config-panel"].hidden = true;
    this.elements["toc-panel"] = el(body, "aside", "toc-panel");
    this.elements["toc-panel"].hidden = true;
    this.buildFormatBar();
    this.buildSelectionMenu();
    // Vim joins the bar where the format bar joins: one more line under the controls, shown only
    // while the mode is up, answering one chord that Escape also answers.
    const commandBar = this.elements["command-bar"];
    if (commandBar !== undefined) {
      this.vim = new VimController({
        commandBar,
        modeButton: () => this.elements["mode"],
        actions: () => ({
          run: (intent: VimIntent) => this.runVim(intent),
          notice: (text) => this.showNotice(text),
        }),
        onLeave: () => this.dropVimSearch(),
      });
      this.vim.install();
    }
  }

  /**
   * The formatting palette, which is the command bar's own second line and is only ever on screen
   * while the document is being written: offered over a document being read it would be a promise
   * to change something on show.
   */
  /**
   * The control that puts a table in, and the grid you drag across to say how big.
   *
   * Word's picker, because it is the one that teaches itself: pressing the button and dragging over
   * squares that light up says "three by four" without a word, and the number is shown beside it
   * for the moment a drag is not enough. Released over a square, the table is put in.
   */
  private buildTablePicker(bar: HTMLElement): void {
    const holder = el(bar, "div", "format-table-picker");
    const button = el(holder, "button", "format-button") as HTMLButtonElement;
    button.type = "button";
    button.dataset["format"] = "insert-table";
    button.setAttribute("data-active", "false");
    name(button, "Insert a table");
    drawIcon(button, "table");

    const grid = el(holder, "div", "table-grid");
    grid.hidden = true;
    const sized = el(grid, "div", "table-grid-size");
    const cells: HTMLElement[] = [];
    for (let row = 0; row < PICKER_ROWS; row += 1) {
      for (let column = 0; column < PICKER_COLUMNS; column += 1) {
        const cell = el(grid, "button", "table-grid-cell") as HTMLButtonElement;
        cell.type = "button";
        cell.dataset["row"] = String(row);
        cell.dataset["column"] = String(column);
        // A square is pointed at, not clicked: pressing on it is how the drag ends.
        cell.addEventListener("pointerenter", () => this.lightPicker(cells, row, column, sized));
        cell.addEventListener("pointerdown", () => this.insertTable(row + 1, column + 1));
        cells.push(cell);
      }
    }

    button.addEventListener("pointerdown", () => {
      grid.hidden = false;
    });
    // Away from the picker, it goes: a grid left open over the document would be a promise of a
    // table that is not coming.
    globalThis.document.addEventListener("pointerdown", (event) => {
      if (holder.contains(event.target as Node)) return;
      grid.hidden = true;
    });
  }

  private lightPicker(cells: HTMLElement[], row: number, column: number, sized: HTMLElement): void {
    for (const cell of cells) {
      const lit = Number(cell.dataset["row"]) <= row && Number(cell.dataset["column"]) <= column;
      cell.dataset["lit"] = lit ? "true" : "false";
    }
    sized.textContent = `${row + 1} × ${column + 1}`;
  }

  private insertTable(rows: number, columns: number): void {
    this.editor?.table({ insert: { row: rows, col: columns } });
    (this.elements["format-bar"]?.querySelectorAll<HTMLElement>(".table-grid-cell") ?? []).forEach(
      (cell) => {
        cell.dataset["lit"] = "false";
      },
    );
    const grid = this.elements["format-bar"]?.querySelector<HTMLElement>(".table-grid");
    if (grid) grid.hidden = true;
    this.refreshFormat();
  }

  /**
   * What can be done with the table under the caret.
   *
   * Drawn and hidden rather than built when needed: these controls belong to a table, and a strip
   * that grew and shrank as the caret moved through a document would move the things under the
   * person's hand with it.
   */
  private buildTableControls(bar: HTMLElement): void {
    const group = el(bar, "div", "format-table");
    group.hidden = true;
    this.elements["format-table"] = group;
    const press = (role: string, label: string, icon: IconName, kind: TableKind): void => {
      const control = el(group, "button", "format-button") as HTMLButtonElement;
      control.type = "button";
      control.dataset["format"] = role;
      name(control, label);
      drawIcon(control, icon);
      control.addEventListener("click", () => {
        this.editor?.table(kind);
        this.refreshFormat();
      });
    };
    press("row-before", "Add a row above", "row-before", "row-before");
    press("row-after", "Add a row below", "row-after", "row-after");
    press("col-before", "Add a column to the left", "col-before", "col-before");
    press("col-after", "Add a column to the right", "col-after", "col-after");
    press("row-remove", "Remove this row", "row-remove", "row-remove");
    press("col-remove", "Remove this column", "col-remove", "col-remove");
  }

  /**
   * What a right-click over a highlighted selection offers.
   *
   * One entry, because one thing can be done with a selection here and a menu of things that cannot
   * is a menu nobody uses. Drawn at the pointer rather than at the selection: a menu that appears
   * away from where the click was reads as belonging to something else.
   */
  private buildSelectionMenu(): void {
    const menu = el(this.elements["command-bar"]!.parentElement!, "div", "concept-menu");
    menu.hidden = true;
    this.elements["concept-menu"] = menu;

    const item = el(menu, "button", "concept-menu-item") as HTMLButtonElement;
    item.type = "button";
    item.textContent = "Add concept";
    item.addEventListener("click", () => {
      menu.hidden = true;
      this.openConceptForm(this.selection?.text ?? "", this.selection?.from ?? "");
    });

    // Capturing, and on the document rather than on a pane: a right-click is answered or it is
    // answered by the browser, and a listener that loses the race leaves the browser's menu over
    // ours. Bubbling from one pane also misses whatever the pane has since put in its place.
    const page = globalThis.document;
    page.addEventListener(
      "contextmenu",
      (event) => {
        const target = event.target as Node | null;
        // A right-click on the menu itself is the menu's business.
        if (target !== null && menu.contains(target)) return;
        // So is a right-click in a textarea being written into: the words there are not the
        // document's, and the system's own editing menu is the right answer over them. Both
        // doors to this menu say the same thing — the keyboard's has always refused a textarea,
        // and the pointer agreeing late is how a concept got offered from words the file never
        // held.
        if (target instanceof HTMLElement && target.tagName === "TEXTAREA") return;
        // Every right-click anywhere in the frame is answered here, whatever the selection holds
        // and wherever in the frame it lands: the pane alone was too narrow a claim, since a
        // right-click a little off the words — on the bar, the tree, the gutter — is still a
        // right-click on the card, and one the OS answers with Look Up when we stay quiet.
        event.preventDefault();
        event.stopPropagation();
        const point = event as unknown as { clientX: number; clientY: number };
        this.presentSelectionMenu(point.clientX, point.clientY);
      },
      true,
    );

    // A keyboard door into the same menu. The ContextMenu key and Shift+F10 are the context
    // menu's own keys; Cmd/Ctrl+Shift+M is the laptop keyboard's version of the gesture, the
    // way a comment on a selection is asked for elsewhere. Where the operating system answers
    // the right-click instead of us, a menu with no keyboard door has no way in at all.
    page.addEventListener("keydown", (event) => {
      const pressed = event as unknown as {
        key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; target: EventTarget | null;
      };
      const isMenuKey =
        pressed.key === "ContextMenu" ||
        (pressed.key === "F10" && pressed.shiftKey) ||
        ((pressed.metaKey || pressed.ctrlKey) && pressed.shiftKey && (pressed.key === "m" || pressed.key === "M"));
      if (!isMenuKey) return;
      // The form holds the keyboard while it is open, and a textarea is for typing into:
      // neither is a place a second menu should be torn up over.
      if (this.elements["concept-overlay"] !== undefined) return;
      if (pressed.target instanceof HTMLElement && pressed.target.tagName === "TEXTAREA") return;
      event.preventDefault();
      event.stopPropagation();
      // Placed under the selection's own box rather than at the pointer: the selection is what
      // the key was pressed over. With no range to hang from, the frame's corner is honest
      // about having nowhere better.
      let x = 8;
      let y = 8;
      try {
        const selection = globalThis.getSelection();
        if (selection !== null && selection.rangeCount > 0) {
          const rect = selection.getRangeAt(0).getBoundingClientRect();
          x = rect.left;
          y = rect.bottom + 4;
        }
      } catch {
        // A frame that refuses the question is answered by the corner.
      }
      this.presentSelectionMenu(x, y);
    });
    // The window rather than the document: a press anywhere in the frame, including outside the
    // panes, is what should close a menu.
    const above = aboveFrame();
    above.addEventListener("pointerdown", (event) => {
      if (menu.contains(event.target as Node)) return;
      menu.hidden = true;
    });
    above.addEventListener("keydown", (event) => {
      if ((event as unknown as { key: string }).key === "Escape") menu.hidden = true;
    });
  }

  /** The menu at a point: one entry when there are words, one explanation when there are not. */
  private presentSelectionMenu(x: number, y: number): void {
    const menu = this.elements["concept-menu"];
    const item = menu?.querySelector<HTMLButtonElement>(".concept-menu-item");
    if (menu === undefined || item == null) return;
    menu.style.top = `${y}px`;
    menu.style.left = `${x}px`;
    const selection = globalThis.getSelection();
    const text = selection?.toString() ?? "";
    if (text.trim().length === 0) {
      // An empty state that says nothing reads as a broken menu; one that says what to do next
      // is an answer of its own.
      item.disabled = true;
      item.textContent = "Highlight words first";
      menu.hidden = false;
      return;
    }
    item.disabled = false;
    item.textContent = "Add concept";
    this.selection = { text, from: this.currentDocument ?? "" };
    menu.hidden = false;
  }

  /**
   * The form a concept is asked for in.
   *
   * The harness is named on the button because "send" alone is a promise with no recipient: a person
   * is being asked to hand something to something, and the something should be written down.
   */
  private openConceptForm(selection: string, from: string): void {
    this.closeConceptForm();
    const harness = this.deps.harnessName?.() ?? "the harness";
    const overlay = el(this.elements["command-bar"]!.parentElement!, "div", "concept-overlay");
    this.elements["concept-overlay"] = overlay;

    const above = aboveFrame();
    const form = el(overlay, "div", "concept-form");
    form.setAttribute("role", "dialog");
    form.setAttribute("aria-label", "Add a concept");

    const close = el(form, "button", "concept-close") as HTMLButtonElement;
    close.type = "button";
    name(close, "Close");
    drawIcon(close, "x");
    close.addEventListener("click", () => this.closeConceptForm());

    el(form, "p", "concept-selection").textContent = selection;

    const box = el(form, "textarea", "concept-box") as HTMLTextAreaElement;
    box.placeholder = "Enter a description of the concept to add and place";
    box.setAttribute("aria-label", "Description of the concept");

    const send = el(form, "button", "concept-send") as HTMLButtonElement;
    send.type = "button";
    send.textContent = conceptStageLabel("ask", harness);
    send.addEventListener("click", () => {
      const prompt = conceptPrompt({ selection, from, description: box.value });
      const offer = this.deps.offerConcept;
      if (offer === undefined) {
        // Nothing can be offered to, and a button that said "sent" would be a lie about a thing
        // that never left the frame.
        send.textContent = "nothing to send to";
        return;
      }
      void (async () => {
        try {
          await offer({ document: from, anchor: selection, body: box.value.trim(), prompt });
        } catch {
          // The queue refused: say so plainly rather than draw a pin where no offer was kept.
          send.textContent = conceptStageLabel("failed", harness);
          return;
        }
        // Queued as well as drawn: the words carry what was asked for, and a pin is how they are
        // still there when the queue is out of sight.
        this.pins.add({ document: from, anchor: selection, body: box.value.trim() || selection });
        this.drawPins();
        send.textContent = conceptStageLabel("queued", harness);
        // The offering is the whole of what this can do, so the form says so and gets out of the way.
        setTimeout(() => this.closeConceptForm(), 1200);
      })();
    });

    // Escape closes it, because a form over a document that can only be dismissed by finding its
    // corner is a form people give up on.
    const onKey = (event: Event) => {
      if ((event as unknown as { key: string }).key !== "Escape") return;
      // Taken off as soon as it has answered: a form opened and closed five times would be listening
      // five times, and the fifth Escape would close something that is not there.
      above.removeEventListener("keydown", onKey);
      this.closeConceptForm();
    };
    above.addEventListener("keydown", onKey);
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) this.closeConceptForm();
    });
    box.focus();
  }

  private closeConceptForm(): void {
    const overlay = this.elements["concept-overlay"];
    if (overlay === undefined) return;
    overlay.remove();
    this.elements["concept-overlay"] = undefined;
  }

  private refreshFormat(): void {
    const bar = this.elements["format-bar"];
    const state = this.editor?.formatState();
    if (bar === undefined || state === undefined) return;
    for (const control of bar.querySelectorAll<HTMLElement>(".format-button")) {
      const role = control.dataset["format"] ?? "";
      const applied =
        role === "bold" ? state.bold
        : role === "italic" ? state.italic
        : role === "strike" ? state.strike
        : role === "code" ? state.code
        : role === "link" ? state.link
        : role === "bullet-list" ? state.bulletList
        : role === "ordered-list" ? state.orderedList
        : role === "quote" ? state.quote
        : false;
      control.setAttribute("data-active", applied ? "true" : "false");
    }
    // The rule is a thing put in the document rather than a thing held, so it is never lit.
    const picker = bar.querySelector<HTMLSelectElement>(".format-heading");
    if (picker) picker.value = String(state.heading);
  }

  private buildFormatBar(): void {
    const bar = el(this.elements["command-bar"]!, "div", "format-bar");
    bar.hidden = true;
    this.elements["format-bar"] = bar;

    const press = (role: string, label: string, kind: FormatKind, draw: (host: HTMLElement) => void): void => {
      const control = el(bar, "button", "format-button") as HTMLButtonElement;
      control.type = "button";
      control.dataset["format"] = role;
      control.setAttribute("data-active", "false");
      name(control, label);
      draw(control);
      control.addEventListener("click", () => {
        this.editor?.format(kind);
        this.refreshFormat();
      });
    };
    // Bold, italic and struck are letters rather than pictures, which is what a document editor has
    // always made of them: the letter is drawn the way it makes the words.
    const letter = (text: string, style: string) => (host: HTMLElement) => {
      const span = el(host, "span", `format-glyph format-${style}`);
      span.textContent = text;
    };

    press("bold", "Bold", "bold", letter("B", "bold"));
    press("italic", "Italic", "italic", letter("I", "italic"));
    press("strike", "Strikethrough", "strike", letter("S", "strike"));
    press("code", "Inline code", "code", (host) => drawIcon(host, "code"));
    press("bullet-list", "Bulleted list", "bullet-list", (host) => drawIcon(host, "list"));
    press("ordered-list", "Numbered list", "ordered-list", (host) => drawIcon(host, "list-ordered"));
    press("quote", "Quote", "quote", (host) => drawIcon(host, "quote"));
    press("link", "Link", "link", (host) => drawIcon(host, "link"));
    press("rule", "Rule", "rule", (host) => drawIcon(host, "minus"));
    this.buildTablePicker(bar);
    this.buildTableControls(bar);

    // A heading is a level, so it is a picker and not a toggle: which level a heading is at is
    // something to be told, and a button cannot say it.
    const picker = el(bar, "select", "format-heading") as HTMLSelectElement;
    picker.setAttribute("aria-label", "Heading level");
    for (const [value, label] of [
      [0, "Paragraph"],
      [1, "Heading 1"],
      [2, "Heading 2"],
      [3, "Heading 3"],
      [4, "Heading 4"],
      [5, "Heading 5"],
      [6, "Heading 6"],
    ] as const) {
      const option = el(picker, "option", "");
      option.value = String(value);
      option.textContent = label;
    }
    picker.addEventListener("change", () => {
      this.editor?.format({ heading: Number(picker.value) });
      this.refreshFormat();
    });
  }

  /**
   * The things the bar holds, in order: two to get back out by, then the six it settled on.
   * Search is not among them.
   */
  /**
   * Vim's whole repertoire over whichever surface is showing: the model in rich edit mode, the
   * field in verbatim mode, the rendered pane while reading. Every branch ends somewhere — a
   * movement made, an edit applied, or a plain refusal said out loud. Nothing fails quietly.
   */
  private runVim(intent: VimIntent): void {
    switch (intent.kind) {
      case "motion":
        this.vimMove(intent.motion, intent.count);
        return;
      case "heading":
        this.vimHeadingStep(intent.dir);
        return;
      case "search-commit":
        this.vimSearch(intent.pattern, intent.backward);
        return;
      case "command":
        this.vimCommand(intent.name);
        return;
      case "travel":
        this.vimTravel(intent.dir);
        return;
      case "surround-add":
        this.vimSurround("add", intent.target, intent.wrapper);
        return;
      case "surround-delete":
        this.vimSurround("delete", "iw", intent.wrapper);
        return;
      case "surround-change":
        this.vimSurround("change", "iw", intent.to, intent.from);
        return;
      default:
        return;
    }
  }

  // ---- moving -------------------------------------------------------------------------------

  private vimMove(motion: VimMotion, count: number): void {
    if (this.mode === "edit" && this.surface === "rich") {
      const ops = this.editor?.vim();
      if (ops !== undefined) {
        ops.move(motion, count);
        return;
      }
    }
    if (this.mode === "edit" && this.surface === "verbatim") {
      this.vimMoveVerbatim(motion, count);
      return;
    }
    if (!this.vimScroll(motion, count)) this.vimMoveInView(motion, count);
  }

  /** Page and viewport motions move the eyes, so they scroll whichever pane is showing. */
  private vimScroll(motion: VimMotion, count: number): boolean {
    const views: readonly string[] = ["page-down", "page-up", "half-down", "half-up", "viewport-top", "viewport-middle", "viewport-bottom"];
    if (!views.includes(motion)) return false;
    const pane = this.elements["document"];
    if (pane === undefined) return true;
    const step = pane.clientHeight * Math.max(1, count);
    if (motion === "page-down") pane.scrollBy({ top: step });
    else if (motion === "page-up") pane.scrollBy({ top: -step });
    else if (motion === "half-down") pane.scrollBy({ top: step / 2 });
    else if (motion === "half-up") pane.scrollBy({ top: -step / 2 });
    else if (motion === "viewport-bottom") pane.scrollTo({ top: pane.scrollHeight });
    else if (motion === "viewport-middle") pane.scrollTo({ top: (pane.scrollHeight - pane.clientHeight) / 2 });
    else pane.scrollTo({ top: 0 });
    return true;
  }

  /** Caret walking inside the rendered pane, over its own flat text. */
  private vimMoveInView(motion: VimMotion, count: number): void {
    const view = this.ensureVimView();
    if (view === undefined) return;
    const here = view.caretPosition();
    const span = view.blockText(here.block) ?? "";
    const place = (offset: number): void => view.setCaret(here.block, offset);
    switch (motion) {
      case "left": place(Math.max(0, here.offset - count)); break;
      case "right": place(Math.min(span.length, here.offset + count)); break;
      case "word-next":
      case "word-prev":
      case "word-end":
        place(walkWord(span, here.offset, { motion, count }));
        break;
      case "line-start": place(0); break;
      case "line-end": place(span.length); break;
      case "down":
      case "up": {
        const dir = motion === "down" ? 1 : -1;
        const next = Math.max(0, Math.min(view.blockCount() - 1, here.block + dir * count));
        const nextSpan = view.blockText(next) ?? "";
        place(Math.min(here.offset, nextSpan.length));
        break;
      }
      case "top": view.setCaretAtOffset(0); break;
      case "end-of-document": view.setCaretAtOffset(view.length()); break;
      default: return;
    }
    view.scrollCaretIntoView();
  }

  /** The same walk inside the verbatim field, which holds its own caret and selection. */
  private vimMoveVerbatim(motion: VimMotion, count: number): void {
    const surface = this.textSurface;
    if (surface === undefined) return;
    const text = surface.field.value;
    const at = surface.caret();
    const lineStart = text.lastIndexOf("\n", at - 1) + 1;
    const nl = text.indexOf("\n", at);
    const lineEnd = nl === -1 ? text.length : nl;
    let target = at;
    switch (motion) {
      case "left": target = Math.max(lineStart, at - count); break;
      case "right": target = Math.min(lineEnd, at + count); break;
      case "word-next":
      case "word-prev":
      case "word-end":
        target = walkWord(text, at, { motion, count });
        break;
      case "line-start": target = lineStart; break;
      case "line-end": target = lineEnd; break;
      case "down":
      case "up": {
        const lines = text.split("\n");
        let row = 0;
        let seen = 0;
        for (let i = 0; i < lines.length; i += 1) {
          if (seen >= at) break;
          seen += lines[i]!.length + 1;
          row = i;
        }
        const nextRow = Math.max(0, Math.min(lines.length - 1, row + (motion === "down" ? 1 : -1) * count));
        let pos = 0;
        for (let i = 0; i < nextRow; i += 1) pos += lines[i]!.length + 1;
        target = Math.min(pos + (at - lineStart), pos + lines[nextRow]!.length);
        break;
      }
      case "top": target = 0; break;
      case "end-of-document": target = text.length; break;
      default: return;
    }
    surface.focus();
    surface.field.setSelectionRange?.(target, target);
  }

  private vimHeadingStep(dir: 1 | -1): void {
    const missing = dir === 1 ? "no section below" : "no section above";
    if (this.mode === "edit" && this.surface === "rich") {
      const done = this.editor?.vim().headingStep(dir) ?? false;
      if (!done) this.vim?.say(missing);
      return;
    }
    if (this.mode === "edit" && this.surface === "verbatim") {
      const surface = this.textSurface;
      if (surface === undefined) return;
      const text = surface.field.value;
      const at = surface.caret();
      const headings = [...text.matchAll(/^#+ .*/gm)].map((match) => match.index ?? 0);
      const ahead = dir === 1 ? headings.find((h) => h > at) : [...headings].reverse().find((h) => h < at);
      if (ahead === undefined) { this.vim?.say(missing); return; }
      surface.focus();
      surface.field.setSelectionRange?.(ahead, ahead);
      return;
    }
    const view = this.ensureVimView();
    if (view === undefined) return;
    const headings = view.headingBlocks();
    const here = view.caretPosition();
    const ahead = dir === 1 ? headings.find((h) => h > here.block) : [...headings].reverse().find((h) => h < here.block);
    if (ahead === undefined) { this.vim?.say(missing); return; }
    view.setCaret(ahead, 0);
    view.scrollCaretIntoView();
  }

  // ---- searching --------------------------------------------------------------------------

  private vimSearch(pattern: string, backward: boolean): void {
    const compiled = compilePattern(pattern);
    if (compiled.error !== undefined) {
      // A bad pattern leaves the last good search exactly as it stood.
      this.vim?.say(compiled.error);
      return;
    }
    this.vimCompiled = compiled;
    this.vimBackward = backward;
    if (this.mode === "edit" && this.surface === "rich") {
      const result = this.editor?.vim().search(compiled);
      if (result === undefined) { this.vim?.say("the editor is not ready"); return; }
      if ("error" in result) { this.vim?.say(result.error); return; }
      this.takeHits(result.hits);
      const hit = this.vimHits[this.vimActiveHit];
      if (hit !== undefined) {
        this.editor?.vim().highlight(this.vimHits, this.vimActiveHit);
        this.editor?.vim().gotoHit(hit);
      }
      this.reportSearch();
      return;
    }
    if (this.mode === "edit" && this.surface === "verbatim") {
      const surface = this.textSurface;
      if (surface === undefined) return;
      this.takeHits(findMatches(surface.field.value, compiled));
      const hit = this.vimHits[this.vimActiveHit];
      if (hit !== undefined) {
        surface.focus();
        surface.field.setSelectionRange?.(hit.start, hit.end);
      }
      this.reportSearch();
      return;
    }
    const view = this.ensureVimView();
    if (view === undefined) return;
    this.takeHits(findMatches(view.text(), compiled));
    const hit = this.vimHits[this.vimActiveHit];
    if (hit !== undefined) {
      view.highlight(this.vimHits, this.vimActiveHit);
      view.setCaretAtOffset(hit.start);
      view.scrollCaretIntoView();
    }
    this.reportSearch();
  }

  private takeHits(hits: Hit[]): void {
    this.vimHits = hits;
    this.vimActiveHit = hits.length === 0 ? -1 : this.vimBackward ? hits.length - 1 : 0;
  }

  private reportSearch(): void {
    if (this.vimHits.length === 0) this.vim?.say("no such match");
    else if (this.vimActiveHit < 0) this.vim?.say("match lost");
    else this.vim?.say(`${this.vimActiveHit + 1} of ${this.vimHits.length}`);
  }

  private vimTravel(dir: 1 | -1): void {
    if (this.vimHits.length === 0) { this.vim?.say("no matches to travel"); return; }
    const size = this.vimHits.length;
    this.vimActiveHit = (((this.vimActiveHit + dir) % size) + size) % size;
    const hit = this.vimHits[this.vimActiveHit]!;
    if (this.mode === "edit" && this.surface === "rich") {
      this.editor?.vim().highlight(this.vimHits, this.vimActiveHit);
      this.editor?.vim().gotoHit(hit);
    } else if (this.mode === "edit" && this.surface === "verbatim") {
      this.textSurface?.field.setSelectionRange?.(hit.start, hit.end);
    } else {
      const view = this.ensureVimView();
      if (view !== undefined) {
        // The count moves; so must the brightness, or the eye loses its place entirely.
        view.highlight(this.vimHits, this.vimActiveHit);
        view.setCaretAtOffset(hit.start);
        view.scrollCaretIntoView();
      }
    }
    this.reportSearch();
  }

  // ---- ex commands ------------------------------------------------------------------------

  private vimCommand(name: string): void {
    if (name === "toc") {
      this.toggleContents();
      return;
    }
    // Only substitutes reach the substitute reader; every other name is answered plainly.
    if (/^%?s[/@#%]/.test(name)) {
      const parsed = parseSubstitute(name);
      if (parsed.command !== undefined && parsed.error === undefined) {
        this.vimSubstitute(parsed.command);
        return;
      }
      this.vim?.say(parsed.error ?? `"${name}" is not known`);
      return;
    }
    this.vim?.say(`"${name}" is not known`);
  }

  /**
   * One substitution run. Without `c` every named match becomes one edit set, applied at once;
   * with `c` each match asks its question in turn, and what is accepted is applied together so
   * the document changes once and undoes once.
   */
  private vimSubstitute(command: SubstituteCommand): void {
    const source = this.currentFlatSource();
    if (source === undefined) { this.vim?.say("nothing to substitute into"); return; }
    const edits = this.planSubstitution(source, command);
    if (typeof edits === "string") { this.vim?.say(edits); return; }
    if (!command.confirm) {
      const applied = this.applySubstitutions(edits);
      this.vim?.say(typeof applied === "string" ? applied : `replaced ${edits.length}`);
      return;
    }
    const accepted: FlatEdit[] = [];
    const ask = (index: number): void => {
      if (index >= edits.length) {
        this.vimConfirm = undefined;
        this.vim?.interceptKeys(undefined);
        const applied = accepted.length === 0 ? "nothing replaced" : this.applySubstitutions(accepted);
        this.vim?.say(typeof applied === "string" ? applied : `replaced ${accepted.length}`);
        return;
      }
      this.vim?.say(`replace ${index + 1} of ${edits.length}? y n a q`);
      this.vimConfirm = { count: edits.length - index };
      this.vim?.interceptKeys((key) => {
        // y takes this one, n leaves it, a takes all that remain, l takes this one and stops,
        // q leaves everything after here standing — vim's own answers, in vim's own order.
        if (key !== "y" && key !== "n" && key !== "a" && key !== "l" && key !== "q" && key !== "Escape") return false;
        this.vim?.interceptKeys(undefined);
        this.vimConfirm = undefined;
        if (key === "y" || key === "l") accepted.push(edits[index]!);
        if (key === "a") accepted.push(...edits.slice(index));
        const stops = key === "q" || key === "l" || key === "Escape";
        ask(stops ? edits.length : index + 1);
        return true;
      });
    };
    ask(0);
  }

  /** The substitutions themselves: where each stands and what replaces it. Matches never cross blocks. */
  private planSubstitution(source: string, command: SubstituteCommand): FlatEdit[] | string {
    const compiled = compilePattern(command.pattern, command.ignoreCase);
    if (compiled.error !== undefined || compiled.regex === undefined) return compiled.error ?? "the pattern stands nowhere";
    const regex = new RegExp(compiled.regex.source, compiled.regex.flags);
    const edits: FlatEdit[] = [];
    const touchedLines = new Set<number>();
    for (let match = regex.exec(source); match !== null; match = regex.exec(source)) {
      const start = match.index;
      if (match[0] === "") {
        // A zero-width match still stands somewhere — a dollar sign names each line's end — so
        // it inserts its text right there; the engine is nudged past the spot so the walk moves.
        edits.push({ start, end: start, text: expandReplacement(command.replacement, "", []) });
        regex.lastIndex = start + 1;
        continue;
      }
      const end = start + match[0].length;
      const line = source.slice(0, start).split("\n").length;
      if (!command.global && touchedLines.has(line)) continue;
      touchedLines.add(line);
      edits.push({
        start,
        end,
        text: expandReplacement(command.replacement, match[0], match.slice(1).map((group) => group ?? "")),
      });
    }
    if (edits.length === 0) return "no match stands there";
    return edits;
  }

  // ---- editing ------------------------------------------------------------------------------

  /** Route accepted substitutions to the surface that owns the document, keeping history honest. */
  private applySubstitutions(edits: FlatEdit[]): { caret: number } | string {
    if (this.mode !== "edit") return "substitutions change the document: enter Edit first";
    if (this.surface === "verbatim") {
      const surface = this.textSurface;
      if (surface === undefined) return "no field is open";
      const text = surface.field.value;
      const caret = caretAfterEdits(text, edits, surface.caret());
      surface.applyEdit(applyEditsToString(text, edits), caret);
      this.markEdited();
      return { caret };
    }
    const ops = this.editor?.vim();
    if (ops === undefined) return "no editor is open";
    // Substitutions live within one block each, so each names exactly one replacement.
    const byBlock = new Map<number, FlatEdit[]>();
    for (const edit of edits) {
      const spot = ops.blockAt(edit.start);
      if (spot === null) return "a block is missing";
      const list = byBlock.get(spot.index) ?? [];
      list.push(edit);
      byBlock.set(spot.index, list);
    }
    const groups: BlockGroup[] = [];
    for (const [index, list] of byBlock) {
      const spot = ops.blockAt(list[0]!.start)!;
      groups.push({ blockIndex: index, markdown: applyEditsToString(spot.text, shiftEdits(list, spot.start)) });
    }
    const result = ops.applyBlockEdits(groups, ops.caretFlat());
    if ("error" in result) return result.error;
    this.markEdited();
    return result;
  }

  private vimSurround(kind: "add" | "delete" | "change", target: SurroundTarget | "iw", token: string, fromToken?: string): void {
    if (this.mode !== "edit") {
      this.vim?.say("surrounds change the document: enter Edit first");
      return;
    }
    const say = (text: string): void => this.vim?.say(text);
    if (this.surface === "verbatim") {
      // The field holds the file's own text, so surrounds act on it exactly as written.
      const surface = this.textSurface;
      if (surface === undefined) return;
      const range = this.surroundRange(target);
      if (range === null) { say("name a target vim can see: selected text, iw, iW, or a line"); return; }
      const text = surface.field.value;
      const result =
        kind === "add" ? addSurround(text, range.from, range.to, token, target === "line")
        : kind === "delete" ? deleteSurround(text, range.from, range.to)
        : changeSurround(text, range.from, range.to, fromToken ?? "", token);
      if (result === null) { say("nothing stands around these words"); return; }
      if ("error" in result) { say(result.error); return; }
      surface.applyEdit(result.source, result.caret);
      this.markEdited();
      say(kind === "delete" ? "surround deleted" : "surrounded");
      return;
    }
    const ops = this.editor?.vim();
    if (ops === undefined) return;
    // Rich edit mode acts on each block's own markdown: pairs stand as marks and brackets there,
    // not in the plain text the reader sees. The context names the block, its markdown, and the
    // span the target means; one block at a time, never across the gaps.
    const context = ops.surroundContext(target);
    if (context === null) { say("name a target vim can see inside one block"); return; }
    const result =
      kind === "add" ? addSurround(context.markdown, context.from, context.to, token, target === "line")
      : kind === "delete" ? deleteSurround(context.markdown, context.from, context.to)
      : changeSurround(context.markdown, context.from, context.to, fromToken ?? "", token);
    if (result === null) { say("nothing stands around these words"); return; }
    if ("error" in result) { say(result.error); return; }
    // The surround knows where its own result leaves the caret: say so, in the new document's
    // coordinates, rather than letting the old caret guess its way through.
    const applied = ops.applyBlockEdits(
      [{ blockIndex: context.index, markdown: result.source }],
      ops.caretFlat(),
      context.start + result.caret,
    );
    if ("error" in applied) { say(applied.error); return; }
    this.markEdited();
    say(kind === "delete" ? "surround deleted" : "surrounded");
  }

  /** What a surround would wrap: a mouse selection when asked, otherwise the word or line at hand. */
  private surroundRange(target: SurroundTarget | "iw"): { from: number; to: number } | null {
    const source = this.currentFlatSource();
    if (source === undefined) return null;
    let caret = 0;
    if (this.mode === "edit" && this.surface === "rich") caret = this.editor?.vim().caretFlat() ?? 0;
    else if (this.mode === "edit" && this.surface === "verbatim") caret = this.textSurface?.caret() ?? 0;
    else caret = this.ensureVimView()?.caretOffset() ?? 0;
    if (target === "selection") {
      const chosen =
        this.mode === "edit" && this.surface === "rich"
          ? this.editor?.vim().selectedRange()
          : this.ensureVimView()?.selectionRange();
      return chosen ?? null;
    }
    if (target === "line") {
      const from = source.lastIndexOf("\n", caret - 1) + 1;
      const nl = source.indexOf("\n", caret);
      return { from, to: nl === -1 ? source.length : nl };
    }
    return vimWordAt(source, caret, target === "iW");
  }

  // ---- furniture plumbing --------------------------------------------------------------------

  private currentFlatSource(): string | undefined {
    if (this.mode === "edit" && this.surface === "rich") return this.editor?.vim().text();
    if (this.mode === "edit" && this.surface === "verbatim") return this.textSurface?.field.value;
    return this.ensureVimView()?.text();
  }

  /** The rendered pane's index, rebuilt whenever the pane itself has been replaced. */
  private ensureVimView(): ViewSurface | undefined {
    // The document pane *is* the rendered view: its own children are the blocks the walk reads.
    const pane = this.elements["document"];
    if (pane === undefined) return undefined;
    if (this.vimView === pane && this.vimViewIndex !== undefined) return this.vimViewIndex;
    const indexed = new ViewSurface(pane);
    indexed.rebuild();
    this.vimView = pane;
    this.vimViewIndex = indexed;
    return indexed;
  }

  private markEdited(): void {
    this.dirty = true;
    this.deps.setUnsavedEdits(true);
    this.updateSaveState();
  }

  private dropVimSearch(): void {
    // The marks are only eyes over a document that may already have moved on: unwrapped here, and
    // emptying of hits leaves both surfaces exactly as the plain text reads.
    this.editor?.vim().highlight([], -1);
    this.vimViewIndex?.highlight([]);
    this.vimHits = [];
    this.vimActiveHit = -1;
    this.vimCompiled = undefined;
    this.vimBackward = false;
    this.vimConfirm = undefined;
    this.vimView = undefined;
    this.vimViewIndex = undefined;
    this.vim?.interceptKeys(undefined);
    this.vim?.clearStatus();
  }


  commandBarContents(): string[] {
    const held = ["back", "home", "mode", "save", "config", "toc", "fullscreen", "comment"].map(
      (key) => this.elements[key]?.className ?? "",
    );
    // While the mode is up the row's two travel controls join the inventory; they are the bar's
    // furniture only while it stands, so they leave with it.
    return [...held, ...(this.vim?.controls() ?? [])];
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
        // Asked again next time round, which is precisely the way back: the choice flips against
        // whatever state we are in now rather than returning to one remembered and possibly stale.
        this.rememberUndo(() => this.toggleFullScreen());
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

  /**
   * Let every mounted card reconsider its measure.
   *
   * The surface changing shape is the moment a size chosen for the old one stops being true — full screen and
   * back again doubles the room a diagram has and leaves it at yesterday's width unless someone asks. A card
   * left fluid by the stylesheet answers nothing here; this is only for heights an app reported.
   */
  relayoutCards(): void {
    for (const card of this.cards) card.relayout();
  }

  /** Called when the way the View is shown changes, whichever way it changed. */
  setFullScreen(on: boolean): void {
    const button = this.elements["fullscreen"];
    if (!button) return;
    button.dataset["mode"] = on ? "fullscreen" : "inline";
    // An icon says nothing about which way the control goes, so the name does: the same icon,
    // called "Close" once the View fills the screen.
    name(button, on ? "Close" : "Full screen");
    button.setAttribute("aria-pressed", String(on));
  }

  hasSearch(): boolean {
    return Boolean(this.deps.root.querySelector('input[type="search"], [data-role="search"]'));
  }

  /**
   * Retire the shell's furniture: the vim row and its ears go first, so a retired shell can never
   * answer a key meant for the one standing where it stood.
   */
  dispose(): void {
    this.vim?.dispose();
    this.vim = undefined;
  }

  async start(): Promise<void> {
    // Once, for the life of the shell: the listener watches the document, so the anchors
    // inside it can be replaced as often as the document is drawn.
    this.wireDocument();
    await this.renderTree(".");
    // What the person asked for comes first: the hash when they navigated here before, the
    // mount's argument when the host carried one, and only then the Space's own order.
    const fromUrl = hashToDocumentPath(globalThis.location?.hash ?? "");
    const mountedDoc = await this.deps.initialDocument?.();
    const first = fromUrl ?? mountedDoc ?? (await this.firstDocument());
    if (first !== undefined) await this.open(first, { replace: true });
    else this.showEmptySpace();
  }

  /**
   * The document a mounted card opens when nothing named one, which answers the same question the
   * server's `read_document` answers with a blank path: `index.md` where the root holds one, else
   * the first Document its listing puts up. One question, one answer — a card that opened somewhere
   * other than the document a bare read returned would be two rules for the same ask, and the
   * difference would show as a card that does not match what it was called for.
   */
  private async firstDocument(): Promise<string | undefined> {
    const entries = await this.deps.list(".");
    const held = entries.filter((entry) => entry.isDocument);
    const frontPage = held.find((entry) => entry.name === "index.md");
    return (frontPage ?? held[0])?.relativePath;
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
      const item = el(
        tree,
        entry.isDocument ? "button" : "span",
        entry.isDirectory ? "tree-dir" : "tree-doc",
      );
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
    // Vim belongs to one document: arriving anywhere else takes the mode down with it.
    this.vim?.leave();
    this.dropVimSearch();
    if (this.home === undefined) this.home = relativePath;
    if (options.replace) this.history.push(relativePath);
    else this.history.push(relativePath);
    this.updateNavState();
    this.readAs = this.deps.versionOf?.(relativePath);
    this.text = text;
    for (const surface of ["rich", "verbatim"] as const) delete this.caretBySurface[surface];
    this.rendered = this.deps.render(text);
    this.replacePane(this.rendered.html);
    this.dropVimSearch();
    this.dirty = false;
    this.deps.setUnsavedEdits(false);
    this.updateSaveState();
    this.updateUrl(relativePath);
    await this.decorateCodeBlocks();
    this.deps.onOpen?.(relativePath);
  }

  /**
   * Follow a link. Inside the Space it opens the document it names; a link leaving the Space is
   * the person's to open, not ours to fetch.
   */
  private async follow(target: string | undefined, containingDocument: string): Promise<void> {
    if (target === undefined) return;
    // A link may name a section, and a section is not a document: `#rule` is the document you are
    // reading, `procedure.md#step` is another document's part. The path is what the Space resolves
    // and the section is what the page scrolls to, and asking the Space about `#step` would be
    // asking it for a file that does not exist.
    const cut = target.indexOf("#");
    const path = cut === -1 ? target : target.slice(0, cut);
    const section = cut === -1 ? undefined : target.slice(cut + 1);
    if (path === "") {
      if (section !== undefined && section.length > 0) this.scrollToFile(section);
      return;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) && !path.startsWith("skill://")) {
      // A link out of the Space belongs to whoever placed this frame: asked through the protocol's own ask,
      // and answered either way — taken, or refused in words that say where the address went instead.
      const outside = this.deps.openOutside;
      if (outside === undefined) {
        this.showNotice(`"${target}" is outside this Space, so it is not opened here.`);
        return;
      }
      let answer: { opened: boolean; message?: string } | undefined;
      try {
        answer = await outside(path);
      } catch (err) {
        answer = { opened: false, message: err instanceof Error ? err.message : String(err) };
      }
      this.showNotice(answer?.opened === true
        ? `Opened "${target}" outside this window.`
        : answer?.message ?? `"${target}" is outside this Space, so it is not opened here.`);
      return;
    }
    const resolve = this.deps.resolveLink;
    if (resolve === undefined) {
      this.showNotice("This Space cannot say where that link goes.");
      return;
    }
    const said = await resolve(path, containingDocument);
    const resolved = typeof said === "string" ? said : said?.path;
    if (resolved === undefined) {
      this.showNotice(said && typeof said === "object" && said.message !== undefined
        ? said.message
        : `The link "${target}" was refused.`);
      return;
    }
    await this.open(resolved);
    if (section !== undefined && section.length > 0) this.scrollToFile(section);
  }

  /**
   * Bring a section into view, by the id it was given or by the words a link to it would use.
   *
   * Asked for a section that is not there, this says so. A click that lands nowhere reads as a
   * link that was never wired, and the difference is worth a sentence.
   */
  private scrollToFile(section: string): void {
    const view = this.elements["document"];
    if (!view) return;
    for (const element of Array.from(view.querySelectorAll<HTMLElement>("[id], [data-slug]"))) {
      if (element.id === section || element.dataset["slug"] === section) {
        element.scrollIntoView?.({ block: "start" });
        return;
      }
    }
    this.showNotice(`This document has no section called "${section}".`);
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
    this.replacePane(this.rendered.html);
    void this.decorateCodeBlocks();
    return true;
  }

  back(): void {
    const path = this.history.back();
    if (path !== undefined) void this.open(path, { replace: true });
  }

  /**
   * Back to the document the View was opened on.
   *
   * Not `history` at position zero: the history is what has been followed *in this session*, and
   * a Space opened on one document and explored through a dozen links has a home the history
   * cannot answer for once it has been rewritten by following links.
   */
  goHome(): void {
    const home = this.home;
    if (home === undefined || home === this.currentDocument) return;
    void this.open(home);
  }

  /** Which ways out are open. A control that does nothing reads as a broken control. */
  private updateNavState(): void {
    const back = this.elements["back"];
    if (back) back.setAttribute("aria-disabled", String(!this.history.canGoBack));
    const home = this.elements["home"];
    if (home) home.setAttribute("aria-disabled", String(this.home === this.currentDocument));
  }

  forward(): void {
    const path = this.history.forward();
    if (path !== undefined) void this.open(path, { replace: true });
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    const toggle = this.elements["mode"];
    // The control is named for what a click will do, not for the mode already showing: a button
    // called "View" while the View is showing reads as a label rather than as a way out.
    if (toggle) {
      name(toggle, mode === "view" ? "Edit" : "View");
      drawIcon(toggle, mode === "view" ? "pencil" : "eye");
    }
    this.elements["document"]?.setAttribute("data-mode", mode);
    const bar = this.elements["command-bar"];
    bar?.setAttribute("data-mode", mode);
    const abort = this.elements["abort"];
    if (abort) abort.hidden = mode !== "edit";
    const surfaceToggle = this.elements["surface"];
    if (surfaceToggle) surfaceToggle.hidden = mode !== "edit";
    if (mode === "edit") {
      // A document is opened on the surface it was last edited through, which for a document nobody
      // has edited yet is the rich one. The memory is this session's and is never written anywhere.
      const remembered =
        this.currentDocument === undefined ? undefined : this.surfacesByDocument.get(this.currentDocument);
      this.surface = remembered ?? "rich";
      this.applySurfaceChrome();
      void this.showEditor();
    } else {
      this.releaseMarkIfHeld();
      this.teardownEditor();
      this.showRendered();
    }
  }

  /**
   * The editor is milkdown's, mounted where the document is shown.
   *
   * A rich editor holds its own model of the document, so what it would write is not what
   * the file said. Saving therefore does not ask it for the document: it asks for a splice —
   * the file's own bytes for every block the edit did not touch, and the serialiser's words
   * only for the blocks that changed. See `src/editor/save-path.ts`.
   *
   * The editor is built when Edit is asked for and taken down when View is, because a view
   * sitting under the rendered document would be a second opinion about what it looks like.
   */
  private async showEditor(handed?: string): Promise<void> {
    const view = this.elements["document"];
    if (!view) return;
    const marked = this.currentDocument;
    // This is asynchronous from the first word it writes, and the person can leave edit mode while
    // it is between two of its awaits. Continuing then would put an editor — or a rendered
    // document, or an emptied pane — where they have already gone, over whatever replaced it. The
    // check by the editor's installation catches the editor; nothing caught the acts before it.
    if (this.mode !== "edit") return;
    if (marked !== undefined && this.deps.acquireEdit !== undefined && !this.holdingLock) {
      // The edit is marked before a word can be typed into it: whoever arrives second finds the
      // mark and is told, not a stranger overwriting work in progress.
      let refusal: string | undefined;
      try {
        refusal = await this.deps.acquireEdit(marked);
      } catch (fault) {
        refusal = String(fault instanceof Error ? fault.message : fault);
      }
      if (refusal !== undefined) {
        // Out of edit mode first, and told afterwards: a notice written into the pane would be
        // erased by the render that returns us there, which reads as a flash rather than an answer
        // — and a person who saw something appear and vanish has been given nothing at all.
        this.setMode("view");
        this.showNotice(refusal);
        return;
      }
      this.holdingLock = true;
    }
    const start = handed ?? this.text;
    if (this.surface === "rich" && findFences(start).length > 0) {
      // A board is arranged on its canvas, and the canvas cannot live in milkdown's DOM:
      // ProseMirror re-renders what it owns and takes anything appended into it. So a document
      // holding a board is edited on the rendered document — cells that move, Save on the bar —
      // and its prose is changed as text on the Verbatim Surface, which is the file's own words.
      this.teardownEditor();
      this.rendered = this.deps.render(start);
      this.showRendered();
      return;
    }
    if (this.surface === "verbatim") {
      this.buildVerbatim(start);
      return;
    }
    this.teardownEditor();
    this.replacePane("");
    let editor: MilkdownEditor;
    try {
      editor = await createMilkdownEditor(view);
    } catch (fault) {
      // The same order as a refused edit: leave first, speak second, or the words never arrive.
      this.setMode("view");
      this.showNotice(
        `The editor could not start: ${String(fault instanceof Error ? fault.message : fault)}`,
      );
      return;
    }
    // The caret is put in the document as it is written, so there is a place to type before
    // anyone has clicked in it.
    editor.focus();
    this.watchFormat(editor);
    // Someone may have asked for View while the editor was being built.
    if (this.mode !== "edit" || this.surface !== "rich" || this.elements["document"] !== view) {
      // Someone asked for another surface, or out of edit mode, while this one was being built.
      editor.destroy();
      return;
    }
    this.editor = editor;
    try {
      editor.load(start);
      this.restoreCaret("rich");
    } catch (fault) {
      this.teardownEditor();
      this.setMode("view");
      // Told after leaving, for the reason above: a pane's own render would take the words with it.
      this.showNotice(
        `This document cannot be edited: ${String(fault instanceof Error ? fault.message : fault)}`,
      );
      return;
    }
    // Anything typed marks the document as changed. The events are the editor's own, and
    // they reach here because the editor lives inside the document.
    view.addEventListener("input", () => {
      // Words arriving from the disk are not typing, and must not mark the document dirty.
      if (this.reloadingOver) return;
      this.dirty = true;
      this.deps.setUnsavedEdits(true);
      this.updateSaveState();
    });
    this.watchExternalChanges();
    // A board is drawn in the rich surface as well as the view: this is where it can be arranged,
    // and the fence's own text stays in the document beside it.
    void this.decorateDashboards();
  }

  /**
   * What the editor would write. When it cannot say — no layout for the document, so no way
   * to write back the file's own bytes — it says so rather than handing over a re-serialised
   * document that quietly rewrote everything.
   */
  private editorText(): string | undefined {
    try {
      return this.editor?.save();
    } catch (fault) {
      this.showNotice(
        `This document cannot be saved from the editor: ${String(
          fault instanceof Error ? fault.message : fault,
        )}`,
      );
      return undefined;
    }
  }

  /**
   * Leave editing and throw the edit away.
   *
   * Nothing was written and `this.text` is still the document as it was read, so there is
   * nothing to undo: taking the editor down is the whole of it. The document comes back as the
   * file says it is, which is the point of an abort.
   */
  private abortEditing(): void {
    this.teardownEditor();
    this.dirty = false;
    this.deps.setUnsavedEdits(false);
    this.setMode("view");
    this.updateSaveState();
  }

  /**
   * Leave the marked-ness behind when leaving Edit, whatever ended the edit.
   *
   * A release that fails is said out loud: swallowed quietly it leaves the document marked as
   * edited by an editor that has already gone, which is the one kind of lock nobody can reason
   * about from inside the room.
   */
  private releaseMarkIfHeld(): void {
    if (!this.holdingLock) return;
    this.holdingLock = false;
    this.stopPolling();
    const path = this.currentDocument;
    if (path === undefined) return;
    void this.deps.releaseEdit?.(path).catch((fault: unknown) => {
      this.showNotice(
        `The edit was left behind on "${path}": it could not be released (${String(
          fault instanceof Error ? fault.message : fault,
        )}). Ending it with force breaks a lock whose editor never came back.`,
      );
    });
  }

  /** While typing, ask whether the world moved: the document, or the record left in it. */
  private watchExternalChanges(): void {
    this.stopPolling();
    const path = this.currentDocument;
    if (path === undefined || this.deps.editStatus === undefined) return;
    void this.pollRecord(true);
    const every = this.deps.editPollIntervalMs ?? 5000;
    this.lockTimer = setInterval(() => void this.pollRecord(false), every);
  }

  private stopPolling(): void {
    if (this.lockTimer !== undefined) clearInterval(this.lockTimer);
    this.lockTimer = undefined;
    this.removeChangeBanner();
    this.acknowledgedFingerprint = this.lastFingerprint;
    this.acknowledgedNotes = this.lastNotes;
  }

  private async pollRecord(initial: boolean): Promise<void> {
    const path = this.currentDocument;
    if (path === undefined || this.mode !== "edit") return;
    let status: EditRecordStatus | undefined;
    try {
      status = await this.deps.editStatus?.(path);
    } catch {
      return; // A question unanswered this time is asked again next tick; nothing is lost.
    }
    if (status === undefined) return;
    const fingerprint =
      status.size !== undefined && status.mtimeMs !== undefined
        ? `${status.size}:${status.mtimeMs}`
        : "";
    this.lastFingerprint = fingerprint;
    this.lastNotes = status.notesTotal;
    if (initial) {
      this.acknowledgedFingerprint = fingerprint;
      this.acknowledgedNotes = status.notesTotal;
      return;
    }
    const moved = fingerprint !== "" && fingerprint !== this.acknowledgedFingerprint;
    const noted = status.notesTotal > this.acknowledgedNotes;
    if ((moved || noted) && this.changeBanner === undefined) {
      const reasons: string[] = [];
      if (moved) reasons.push("the document has changed since it was opened");
      if (noted) {
        const count = status.notesTotal - this.acknowledgedNotes;
        reasons.push(`${count} note${count === 1 ? "" : "s"} arrived in the edit record`);
      }
      const lead = reasons.join(", and ");
      this.offerChangeBanner(
        `${lead.charAt(0).toUpperCase()}${lead.slice(1)}. Reloading brings the latest words into ` +
          `the editor; the edits not yet saved would be replaced.`,
      );
    }
  }

  private removeChangeBanner(): void {
    this.changeBanner?.remove();
    this.changeBanner = undefined;
  }

  /**
   * The offer itself: trading unsaved words for the disk's is the person's act, so it is asked,
   * never done on schedule. Dismissing answers for what was seen, and silence stays until the
   * world moves again.
   */
  private offerChangeBanner(message: string): void {
    const parent = this.elements["command-bar"]?.parentElement ?? undefined;
    if (parent === undefined || this.changeBanner !== undefined) return;
    const banner = el(parent, "div", "change-banner");
    this.changeBanner = banner;
    const words = el(banner, "span", "change-banner-message");
    words.textContent = message;
    const reload = el(banner, "button", "change-banner-reload");
    reload.textContent = "Reload";
    reload.setAttribute("aria-label", "Reload the latest words into the editor");
    reload.addEventListener("click", () => void this.performReload());
    const keep = el(banner, "button", "change-banner-dismiss");
    keep.textContent = "Keep my words";
    keep.setAttribute("aria-label", "Keep the words typed here and stay");
    keep.addEventListener("click", () => {
      this.acknowledgedFingerprint = this.lastFingerprint;
      this.acknowledgedNotes = this.lastNotes;
      this.removeChangeBanner();
    });
  }

  /** The reload door: what the disk says, right now, becomes what is on screen. */
  private async reloadNow(): Promise<void> {
    const path = this.currentDocument;
    if (path === undefined) return;
    if (this.mode === "edit" && this.dirty) {
      // Asked, not done: the banner is where the choice lives, whether the reload came from the
      // bar or from the poller noticing the world move.
      this.offerChangeBanner("Reloading replaces the edits you have not saved.");
      return;
    }
    await this.performReload();
  }

  private async performReload(): Promise<void> {
    const path = this.currentDocument;
    if (path === undefined) return;
    let text: string;
    try {
      // Reading remembers the version, so a save after a reload is checked against what is shown.
      text = await this.deps.read(path);
    } catch (error) {
      this.showNotice(String(error));
      return;
    }
    const version = this.deps.versionOf?.(path);
    if (version !== undefined) this.readAs = version;
    this.text = text;
    if (this.mode === "edit" && this.textSurface !== undefined) {
      this.reloadingOver = true;
      try {
        this.textSurface.load(text);
      } finally {
        this.reloadingOver = false;
      }
      this.dirty = false;
      this.deps.setUnsavedEdits(false);
      this.updateSaveState();
    } else if (this.mode === "edit" && this.editor !== undefined) {
      this.reloadingOver = true;
      try {
        this.editor.load(text);
      } finally {
        this.reloadingOver = false;
      }
      this.dirty = false;
      this.deps.setUnsavedEdits(false);
      this.updateSaveState();
    } else {
      this.rendered = this.deps.render(text);
      this.replacePane(this.rendered.html);
      this.dirty = false;
      this.deps.setUnsavedEdits(false);
      this.updateSaveState();
      void this.decorateCodeBlocks();
      this.drawPins();
    }
    this.removeChangeBanner();
    this.lastFingerprint = "";
    this.lastNotes = 0;
    void this.pollRecord(true); // Re-baseline against the record from here on.
  }

  /**
   * What a click or a drag placed: the words under the pointer become a thread's anchor, and a
   * box opens where they were pointed at.
   *
   * A selection is taken as it stands — dragged words are already chosen by the time the button
   * comes up. A bare click reaches for the word under the pointer through the browser's own caret
   * geometry, and a frame without that geometry gets the selection path only, which is a gap said
   * rather than papered over.
   */
  private placedOrDragged(event: Event): void {
    if (!this.commenting) return;
    const target = event.target as Node | null;
    if (target instanceof HTMLElement === false) return;
    if (target.closest(".comment-thread, .concept-overlay, .command-bar")) return;
    const from = this.currentDocument;
    if (from === undefined) return;
    let anchor = (globalThis.getSelection()?.toString() ?? "").trim();
    if (anchor.length === 0) {
      const point = event as MouseEvent;
      anchor = wordAt(point.clientX, point.clientY) ?? "";
    }
    if (anchor.length === 0) return; // a click on nothing places nothing, and says nothing
    const box = (event as MouseEvent);
    this.openCommentThread(anchor, from, box.clientX ?? 80, box.clientY ?? 80);
  }

  /** The thread itself: its words quoted, a box to write in, answers gathered under the question. */
  private openCommentThread(anchor: string, document_: string, x: number, y: number): void {
    const parent = this.elements["command-bar"]?.parentElement ?? undefined;
    if (parent === undefined) return;
    const harness = this.deps.harnessName?.() ?? "the harness";
    const thread = el(parent, "div", "comment-thread");
    thread.setAttribute("role", "group");
    thread.setAttribute("aria-label", `Comment on "${anchor}"`);
    thread.style.left = `${Math.max(8, Math.min(x, 240))}px`;
    thread.style.top = `${Math.max(56, y)}px`;

    const head = el(thread, "div", "comment-thread-head");
    const quote = el(head, "span", "comment-anchor");
    quote.textContent = anchor.length > 60 ? `${anchor.slice(0, 57)}…` : anchor;
    const close = el(head, "button", "comment-close") as HTMLButtonElement;
    close.type = "button";
    name(close, "Close the comment");
    close.textContent = "✕";
    close.addEventListener("click", () => this.closeCommentThread(entry));

    // The head takes a drag, so a box that covers what you want to read can be tucked aside.
    // Purely temporary: position belongs to the moment, never to the record.
    let dragFrom: { x: number; y: number; left: number; top: number } | undefined;
    head.addEventListener("pointerdown", (event) => {
      if ((event.target instanceof Element) && event.target.closest(".comment-close")) return;
      const rect = thread.getBoundingClientRect();
      dragFrom = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      head.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });
    head.addEventListener("pointermove", (event) => {
      if (dragFrom === undefined) return;
      thread.style.left = `${Math.max(0, dragFrom.left + event.clientX - dragFrom.x)}px`;
      thread.style.top = `${Math.max(0, dragFrom.top + event.clientY - dragFrom.y)}px`;
    });
    head.addEventListener("pointerup", () => { dragFrom = undefined; });

    const list = el(thread, "div", "comment-list");
    const status = el(thread, "p", "comment-status");
    status.hidden = true;
    const box = el(thread, "textarea", "comment-input");
    box.placeholder = "Ask about these words…";
    const actions = el(thread, "div", "comment-actions");
    const send = el(actions, "button", "comment-send") as HTMLButtonElement;
    send.type = "button";
    send.textContent = `Send to ${harness}`;

    const entry: { id: string; el: HTMLElement; seen: Set<string> } = { id: "", el: thread, seen: new Set<string>() };
    this.threads.push(entry);

    const asked = async (): Promise<void> => {
      const body = box.value.trim();
      const dep = this.deps.sendComment;
      if (dep === undefined) {
        status.hidden = false;
        status.textContent = "Nothing can be asked to from here.";
        return;
      }
      let id: string;
      try {
        id = await dep({ document: document_, anchor, body });
      } catch (fault) {
        status.hidden = false;
        status.textContent = String(fault instanceof Error ? fault.message : fault);
        return;
      }
      entry.id = id;
      const mine = el(list, "p", "comment-me");
      mine.textContent = body.length > 0 ? body : `(a question about "${anchor}")`;
      box.value = "";
      status.hidden = false;
      status.textContent = "Waiting for an answer…";
      this.watchThreads();
    };
    send.addEventListener("click", () => void asked());
    box.addEventListener("keydown", (event) => {
      if ((event as { key?: string }).key === "Enter" && !(event as KeyboardEvent).shiftKey) {
        (event as KeyboardEvent).preventDefault();
        void asked();
      }
    });
    box.focus();
  }

  /** Close takes the thread off the screen and its records off the board together. */
  private closeCommentThread(entry: { id: string; el: HTMLElement; seen: Set<string> }): void {
    const at = this.threads.indexOf(entry);
    if (at >= 0) this.threads.splice(at, 1);
    entry.el.remove();
    if (entry.id.length > 0) {
      void this.deps.dropComment?.(entry.id).catch(() => undefined);
    }
    if (this.threads.length === 0) this.stopThreadWatch();
  }

  /** One timer asks every open thread for what arrived since it was last seen. */
  private watchThreads(): void {
    if (this.threadTimer !== undefined || this.deps.fetchReplies === undefined) return;
    const every = this.deps.commentPollIntervalMs ?? 2500;
    this.threadTimer = setInterval(() => void this.askForAnswers(), every);
  }

  private stopThreadWatch(): void {
    if (this.threadTimer !== undefined) clearInterval(this.threadTimer);
    this.threadTimer = undefined;
  }

  private async askForAnswers(): Promise<void> {
    const waiting = this.threads.filter((thread) => thread.id.length > 0);
    if (waiting.length === 0 || this.deps.fetchReplies === undefined) return;
    let replies: readonly CommentReplyView[];
    try {
      replies = await this.deps.fetchReplies(waiting.map((thread) => thread.id));
    } catch {
      return; // The question stays standing; the next tick asks again.
    }
    for (const reply of replies) {
      const thread = this.threads.find((candidate) => candidate.id === reply.commentId);
      if (thread === undefined || thread.seen.has(reply.text)) continue;
      thread.seen.add(reply.text);
      const list = thread.el.querySelector(".comment-list");
      if (list === null) continue;
      const bubble = globalThis.document.createElement("p");
      bubble.className = "comment-harness";
      bubble.textContent = reply.text;
      list.appendChild(bubble);
      const status = thread.el.querySelector(".comment-status");
      if (status !== null) status.textContent = "Answered — keep asking below.";
    }
  }

  /** Take the editor down, and with it the document it was holding. */
  /**
   * The palette answers to the caret as well as to a press: typing bold around a word should light
   * the B without anyone asking.
   */
  private watchFormat(editor: MilkdownEditor): void {
    this.stopWatchingFormat?.();
    this.refreshFormat();
    this.stopWatchingFormat = editor.onSelectionChange(() => this.refreshFormat());
  }

  private teardownEditor(): void {
    this.stopWatchingFormat?.();
    this.stopWatchingFormat = undefined;
    this.editor?.destroy();
    this.editor = undefined;
    this.teardownTextSurface();
  }

  private teardownTextSurface(): void {
    this.textSurface?.destroy();
    this.textSurface = undefined;
  }

  /** Where the caret sits on the surface leaving, so the crossing can put it back later. */
  private rememberCaret(surface: Surface): void {
    const at =
      surface === "verbatim" ? this.textSurface?.caret() : this.paneCaretOffset();
    if (at !== undefined) this.caretBySurface[surface] = at;
  }

  /**
   * How far into the pane's text the caret is, counted in characters.
   *
   * Only ever an estimate for the rich surface, whose caret lives in a ProseMirror position rather
   * than in a string; measured through the browser's own selection, and undefined rather than
   * guessed when there is no selection to measure.
   */
  private paneCaretOffset(): number | undefined {
    const pane = this.elements["document"];
    const selection = globalThis.getSelection?.() ?? undefined;
    if (pane === undefined || selection === undefined || selection.rangeCount === 0) return undefined;
    const anchor = selection.anchorNode;
    if (anchor === null || !pane.contains(anchor)) return undefined;
    const range = globalThis.document.createRange();
    range.selectNodeContents(pane);
    try {
      range.setEnd(anchor, selection.anchorOffset);
    } catch {
      return undefined;
    }
    return range.toString().length;
  }

  /** Put a surface's caret back, where that surface can be told where it was. */
  private restoreCaret(surface: Surface): void {
    const at = this.caretBySurface[surface];
    if (at === undefined) return;
    if (surface === "rich") setCaretIn(this.elements["document"], at);
  }

  /** Which surface is showing. Nothing outside the shell needs it, and the tests ask. */
  get currentSurface(): Surface {
    return this.surface;
  }

  /** What a save writes, from whichever surface is showing. */
  private activeSurfaceText(): string {
    if (this.mode !== "edit") return this.text;
    if (this.surface === "verbatim") return this.textSurface?.text() ?? this.text;
    // A document holding a board has no rich editor: the canvas is the surface. The file's own
    // text is what a save writes from here, and asking an editor that was never built for its
    // words would be a complaint rather than an answer.
    if (this.editor === undefined) return this.text;
    return this.editorText() ?? this.text;
  }

  /**
   * Move between the two surfaces over one document.
   *
   * The words leave with the surface they were typed on *before* either side is taken down, and a
   * crossing is not itself an edit: nothing here marks the document dirty. Choosing a surface is a
   * way of looking at the document and typing into it, not a change to it.
   */
  setSurface(surface: Surface): void {
    if (this.mode !== "edit" || surface === this.surface) return;
    const handed = this.textOf(this.surface);
    this.rememberCaret(this.surface);
    this.surface = surface;
    if (this.currentDocument !== undefined) this.surfacesByDocument.set(this.currentDocument, surface);
    this.applySurfaceChrome();
    this.teardownEditor();
    void this.showEditor(handed);
  }

  /**
   * What the departing surface holds, which is what the arriving one receives.
   *
   * Leaving the rich surface asks for the text a save there would write — except when nothing was
   * edited, where the file's own text is handed over untouched: the splice joins blocks with a
   * blank line and ends a document with a newline, so running an unedited document through it
   * would rewrite bytes nobody asked about.
   */
  private textOf(leaving: Surface): string {
    if (leaving === "verbatim") return this.textSurface?.text() ?? this.text;
    // Nothing typed here means nothing to hand over but the file's own text. The signal is the
    // shell's own dirty mark rather than a comparison of the two documents: milkdown's parsed tree
    // is not the tree it holds a moment later, so asking the editor whether it changed answers
    // "yes" immediately after loading, and a crossing would then rewrite a document nobody edited.
    if (this.editor === undefined || !this.dirty) return this.text;
    return this.editorText() ?? this.text;
  }

  /** The bar, the palette and the pane say which surface is showing. */
  private applySurfaceChrome(): void {
    const toggle = this.elements["surface"];
    if (toggle !== undefined) {
      // Named for what a click will do, the convention the mode and comment controls follow.
      name(
        toggle,
        this.surface === "rich" ? "Show the document's own text" : "Show the document rendered",
      );
      drawIcon(toggle, this.surface === "rich" ? "code" : "type");
      toggle.dataset["surface"] = this.surface;
      toggle.setAttribute("aria-pressed", String(this.surface === "verbatim"));
    }
    this.elements["command-bar"]?.setAttribute("data-surface", this.surface);
    this.elements["document"]?.setAttribute("data-surface", this.surface);
    const format = this.elements["format-bar"];
    // The palette is a way of changing meaning. Under the document's own text there is no meaning
    // to change, and buttons that light up against characters would be lying about what they do.
    // A document holding a board has no prose caret either: its Edit Mode moves cells and saves a
    // fence, so buttons that light up against characters would be lying about what they do there.
    if (format !== undefined) {
      format.hidden =
        this.mode !== "edit" || this.surface !== "rich" || this.dashboards.length > 0;
    }
  }

  /**
   * The document's own text, editable as text.
   *
   * Nothing here is parsed, so nothing can be re-flowed: what a save writes from this surface is
   * exactly these bytes. The price is that a fence is a fence — no card mounts over it here.
   */
  private buildVerbatim(text: string): void {
    this.teardownTextSurface();
    const view = this.elements["document"];
    if (view === undefined) return;
    this.replacePane("");
    this.textSurface = createTextSurface(view, {
      onChange: () => {
        // Words arriving from the disk are not typing, and must not mark the document dirty.
        if (this.reloadingOver) return;
        this.dirty = true;
        this.deps.setUnsavedEdits(true);
        this.updateSaveState();
      },
      onUndoEmpty: () => this.showNotice("There is nothing left to undo on this surface."),
      onMixedEndings: () =>
        this.showNotice(
          "This document mixes line endings, so saving from here writes every one of them as \n.",
        ),
    });
    const remembered = this.caretBySurface["verbatim"];
    this.textSurface.load(text, remembered);
    this.textSurface.focus();
    this.watchExternalChanges();
  }

  /**
   * Put new words where the document was shown, and tell everything mounted there first.
   *
   * A card holds a preview slot for as long as its grant lives, and a slot comes back only when
   * the card is torn down. Wiping the pane without tearing anything down therefore spent a slot
   * per card that was on screen — quietly, with no frame left behind to give it back. Pressing
   * Edit after the scenes had drawn used to answer with "N cards are already mounted, and no more
   * are mounted at once": the count was the ghost of the scene it had just replaced, and the board
   * could not draw itself again. Found that way — the diagrams visible in View, and their refusal
   * standing where they had been a moment after the pencil was pressed.
   *
   * Every way the pane is replaced goes through here, because a place that forgets is a place that
   * leaks, and the leak is not visible until the slots run out.
   */
  private replacePane(html: string): void {
    const view = this.elements["document"];
    if (view === undefined) return;
    this.mounter?.teardownDocument();
    this.cards.length = 0;
    this.dashboards.length = 0;
    this.dashboardBodies.clear();
    view.innerHTML = html;
    // The contents name the headings of the document on screen now, and those went with the old
    // pane: a list left standing points at ids no element carries. Drawing while the panel is shut
    // costs one pass over the headings and means what is drawn is true whenever it is opened.
    this.drawContents();
  }

  private showRendered(): void {
    const view = this.elements["document"];
    if (!view || this.rendered === undefined) return;
    // The boards went with the old pane: what is drawn now is new elements, and the list of them
    // has to say so, or a move would be written against a fence that is no longer on screen.
    this.replacePane(this.rendered.html);
    // The pins are drawn over what was just put up, and not before: drawing over an empty pane is
    // drawing over nothing.
    this.drawPins();
    // Decoration, not merely the boards: what goes up is a whole document and every codeblock in
    // it wants its card. Boards were decorated here alone while this was written, and the ordinary
    // blocks came back undecorated whenever the pane was put up by this route — visible as a
    // document with plain text where its diagram should be.
    void this.decorateCodeBlocks();
  }

  /**
   * Links are followed through one listener on the document itself.
   *
   * Wiring each anchor when the document is drawn leaves every later anchor unwired, and the
   * document is drawn more than once: a card mounting, a mode change, a document that changed
   * underneath. A click on a link that does nothing reads as a broken link rather than as a
   * wiring that was lost, which is the worst way for this to fail.
   *
   * It is also the **only** wiring. Wiring the anchors as well meant every click was followed
   * twice: two resolutions of the same reference and two opens of the same document, the second
   * of which lands on a document that was already open.
   */
  private wireDocument(): void {
    // Placement listens on the page, capturing, in both modes: a comment is asked of words in
    // their rendered form in view and their typed form in edit, and a listener that misses half
    // the document would be a half-door. Anything raised inside a thread's own box is the box's.
    const page = globalThis.document;
    page.addEventListener("mouseup", (event) => this.placedOrDragged(event));
    page.addEventListener("keydown", (event) => {
      if ((event as { key?: string }).key === "Escape" && this.commenting) this.toggleCommentMode();
    });
    this.elements["document"]?.addEventListener("click", (event) => {
      // Asked of the target rather than of a class taken from `globalThis`. The classes a node
      // answers to are the ones its own document installed, and a test's jsdom installs
      // `document` without `Element`: `instanceof globalThis.Element` threw inside the dispatch,
      // the throw went nowhere, and the anchors' own wiring went on to do the work — so the
      // listener that was supposed to be the only one had never run anywhere.
      const target = event.target as { closest?(selector: string): Element | null } | null;
      const anchor = target?.closest?.("a[data-link]") as HTMLElement | null | undefined;
      if (anchor === null || anchor === undefined) return;
      event.preventDefault();
      void this.follow(anchor.dataset["link"], this.currentDocument ?? "");
    });
  }

  /** Write the document, or say why it cannot be. */
  async saveCurrent(): Promise<void> {
    const path = this.currentDocument;
    if (path === undefined) return;
    const expected = this.readAs ?? this.deps.versionOf?.(path);
    if (expected === undefined) {
      this.showNotice("This Space does not say what version it served, so a save cannot be checked.");
      return;
    }
    const shown = this.activeSurfaceText();
    if (shown === undefined) return;
    // A board that moved is written by splicing its fence, whatever surface produced the text:
    // the move is a change to the file, not to the way the file is being shown.
    const text = this.applyDashboardBodies(shown);
    this.warnAboutBrokenBoards(text);
    const result = await this.deps.save?.(path, text, expected);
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
    // The icon does not say whether there is something to save, so the name does — and it is the
    // name a screen reader reads, which is the one place a disk icon cannot carry it.
    name(state, dirty ? "Save (unsaved)" : "Save");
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

  /**
   * What Escape would undo, most recent first.
   *
   * Every act on the command bar that puts something on screen or takes it away says how to take back
   * itself, and this keeps those — so Escape means "put that back", whatever "that" was a moment ago,
   * rather than a fixed list of things guessed at in advance. Full screen is the case that made it worth
   * doing: one key, one obvious meaning, and no need to know which panel happened to be open.
   */
  private undone: Array<() => void | Promise<void>> = [];

  /** Remember how to take back an act just done on the command bar. */
  private rememberUndo(undo: () => void | Promise<void>): void {
    // Long enough to walk back through a few changes, short enough that nobody finds themselves
    // escaping out of something they did three documents ago.
    if (this.undone.length >= 8) this.undone.shift();
    this.undone.push(undo);
  }

  private toggle(key: string): void {
    const panel = this.elements[key];
    if (!panel) return;
    panel.hidden = !panel.hidden;
    this.rememberUndo(() => {
      panel.hidden = !panel.hidden;
    });
  }

  /**
   * The comment door: one click arms placement, and the next words clicked or dragged become a
   * thread.
   *
   * The control is named for what a click will do, the way the mode button is — and what it does
   * now is arm: a cursor that knows it is being pointed at comments, and a box per selection.
   * Pins keep their own life elsewhere; this door belongs to threads.
   */
  private toggleCommentMode(): void {
    if (!this.commenting && this.mode === "edit" && this.surface === "verbatim") {
      // A comment is placed on rendered content, and there is none here. Saying so beats arming a
      // cursor that places nothing wherever it is pointed.
      this.showNotice("A comment is placed on the rendered document; switch to the rich surface first.");
      return;
    }
    this.commenting = !this.commenting;
    const control = this.elements["comment"];
    if (control !== undefined) {
      name(control, this.commenting ? "Stop adding comments" : "Add a comment");
      control.setAttribute("aria-pressed", this.commenting ? "true" : "false");
    }
    // The flag goes up twice over: on the view for anything scoped to it, and on the root so page-
    // wide rules can reach it too. A mode nobody can feel is a mode nobody trusts.
    const state = this.commenting ? "on" : "off";
    this.elements["document"]?.setAttribute("data-comment-mode", state);
    globalThis.document?.documentElement.setAttribute("data-comment-mode", state);
    if (this.commenting) {
      this.showCursorBadge();
    } else {
      this.cursorBadge?.remove();
      this.cursorBadge = undefined;
      this.stopBadgeFollow?.();
      this.stopBadgeFollow = undefined;
    }
  }

  /**
   * A small mark that rides the pointer while comment mode stands: when a platform declines to
   * change the cursor's shape, the mode still announces itself with something you can see.
   */
  private showCursorBadge(): void {
    if (globalThis.document === undefined || this.cursorBadge !== undefined) return;
    const badge = el(globalThis.document.body, "div", "comment-cursor-badge");
    badge.textContent = "\u2022\u2022\u2022";
    badge.setAttribute("aria-hidden", "true");
    this.cursorBadge = badge;
    const follow = (event: MouseEvent): void => {
      if (!this.commenting || this.cursorBadge === undefined) return;
      this.cursorBadge.style.left = `${event.clientX + 14}px`;
      this.cursorBadge.style.top = `${event.clientY + 18}px`;
    };
    globalThis.document.addEventListener("mousemove", follow);
    this.stopBadgeFollow = () => globalThis.document.removeEventListener("mousemove", follow);
  }

  private drawPins(): void {
    const view = this.elements["document"];
    if (view === undefined || this.currentDocument === undefined) return;
    drawPins(view, this.pins.on(this.currentDocument), this.pins.visible);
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
    this.dashboards.length = 0;
    this.dashboardBodies.clear();
    const elements = Array.from(view.querySelectorAll<HTMLElement>(".card"));
    for (const element of elements) {
      const language = element.dataset["language"] ?? "";
      const source = element.querySelector(".src")?.textContent ?? "";
      // A dashboard is not a card with an app over it. It is a canvas, and it is drawn before the
      // card machinery touches the block, because a chooser over a board would be a chooser over
      // every cell at once.
      if (language === DASHBOARD_LANGUAGE) {
        await this.decorateDashboard(element);
        continue;
      }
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
        noAppsWhy: unmapped?.message,
        noAppsFix: unmapped?.fix,
        onChoose: (candidate) => this.choose(element, language, candidate),
      });
      if (unmapped !== undefined) {
        // The reason used to be written into the card as a paragraph, which meant sentences that are
        // not in the file appeared inside the person's codeblock. It is behind an icon now; what is
        // left here is the fact that there is nothing to consent to and nothing to mount.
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
   * Draw a dashboard, or say why it cannot be drawn.
   *
   * A fence that will not parse keeps its own text on screen with the fault beside it, because a
   * half-read layout is a fiction: no cell's placement can be trusted, so drawing the cells that
   * parsed would be drawing a board nobody wrote. A fence that parses shows its canvas and keeps
   * its text behind a control, because the text is still the record and a person may want to read
   * or correct it.
   */
  private async decorateDashboard(element: HTMLElement): Promise<void> {
    const source = blockSource(element);
    const ordinal = this.dashboardOrdinalOf(element);
    if (element.dataset["dashboardOrdinal"] === String(ordinal)) return;
    element.dataset["dashboard"] = "true";
    element.dataset["dashboardOrdinal"] = String(ordinal);
    const parsed = parseDashboard(source);
    if (!parsed.ok) {
      element.dataset["state"] = "broken";
      renderFenceFault(element, parsed.faults);
      return;
    }
    // A board already moved this session is drawn where it was moved to, not where the file says.
    const held = this.dashboardBodies.get(ordinal);
    const heldAgain = held === undefined ? undefined : parseDashboard(held);
    const layout = heldAgain !== undefined && heldAgain.ok ? heldAgain.layout : parsed.layout;
    this.drawBoard(element, ordinal, layout);
  }

  /**
   * Put a canvas in a fence, with the fence's own text behind a control.
   *
   * Drawn rather than decorated once, because a board is redrawn whenever the body behind it
   * changes — a move, an undo — and the fence element is the same throughout.
   */
  private drawBoard(element: HTMLElement, ordinal: number, layout: DashboardLayout): void {
    element.querySelector(".dashboard-canvas")?.remove();
    element.querySelector(".dashboard-source-toggle")?.remove();
    const path = this.currentDocument ?? "document.md";
    const canvas = buildCanvas({
      document: element.ownerDocument,
      documentPath: path,
      layout,
      draggable: this.canArrange(),
      onMove: (id, to) => this.arrange(id, to),
      onResize: (id, to) => this.arrange(id, to),
      report: (message) => this.showNotice(message),
      onCell: (cell, slot) => {
        void this.mountCellCard(cell, slot, path);
      },
      loadParagraph: (cell) => this.readParagraph(cell),
    });
    // The block's own text stays in the document, out of the way: it is the record, and it is what
    // a plain renderer shows, so taking it away would make the board the only honest copy. It is
    // `.src` in the view and a `<code>` under the editor's own `pre`, and it is the same thing in
    // both: the fence as it is written.
    const src = element.querySelector<HTMLElement>(".src") ?? element.querySelector<HTMLElement>("code");
    if (src !== null) src.hidden = true;
    const toggle = element.ownerDocument.createElement("button");
    toggle.type = "button";
    toggle.className = "dashboard-source-toggle";
    toggle.textContent = "Show the fence's text";
    toggle.addEventListener("click", () => {
      if (src === null) return;
      src.hidden = !src.hidden;
      toggle.textContent = src.hidden ? "Show the fence's text" : "Hide the fence's text";
    });
    element.appendChild(toggle);
    element.appendChild(canvas.element);
    const existing = this.dashboards.find((each) => each.ordinal === ordinal && each.element === element);
    if (existing !== undefined) {
      existing.canvas = canvas;
      existing.layout = layout;
      return;
    }
    this.dashboards.push({ element, ordinal, layout, canvas });
  }

  /**
   * Draw a board again from what it now says.
   *
   * With no body held the fence says the file's own words, which is where an undone first move
   * comes back to: redrawing nothing would leave a board on screen that the file no longer agrees
   * with, which is the one thing a canvas must never be.
   */
  private redrawBoard(board: { element: HTMLElement; ordinal: number }): void {
    const held = this.dashboardBodies.get(board.ordinal);
    const parsed = held === undefined ? parseDashboard(blockSource(board.element)) : parseDashboard(held);
    if (!parsed.ok) return;
    this.drawBoard(board.element, board.ordinal, parsed.layout);
  }

  /**
   * Take the last move back.
   *
   * The Rich Surface's own undo belongs to the editor, and a document holding a board has no
   * editor — so the moves this shell made are remembered here, one body per move, and this is what
   * takes one back. It is this session's history and no further, like every other undo here.
   */
  undoArrangement(): boolean {
    const last = this.movesUndo.pop();
    if (last === undefined) return false;
    const board = this.dashboards.find((each) => each.ordinal === last.ordinal);
    if (board === undefined) return false;
    if (last.body === undefined) this.dashboardBodies.delete(last.ordinal);
    else this.dashboardBodies.set(last.ordinal, last.body);
    this.redrawBoard(board);
    this.dirty = this.dashboardBodies.size > 0;
    this.updateSaveState();
    this.deps.setUnsavedEdits(this.dirty);
    return true;
  }

  /** Whether any move can be taken back, which is what a control would ask before offering it. */
  get canUndoArrangement(): boolean {
    return this.movesUndo.length > 0;
  }

  /**
   * Which dashboard this is, counting the document's own boards in the order they appear.
   *
   * The count is the document's, not the shell's: a move is written by splicing the fence at this
   * position in the file, so the number has to mean the same thing to both halves.
   */
  private dashboardOrdinalOf(element: HTMLElement): number {
    const view = this.elements["document"];
    if (view === undefined) return 0;
    const boards = [...view.querySelectorAll<HTMLElement>(DASHBOARD_SELECTOR)];
    const at = boards.indexOf(element);
    return at === -1 ? 0 : at;
  }

  /**
   * Draw the boards in whatever is on screen, and leave the blocks beside them alone.
   *
   * The rich surface is milkdown's, so a board there arrives as a code block like any other and
   * has to be drawn again — this is where a person arranges one. The verbatim surface is not
   * touched: a fence there is text, and its coordinates are changed by typing.
   */
  private async decorateDashboards(): Promise<void> {
    const view = this.elements["document"];
    if (view === undefined) return;
    const boards = [...view.querySelectorAll<HTMLElement>(DASHBOARD_SELECTOR)];
    for (const element of boards) await this.decorateDashboard(element);
    // Said again here because whether this document holds a board is only known once the boards are
    // drawn, and the palette's answer depends on it.
    this.applySurfaceChrome();
  }

  /** Whether a cell may be picked up: Edit Mode, on the Rich Surface, and nowhere else. */
  private canArrange(): boolean {
    return this.mode === "edit" && this.surface === "rich";
  }

  /**
   * Put a cell where it was dropped, and hold the fence that says so.
   *
   * Public because more than one surface can ask: a canvas the shell draws is one, and the
   * editor's own rendering of the same fence is another. The cell is found by its id rather than
   * by position in the shell's list, because a document may hold more than one board.
   */
  /**
   * Whichever of the four numbers the gesture produced. A drag brings a place and no size; a pull
   * on a corner brings a size and no place. Filling in what was not asked for happens here rather
   * than at each call site, so neither caller has to know what the other one sent.
   */
  arrange(
    id: string,
    to: { x?: number; y?: number; w?: number; h?: number },
  ): { ok: boolean; blocked?: readonly string[] } {
    const board = this.dashboards.find((each) => each.layout.cells.some((cell) => cell.id === id));
    if (board === undefined) return { ok: false };
    return this.moveDashboardCell(board.ordinal, id, to);
  }

  private moveDashboardCell(
    ordinal: number,
    id: string,
    to: { x?: number; y?: number; w?: number; h?: number },
  ): { ok: boolean; blocked?: readonly string[] } {
    const board = this.dashboards.find((each) => each.ordinal === ordinal);
    if (board === undefined) return { ok: false };
    // What the fence said before this move, which may be nothing: the file's own text is the
    // baseline, and undoing the first move has to come back to it rather than to a copy of it.
    const previous = this.dashboardBodies.get(ordinal);
    const held = previous ?? serialiseLayout(board.layout);
    const parsed = parseDashboard(held);
    if (!parsed.ok) return { ok: false };
    const now = parsed.layout.cells.find((each) => each.id === id);
    if (now === undefined) return { ok: false };
    // All four, whichever two were asked for: the file describes a cell whole, and so does the
    // board on screen, so neither should have to guess what a gesture left out.
    const asked = { x: to.x ?? now.x, y: to.y ?? now.y, w: to.w ?? now.w, h: to.h ?? now.h };
    const outcome = moveCell(parsed.layout, id, asked);
    if (!outcome.ok) return { ok: false, blocked: outcome.blocked };
    this.movesUndo.push({ ordinal, body: previous });
    if (this.movesUndo.length > 20) this.movesUndo.shift();
    this.dashboardBodies.set(ordinal, outcome.text);
    board.layout = outcome.layout;
    // The board on screen moves with the hand, whether the hand was a pointer or a call.
    board.canvas.place(id, asked);
    this.dirty = true;
    this.updateSaveState();
    this.deps.setUnsavedEdits(true);
    if (this.deps.save === undefined) {
      this.showNotice("This Space cannot be written to, so the board's arrangement is kept for this session only.");
    }
    return { ok: true };
  }

  /** Mount the app a cell names, or say at that cell why there is none. */
  private async mountCellCard(cell: DashboardCell, slot: HTMLElement, path: string): Promise<void> {
    const language = cell.lang ?? "";
    const meta = cell.app === undefined ? "" : `app=${cell.app}`;
    const chosen = chooseCandidate(this.deps.configuration(), language, meta);
    const canvas = slot.closest<HTMLElement>(".dashboard-canvas");
    if (chosen === undefined) {
      const faults = await this.deps.faultsFor(language);
      const first = faults[0];
      if (canvas !== null) {
        renderCellFault(canvas, cell.id, {
          message: first?.message ?? `No app is mapped for ${language}.`,
          fix: first?.fix ?? `Map one for ${language} in the Space's configuration.`,
        });
      }
      return;
    }
    // What the app is handed to draw: the document the cell names, which is the same thing a card
    // hands over for a block of its own. A board's YAML is not a diagram, so the fence does not
    // stand in for it.
    const drawn = cell.source === undefined ? "" : await this.readCellSource(cell.source);
    const card = new Card({ language, meta, source: drawn, server: chosen.server, uri: chosen.uri }, slot);
    card.address = cellAddress(path, cell.id);
    this.cards.push(card);
    this.mounter?.watch(card);
  }

  /** The text a cell's app is handed, or nothing when the document cannot be read. */
  private async readCellSource(reference: string): Promise<string> {
    try {
      return await this.deps.read(reference);
    } catch {
      return "";
    }
  }

  /** A paragraph cell's words, read from the Space and never copied into the fence. */
  private async readParagraph(cell: DashboardCell): Promise<string | undefined> {
    const reference = cell.doc ?? "";
    const cut = reference.indexOf("#");
    const path = cut === -1 ? reference : reference.slice(0, cut);
    try {
      const text = await this.deps.read(path);
      return extractSection(text, cut === -1 ? undefined : reference.slice(cut + 1));
    } catch {
      return undefined;
    }
  }

  /**
   * The boards' moved fences, applied to whatever text is about to be written.
   *
   * A splice into each fence's body and nothing else, so a board that moved leaves the rest of
   * the document byte for byte what it was. Applied newest fence last, recomputing where each one
   * sits, because a splice moves the bytes below it.
   */
  private applyDashboardBodies(text: string): string {
    let out = text;
    const ordinals = [...this.dashboardBodies.keys()].sort((a, b) => b - a);
    for (const ordinal of ordinals) {
      const body = this.dashboardBodies.get(ordinal);
      if (body === undefined) continue;
      const fence = findFences(out).find((each) => each.index === ordinal);
      if (fence === undefined) continue;
      out = spliceBody(out, fence, body);
    }
    return out;
  }

  /** Name a board that will not parse at the moment of saving, and save anyway. */
  private warnAboutBrokenBoards(text: string): void {
    for (const fence of findFences(text)) {
      const parsed = parseDashboard(text.slice(fence.bodyStart, fence.bodyEnd));
      if (parsed.ok) continue;
      const first = parsed.faults[0];
      if (first === undefined) continue;
      this.showNotice(
        `The dashboard in this document is not readable: ${first.message} — ${first.fix} It has been saved as it stands.`,
      );
      return;
    }
  }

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

  /**
   * Which candidate a block's info string names.
   *
   * `app=` names a *language*, not a server: it says which app the block wants mounted, and
   * the mappings say which servers offer that language. Naming something unmapped is left
   * alone rather than silently replaced — the block asked for a thing and we say so.
   */
  private chosenCandidate(meta: string, language: string): Candidate | undefined {
    // The same rule a mount tool applies, so a card cannot mount something other than what
    // the block named.
    return chooseCandidate(this.deps.configuration(), language, meta);
  }

  /** The table of contents, built from the document's own headings. */
  contents(): readonly { level: number; text: string; id: string }[] {
    return this.rendered?.headings ?? [];
  }

  /**
   * Show or shut the contents panel, with the list read as it is shown rather than as it was built.
   */
  private toggleContents(): void {
    this.drawContents();
    this.toggle("toc-panel");
  }

  /**
   * Put the document's headings into the contents panel.
   *
   * The aside alone was never enough: `hidden` flipping on an empty column moved nothing anyone
   * could see, which is why pressing Contents appeared to do nothing. Every renderer already
   * collects the headings and stamps each one an id; what was missing was this half.
   *
   * The entries are buttons and not anchors on purpose. The URL's hash names the document —
   * `#/notes/index.md` — so an anchor reading `#h-0` would rewrite the address saying which file is
   * open and hand the shell a document path called "h-0". A press scrolls instead.
   */
  private drawContents(): void {
    const panel = this.elements["toc-panel"];
    if (panel === undefined) return;
    panel.innerHTML = "";
    el(panel, "h3", "toc-heading").textContent = "Contents";
    const entries = this.contents();
    if (entries.length === 0) {
      // Two emptinesses, and saying which one stands: a Space holding nothing is not a document
      // whose headings are missing. Both are answered with words rather than an empty list under a
      // heading promising one, because the panel is opened often enough that its silence should read.
      el(panel, "p", "toc-empty").textContent =
        this.rendered === undefined ? "No document is open." : "This document holds no headings.";
      return;
    }
    const list = el(panel, "ul", "toc-list");
    for (const entry of entries) {
      const item = el(list, "li", "toc-item");
      // The depth travels in the markup rather than in padding counted here, so the stylesheet
      // keeps the opinion about how far a sub-heading sits from its parent.
      item.dataset["level"] = String(entry.level);
      const jump = el(item, "button", "toc-entry") as HTMLButtonElement;
      jump.type = "button";
      jump.dataset["target"] = entry.id;
      jump.textContent = entry.text;
      name(jump, `Jump to ${entry.text}`);
      jump.addEventListener("click", () => this.jumpToHeading(entry.id));
    }
  }

  /**
   * Scroll to one heading by the id its renderer gave it.
   *
   * The ids live on the rendered document. Under the file's own text there is nothing to point at,
   * and moving nowhere while claiming to have moved is worse than saying which surface holds them.
   */
  private jumpToHeading(id: string): void {
    const view = this.elements["document"];
    const target = view?.querySelector<HTMLElement>(`#${id}`);
    if (target === undefined || target === null) {
      this.showNotice("A heading is named on the rendered document; switch to the rich surface first.");
      return;
    }
    // Where scrollIntoView does not exist there is no scrolling to do, and throwing from a click
    // handler would leave the press unanswered rather than unscrollable.
    if (typeof target.scrollIntoView !== "function") return;
    target.scrollIntoView({ block: "start" });
  }

  /** What an empty Space says: what it is, and how to configure it. */
  private showEmptySpace(): void {
    const view = this.elements["document"];
    if (!view) return;
    const configuration = this.deps.configuration();
    const languages = Object.keys(configuration.mappings);
    const servers = Object.keys(configuration.servers);
    this.replacePane("");
    el(view, "h2", "empty-title").textContent = "This Space holds no documents.";
    el(view, "p", "empty-body").textContent =
      `A Space is the directory this was started at. Add a .md file to it and it will appear here. ` +
      (languages.length > 0
        ? `Configuration: languages with apps: ${languages.join(", ")}; `
        : "Configuration: no language has an app yet; ") +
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

/**
 * A bar control: an icon, and the words in its name rather than beside it.
 *
 * The name is the accessible name *and* the tooltip, so a control that is only a mark still says
 * what it does to anyone who hovers it or reads it aloud.
 */
function button(
  parent: HTMLElement,
  role: string,
  label: string,
  onClick: () => void,
  icon: IconName,
): HTMLButtonElement {
  const node = el(parent, "button", `bar-${role}`);
  node.dataset["role"] = role;
  name(node, label);
  drawIcon(node, icon);
  node.addEventListener("click", onClick);
  return node;
}

/**
 * Put the caret `offset` characters into the pane's text, walking its text nodes to get there.
 *
 * A fallback rather than a mapping: the rich surface's caret is a position in a tree, and turning
 * that into a character offset and back is arithmetic this shell does not need to get right. Where
 * the offset lands past the end, the caret goes to the end rather than nowhere.
 */
function setCaretIn(pane: HTMLElement | undefined, offset: number): void {
  if (pane === undefined || globalThis.document === undefined) return;
  const selection = globalThis.getSelection?.() ?? undefined;
  if (selection === undefined) return;
  const walker = globalThis.document.createTreeWalker(pane, 4 /* SHOW_TEXT */);
  let remaining = offset;
  let node = walker.nextNode();
  let last: Text | null = null;
  while (node !== null) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) break;
    remaining -= length;
    last = node as Text;
    node = walker.nextNode();
  }
  const target = node ?? last;
  if (target === null) return;
  const range = globalThis.document.createRange();
  range.setStart(target, Math.max(0, Math.min(target.textContent?.length ?? 0, remaining)));
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Say what a control is, in the two places a mark cannot say it. */
function name(control: HTMLElement, label: string): void {
  control.setAttribute("aria-label", label);
  control.title = label;
}

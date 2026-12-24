/**
 * The control beside a codeblock's language, and the choice it writes.
 *
 * It sits in the card's bar and is present **before** anything mounts — a person should be
 * able to see which app a block will use without running it, because running it is the
 * expensive part and the wrong one is the annoying one.
 *
 * Two candidates read as a pair; more than two collapse to one dropdown; one carries no
 * control at all, because a choice of one is not a choice. Settled from the prototype in
 * `prototype/candidate-chooser.html`, which was looked at and approved.
 *
 * **A choice does not travel.** It is not written back into the info string and it does not
 * mark the document dirty: it belongs to this card instance, and reopening the document
 * starts from the default the configuration offers. That is a decision, not an omission — a
 * choice that is never written would make "unsaved changes" a promise the save cannot keep.
 */

import type { Candidate } from "../config/config.js";
import { inBand } from "../mount/card.js";

export interface ChooserDeps {
  readonly card: HTMLElement;
  readonly language: string;
  readonly candidates: readonly Candidate[];
  /** The choice written in the info string, if there is one. */
  readonly chosen: Candidate | undefined;
  /** Called with the candidate chosen. The caller decides what a choice costs. */
  onChoose(candidate: Candidate): void;
  /** Why there is nothing to mount, in the words the server used. Shown on request, not printed. */
  noAppsWhy?: string | undefined;
  /** How to fix it, for the same reason as above. */
  noAppsFix?: string | undefined;
}

export interface Chooser {
  readonly element: HTMLElement;
}

export class NoAppsMapped {}

export function drawChooser(deps: ChooserDeps): Chooser {
  const { card, language, candidates, chosen } = deps;

  const bar = card.querySelector<HTMLElement>(".card-bar") ?? ensureBar(card);
  bar.dataset["role"] = "card-bar";

  const holder = document.createElement("span");
  holder.className = "card-chooser";
  bar.appendChild(holder);

  if (candidates.length === 0) {
    // Nothing is mapped, so there is nothing to choose — but *why* is worth knowing, and printing it
    // into the codeblock was the wrong answer twice over: the file's own text gained sentences that
    // are not in the file, and a person reading the rendered document could not tell which of those
    // sentences were theirs. So the reason sits behind an icon in the corner of the block, and is
    // said where they asked for it.
    // Offered in the band above the block: an explanation the person asked for, not a sentence added to
    // their own lines, and not a bare circle they would have to notice first.
    inBand(card).append(infoButton(language, deps.noAppsWhy, deps.noAppsFix));
    card.dataset["unmapped"] = "true";
    return { element: holder };
  }

  // Which apps a language has, and which one is being used: worth knowing, and not worth a sentence
  // sitting above every block in the document. Held behind an icon like the reason nothing is mapped,
  // so the corner of a block says only what it needs to — the choice itself, when there is more than
  // one to make, stays out in the open because making it is the act the card exists for.
  inBand(card).append(appsButton(language, candidates, chosen));

  if (candidates.length === 1) {
    // A choice of one is not a choice, so there is no control to look at.
    return { element: holder };
  }

  const current = chosen ?? candidates[0]!;

  if (candidates.length === 2) {
    const pair = document.createElement("span");
    pair.className = "chooser-pair";
    pair.setAttribute("role", "group");
    for (const candidate of candidates) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chooser-option";
      button.textContent = candidate.server;
      button.dataset["server"] = candidate.server;
      button.setAttribute("aria-pressed", String(candidate === current));
      if (candidate === current) button.dataset["selected"] = "true";
      button.addEventListener("click", () => {
        for (const sibling of pair.querySelectorAll("button")) delete sibling.dataset["selected"];
        button.dataset["selected"] = "true";
        deps.onChoose(candidate);
      });
      pair.appendChild(button);
    }
    holder.appendChild(pair);
  } else {
    const select = document.createElement("select");
    select.className = "chooser-select";
    select.setAttribute("aria-label", `App for ${language}`);
    for (const candidate of candidates) {
      const option = document.createElement("option");
      option.value = candidate.server;
      option.textContent = candidate.server;
      if (candidate === current) option.selected = true;
      select.appendChild(option);
    }
    select.addEventListener("change", () => {
      const picked = candidates.find((c) => c.server === select.value);
      if (picked !== undefined) deps.onChoose(picked);
    });
    holder.appendChild(select);
  }

  return { element: holder };
}

function ensureBar(card: HTMLElement): HTMLElement {
  const existing = card.querySelector<HTMLElement>(".src");
  const bar = document.createElement("div");
  bar.className = "card-bar";
  if (existing !== null) card.insertBefore(bar, existing);
  else card.appendChild(bar);
  return bar;
}

/** What is mapped, and which is in use, on request rather than on screen. */
function appsButton(language: string, candidates: readonly Candidate[], chosen: Candidate | undefined): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card-info chooser-count";
  button.setAttribute("aria-label", `Which apps are mapped to ${language}`);
  button.setAttribute("aria-expanded", "false");
  const inUse = (chosen ?? candidates[0])?.server;
  button.textContent = inUse !== undefined ? "ⓘ" : "ⓘ";

  let popup: HTMLElement | undefined;
  let key: ((event: Event) => void) | undefined;
  const close = (): void => {
    popup?.remove();
    popup = undefined;
    key = undefined;
    button.setAttribute("aria-expanded", "false");
    markBand(button);
  };

  button.addEventListener("click", () => {
    if (popup !== undefined) {
      close();
      return;
    }
    const shown = document.createElement("div");
    shown.className = "info-popup chooser-popup";
    shown.setAttribute("role", "dialog");
    shown.setAttribute("aria-label", `Apps mapped to ${language}`);

    const head = document.createElement("div");
    head.className = "info-popup-head";
    const title = document.createElement("strong");
    title.textContent = `${candidates.length} ${candidates.length === 1 ? "app" : "apps"} mapped to ${language}`;
    head.append(title);
    const shut = document.createElement("button");
    shut.type = "button";
    shut.className = "info-close";
    shut.setAttribute("aria-label", "Close");
    shut.textContent = "✕";
    shut.addEventListener("click", close);
    head.append(shut);
    shown.append(head);

    const list = document.createElement("ul");
    list.className = "app-list";
    for (const candidate of candidates) {
      const item = document.createElement("li");
      // The mark is left to the stylesheet rather than written into the words, which said it twice:
      // once here and once by the rule that marks the row.
      item.textContent = candidate.server;
      if (candidate.server === inUse) item.dataset["inUse"] = "true";
      list.append(item);
    }
    shown.append(list);

    const band = inBand(button.closest(".card") as HTMLElement);
    band.append(shown);
    markBand(button);
    popup = shown;
    button.setAttribute("aria-expanded", "true");
    key = (event: Event) => {
      if ((event as KeyboardEvent).key === "Escape") close();
    };
    globalThis.document.addEventListener("keydown", key);
  });

  return button;
}
/** The icon, its popup, and the two ways out of it. */
function infoButton(language: string, why?: string | undefined, fix?: string | undefined): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card-info";
  button.setAttribute("aria-label", `Why ${language} has no app mapped`);
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "");
  button.textContent = "ⓘ";

  let popup: HTMLElement | undefined;
  const close = (): void => {
    popup?.remove();
    popup = undefined;
    button.setAttribute("aria-expanded", "false");
    key = undefined;
    markBand(button);
  };
  let key: ((event: Event) => void) | undefined;

  button.addEventListener("click", () => {
    if (popup !== undefined) {
      close();
      return;
    }
    const shown = document.createElement("div");
    shown.className = "info-popup";
    shown.setAttribute("role", "dialog");
    shown.setAttribute("aria-label", `No app mapped to ${language}`);

    const head = document.createElement("div");
    head.className = "info-popup-head";
    const title = document.createElement("strong");
    title.textContent = why ?? `No app is mapped to ${language}.`;
    head.append(title);

    const shut = document.createElement("button");
    shut.type = "button";
    shut.className = "info-close";
    shut.setAttribute("aria-label", "Close");
    shut.textContent = "✕";
    shut.addEventListener("click", close);
    head.append(shut);

    shown.append(head);
    if (fix !== undefined && fix !== why) {
      const body = document.createElement("p");
      body.textContent = fix;
      shown.append(body);
    }

    const band = inBand(button.closest(".card") as HTMLElement);
    band.append(shown);
    markBand(button);
    popup = shown;
    button.setAttribute("aria-expanded", "true");
    // Escape is the way out a person reaches for first, and a popup pinned to the corner of a block
    // would otherwise stay until clicked.
    key = (event: Event) => {
      if ((event as KeyboardEvent).key === "Escape") close();
    };
    globalThis.document.addEventListener("keydown", key);
  });

  return button;
}

/**
 * Whether this card has anything open, marked where both the stylesheet and a test can read it.
 *
 * A band filled pale while nothing is asked would be decoration over the person's own codeblock — a stripe on
 * every block in the document, competing with the text for attention before anyone wanted anything. So the
 * colour belongs to a question having been opened, not to there being a question.
 */
function markBand(from: HTMLElement): void {
  // Reached from whatever was clicked rather than passed down: these buttons are built outside the card's own
  // code, and threading a card through each of them would put one thing's business into three signatures.
  const host = (from.closest(".card") ?? from.parentElement) as HTMLElement | null;
  if (host === null) return;
  const band = inBand(host);
  const open = [...band.querySelectorAll(":scope > [role=dialog]")].some((panel) => !panel.hasAttribute("hidden"));
  if (open) band.dataset["open"] = "true";
  else delete band.dataset["open"];
}

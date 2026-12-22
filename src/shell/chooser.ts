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
 * Choosing is **editing**. It marks the document dirty and Save is the person's to press —
 * nothing is written until someone says save, which is the same rule every other change
 * follows and the reason a choice cannot vanish on a close.
 */

import type { Candidate } from "../config/config.js";

export interface ChooserDeps {
  readonly card: HTMLElement;
  readonly language: string;
  readonly candidates: readonly Candidate[];
  /** The choice written in the info string, if there is one. */
  readonly chosen: Candidate | undefined;
  /** Called with the candidate chosen. The caller decides what a choice costs. */
  onChoose(candidate: Candidate): void;
  /** What to say when nothing is mapped, and how to fix it. */
  noAppsFix?: string | undefined;
}

export interface Chooser {
  readonly element: HTMLElement;
  /** How the choice is written into the info string. */
  readonly token: string;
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
    const note = document.createElement("span");
    note.className = "chooser-none";
    note.textContent = "no app mapped";
    holder.appendChild(note);
    const fix = document.createElement("span");
    fix.className = "chooser-fix";
    fix.textContent = deps.noAppsFix ?? "Add a mapping for it in markdown-mcp.json at the Space root.";
    holder.appendChild(fix);
    card.dataset["unmapped"] = "true";
    return { element: holder, token: "" };
  }

  const count = document.createElement("span");
  count.className = "chooser-count";
  count.textContent = `${candidates.length} ${candidates.length === 1 ? "candidate" : "candidates"}`;
  holder.appendChild(count);

  if (candidates.length === 1) {
    // A choice of one is not a choice, so there is no control to look at.
    return { element: holder, token: "" };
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

  return { element: holder, token: `app=${current.server}` };
}

function ensureBar(card: HTMLElement): HTMLElement {
  const existing = card.querySelector<HTMLElement>(".src");
  const bar = document.createElement("div");
  bar.className = "card-bar";
  if (existing !== null) card.insertBefore(bar, existing);
  else card.appendChild(bar);
  return bar;
}

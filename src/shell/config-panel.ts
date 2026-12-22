/**
 * Drawing the configuration form over the file.
 *
 * The form holds no state of its own — every time the panel is drawn it reads the file
 * again — so a hand edit made outside is what the panel shows. Saving goes through the
 * read-check-write path, so a save cannot clobber a hand edit made in the meantime.
 *
 * Only mappings are drawn and written. Servers and secrets are the person's, and this
 * panel writes to a file that may be committed beside the documents.
 */

import type { ConfigForm, FormSnapshot } from "../config/form.js";

export interface ConfigPanelDeps {
  readonly panel: HTMLElement;
  readonly form: ConfigForm;
  /** Where to report what happened, in the panel itself. */
  report?(message: string, ok: boolean): void;
}

export class ConfigPanel {
  /** What was on disk when the panel was drawn. A save is checked against this. */
  private snapshot: FormSnapshot | undefined;

  constructor(private readonly deps: ConfigPanelDeps) {}

  /** Draw the panel from the file as it is now. */
  draw(): void {
    const { panel } = this.deps;
    panel.innerHTML = "";
    this.snapshot = this.deps.form.show();
    const configuration = this.snapshot.configuration;

    const heading = document.createElement("h3");
    heading.textContent = "Configuration";
    panel.appendChild(heading);

    const note = document.createElement("p");
    note.textContent =
      "Mappings live here, in markdown-mcp.json at the Space root. Servers and secrets " +
      "belong in your own configuration file, because this one may be committed.";
    panel.appendChild(note);

    const list = document.createElement("label");
    list.className = "config-mappings";
    list.textContent = "Languages and their apps";
    const area = document.createElement("textarea");
    area.rows = 8;
    area.value = toTextarea(configuration.mappings);
    area.dataset["role"] = "mappings";
    list.appendChild(area);
    panel.appendChild(list);

    const save = document.createElement("button");
    save.textContent = "Save";
    save.dataset["role"] = "save-configuration";
    save.addEventListener("click", () => this.save(area.value));
    panel.appendChild(save);
  }

  private save(text: string): void {
    let parsed: Record<string, unknown>;
    try {
      parsed = fromTextarea(text);
    } catch (error) {
      this.report(`That could not be read: ${String(error)}`, false);
      return;
    }
    // Checked against what the panel was *drawn* from. Re-reading here would always
    // match, and the check would be theatre.
    const snapshot = this.snapshot ?? this.deps.form.show();
    try {
      this.deps.form.save(
        { servers: snapshot.configuration.servers, mappings: parsed as never },
        snapshot.expected,
      );
      this.report("Saved.", true);
      this.draw();
    } catch (error) {
      this.report(String(error), false);
    }
  }

  private report(message: string, ok: boolean): void {
    if (this.deps.report) {
      this.deps.report(message, ok);
      return;
    }
    const existing = this.deps.panel.querySelector(".config-report");
    existing?.remove();
    const node = document.createElement("p");
    node.className = "config-report";
    node.textContent = message;
    node.dataset["ok"] = String(ok);
    this.deps.panel.appendChild(node);
  }
}

/** Mappings as text a person can edit: one language, one candidate per line. */
export function toTextarea(mappings: Record<string, readonly { uri: string; server: string }[]>): string {
  return Object.entries(mappings)
    .map(([language, candidates]) =>
      candidates.map((c) => `${language}\t${c.uri}\t${c.server}`).join("\n"),
    )
    .join("\n");
}

export function fromTextarea(text: string): Record<string, { uri: string; server: string }[]> {
  const mappings: Record<string, { uri: string; server: string }[]> = {};
  for (const line of text.split("\n")) {
    if (line.trim().length === 0) continue;
    const [language, uri, server] = line.split("\t").map((part) => part?.trim());
    if (!language || !uri || !server) {
      throw new Error(`"${line}" is not a language, a uri and a server, in that order`);
    }
    (mappings[language] ??= []).push({ uri, server });
  }
  return mappings;
}

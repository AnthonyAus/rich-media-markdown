/**
 * The queue of concepts asked for from highlighted words.
 *
 * An offer is what a View can honestly leave behind: a card cannot start a turn in the person's
 * chat, so what it leaves is a record that waits. Nothing here runs anything. Adding appends a
 * line; taking removes lines and hands them back. What an offer becomes is the work of whoever
 * comes looking — an agent turn, or the person asking for one.
 *
 * The queue lives beside the documents rather than among them: a hidden directory at the Space
 * root, referenced by no document and untouched by any save. The Space is versioned markdown
 * whose saves splice bytes, and a queue written among the documents would make the tree lie
 * about what changed. It is machine state, safe to delete: deleting it loses waiting offers and
 * nothing else.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { accepts } from "./arguments.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { uiMeta } from "./tools.js";

export interface ConceptOffer {
  readonly id: string;
  readonly createdAt: string;
  /** The document the words were highlighted in, relative to the Space. */
  readonly document: string;
  /** The words themselves. */
  readonly anchor: string;
  /** What the person wrote in the box, if anything. */
  readonly body: string;
  /** The prompt as the View assembled it, when it sent one. */
  readonly prompt: string;
}

export type NewConceptOffer = Pick<ConceptOffer, "document" | "anchor" | "body" | "prompt">;

/** Where a Space keeps its waiting offers. */
export function offersPath(spaceRoot: string): string {
  return join(spaceRoot, ".markdown-mcp", "offers.jsonl");
}

export class OfferQueue {
  constructor(readonly file: string) {}

  static at(spaceRoot: string): OfferQueue {
    return new OfferQueue(offersPath(spaceRoot));
  }

  // One change at a time: two writers rewriting the same file would lose whichever landed last.
  private chain: Promise<unknown> = Promise.resolve();

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async readAll(): Promise<ConceptOffer[]> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const records: ConceptOffer[] = [];
    text.split("\n").forEach((line, index) => {
      if (line.trim().length === 0) return;
      try {
        records.push(JSON.parse(line) as ConceptOffer);
      } catch {
        // Named rather than dropped: a line that cannot be read may be someone's offer, and a
        // queue that silently forgets lines is a queue nobody can trust.
        throw new Error(
          `The offer queue at ${this.file} holds a line that is not JSON (line ${index + 1}). It was not overwritten; the file can be deleted to lose only waiting offers.`,
        );
      }
    });
    return records;
  }

  private async writeAll(records: readonly ConceptOffer[]): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, records.map((record) => JSON.stringify(record)).join("\n") + (records.length > 0 ? "\n" : ""), "utf8");
    await rename(tmp, this.file);
  }

  /** Put an offer in. It waits until someone takes it. */
  async add(offer: NewConceptOffer): Promise<ConceptOffer> {
    return this.exclusive(async () => {
      const record: ConceptOffer = { ...offer, id: randomUUID(), createdAt: new Date().toISOString() };
      const all = await this.readAll();
      all.push(record);
      await this.writeAll(all);
      return record;
    });
  }

  /** The offers waiting, oldest first. */
  async list(document?: string): Promise<ConceptOffer[]> {
    const all = await this.readAll();
    return all
      .filter((record) => document === undefined || record.document === document)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  /** Take named offers out — every waiting one when no ids are given — and hand them back. */
  async take(ids?: readonly string[]): Promise<ConceptOffer[]> {
    return this.exclusive(async () => {
      const all = await this.readAll();
      if (ids === undefined || ids.length === 0) {
        await this.writeAll([]);
        return all;
      }
      const wanted = new Set(ids);
      const kept: ConceptOffer[] = [];
      const taken: ConceptOffer[] = [];
      for (const record of all) (wanted.has(record.id) ? taken : kept).push(record);
      const missing = ids.filter((id) => !taken.some((t) => t.id === id));
      if (missing.length > 0) {
        throw new Error(`No waiting offer with id ${missing[0]}${missing.length > 1 ? ` (and ${missing.length - 1} more)` : ""}; nothing was taken.`);
      }
      await this.writeAll(kept);
      return taken;
    });
  }
}

/** The three tools the queue answers with: put in, look, take out. */
export function registerOffers(server: McpServer, queue: OfferQueue): void {
  server.registerTool(
    "_offer_concept",
    {
      title: "Offer a concept",
      description:
        "Put an offer in this Space's queue: a concept asked for from highlighted words, to wait " +
        "until someone comes looking. Nothing here is sent anywhere and nothing runs itself — an " +
        "offer waits for an agent turn, or for the person to ask for one.",
      inputSchema: accepts(
        "_offer_concept",
        {
          document: z.string().describe("The document the words were highlighted in, relative to the Space"),
          anchor: z.string().describe("The words that were highlighted"),
          body: z.string().optional().default("").describe("What the person wrote in the box, if anything"),
          prompt: z.string().optional().default("").describe("The prompt as the View assembled it, when it sent one"),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ document, anchor, body, prompt }) => {
      const record = await queue.add({ document, anchor, body: body ?? "", prompt: prompt ?? "" });
      return {
        content: [{ type: "text", text: `Offer ${record.id} is waiting.` }],
        structuredContent: { offer: record },
      };
    },
  );

  server.registerTool(
    "pending_offers",
    {
      title: "List pending offers",
      description: "The offers waiting in this Space's queue, oldest first. An offer waiting is a request for the work it names.",
      inputSchema: accepts(
        "pending_offers",
        {
          document: z.string().optional().describe("Only offers from this document, relative to the Space"),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ document }) => {
      const offers = await queue.list(document);
      const lines = offers.map((offer) => `${offer.id}  from ${offer.document}: "${offer.anchor}"`);
      return {
        content: [{ type: "text", text: lines.join("\n") || "(none waiting)" }],
        structuredContent: { offers },
      };
    },
  );

  server.registerTool(
    "take_offers",
    {
      title: "Take offers",
      description:
        "Take the named offers out of the queue — or every waiting offer when none are named — " +
        "and get them back. Taking is how an offer stops waiting.",
      inputSchema: accepts(
        "take_offers",
        {
          ids: z.array(z.string()).optional().describe("The offer ids to take; omitted takes every waiting offer"),
        },
      ),
      _meta: uiMeta(),
    },
    async ({ ids }) => {
      const taken = await queue.take(ids !== undefined && ids.length > 0 ? ids : undefined);
      const lines = taken.map((offer) => `— from ${offer.document}: "${offer.anchor}"\n${offer.prompt}`);
      return {
        content: [{ type: "text", text: lines.join("\n\n") || "(no offers were waiting)" }],
        structuredContent: { offers: taken },
      };
    },
  );
}

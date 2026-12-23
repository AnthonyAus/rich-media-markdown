/**
 * The queue of offers: durable, waited on, and drained by whoever comes looking.
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OfferQueue, offersPath } from "../src/server/offers.js";

let dir: string | undefined;

afterEach(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function fresh(): Promise<OfferQueue> {
  dir = await mkdtemp(path.join(tmpdir(), "offers-"));
  return OfferQueue.at(dir);
}

/** A queue over a file seeded with lines, for ordering and damage. */
async function seeded(lines: string[]): Promise<OfferQueue> {
  const queue = await fresh();
  await mkdir(path.dirname(queue.file), { recursive: true });
  await writeFile(queue.file, lines.join("\n") + "\n", "utf8");
  return queue;
}

describe("the queue", () => {
  it("keeps offers beside the documents, never among them", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "offers-"));
    expect(offersPath(dir)).toBe(path.join(dir, ".markdown-mcp", "offers.jsonl"));
  });

  it("puts an offer in and reads it back, with a mark of when", async () => {
    const queue = await fresh();
    const added = await queue.add({ document: "a.md", anchor: "the city", body: "noir", prompt: "p" });
    expect(added.id.length).toBeGreaterThan(0);
    expect(new Date(added.createdAt).toString()).not.toBe("Invalid Date");
    expect(await queue.list()).toEqual([added]);
  });

  it("keeps offers when the queue is opened again from the file alone", async () => {
    const queue = await fresh();
    await queue.add({ document: "a.md", anchor: "x", body: "", prompt: "p" });
    const reopened = new OfferQueue(queue.file);
    expect(await reopened.list()).toHaveLength(1);
  });

  it("lists oldest first and narrows to one document when asked", async () => {
    const record = (id: string, document: string, createdAt: string) =>
      JSON.stringify({ id, createdAt, document, anchor: id, body: "", prompt: "" });
    const queue = await seeded([
      record("b", "b.md", "2026-01-02T00:00:00.000Z"),
      record("a", "a.md", "2026-01-01T00:00:00.000Z"),
    ]);
    const all = await queue.list();
    expect(all.map((o) => o.id)).toEqual(["a", "b"]);
    expect((await queue.list("b.md")).map((o) => o.id)).toEqual(["b"]);
  });

  it("takes named offers out and leaves the rest waiting", async () => {
    const queue = await fresh();
    const keep = await queue.add({ document: "a.md", anchor: "keep", body: "", prompt: "" });
    const drop = await queue.add({ document: "a.md", anchor: "drop", body: "", prompt: "" });
    const taken = await queue.take([drop.id]);
    expect(taken.map((o) => o.id)).toEqual([drop.id]);
    expect(await queue.list()).toEqual([keep]);
  });

  it("takes every waiting offer when given no ids", async () => {
    const queue = await fresh();
    await queue.add({ document: "a.md", anchor: "one", body: "", prompt: "" });
    await queue.add({ document: "b.md", anchor: "two", body: "", prompt: "" });
    expect(await queue.take()).toHaveLength(2);
    expect(await queue.list()).toHaveLength(0);
  });

  it("names the offer it was not given and takes nothing", async () => {
    const queue = await fresh();
    const kept = await queue.add({ document: "a.md", anchor: "x", body: "", prompt: "" });
    await expect(queue.take(["no-such-id"])).rejects.toThrow(/no-such-id/);
    expect(await queue.list()).toEqual([kept]);
  });

  it("keeps every offer when several are put in at once", async () => {
    const queue = await fresh();
    await Promise.all(
      Array.from({ length: 5 }, (_, i) => queue.add({ document: "a.md", anchor: `w${i}`, body: "", prompt: "" })),
    );
    expect(await queue.list()).toHaveLength(5);
  });

  it("says so when the file holds a line that is not JSON, rather than dropping it", async () => {
    const queue = await seeded(["not json at all"]);
    await expect(queue.list()).rejects.toThrow(/not JSON/);
  });
});

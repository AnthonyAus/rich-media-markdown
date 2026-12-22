import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["document"] = dom.window.document;

import { ConsentLedger } from "../src/mount/consent.js";
import { Card } from "../src/mount/card.js";
import { Mounter, type ObserverFactory } from "../src/mount/mounter.js";

/** An observer a test can trigger by hand. */
function fakeObserver(): ObserverFactory & { intersect(target: HTMLElement): void } {
  let callback: ((entry: { target: HTMLElement; isIntersecting: boolean }) => void) | undefined;
  const factory: ObserverFactory & { intersect(target: HTMLElement): void } = (onIntersect) => {
    callback = onIntersect;
    return { observe: () => {}, disconnect: () => {} };
  };
  factory.intersect = (target) => callback?.({ target, isIntersecting: true });
  return factory;
}

function card(language = "d2", server = "isometric-diagram") {
  const element = dom.window.document.createElement("div");
  element.className = "card";
  element.dataset["language"] = language;
  const source = dom.window.document.createElement("pre");
  source.className = "src";
  source.textContent = "A -> B";
  element.appendChild(source);
  dom.window.document.getElementById("app")!.appendChild(element);
  return new Card({ language, meta: "app=isometric", source: "A -> B", server }, element);
}

describe("consent", () => {
  it("asks once per server, not once per app", async () => {
    const asked: string[] = [];
    const ledger = new ConsentLedger(async (server) => {
      asked.push(server);
      return true;
    });
    await ledger.mayMount("isometric-diagram");
    await ledger.mayMount("isometric-diagram");
    await ledger.mayMount("isometric-diagram");
    expect(asked).toEqual(["isometric-diagram"]);
    expect(ledger.timesAsked).toBe(1);
  });

  it("asks again for a different server", async () => {
    const asked: string[] = [];
    const ledger = new ConsentLedger((server) => {
      asked.push(server);
      return true;
    });
    await ledger.mayMount("one");
    await ledger.mayMount("two");
    expect(asked).toEqual(["one", "two"]);
  });

  it("remembers a refusal and does not ask twice to change it", async () => {
    const ledger = new ConsentLedger(async () => false);
    expect(await ledger.mayMount("s")).toBe("refused");
    expect(await ledger.mayMount("s")).toBe("refused");
    expect(ledger.timesAsked).toBe(1);
  });

  it("asks again when told to forget", async () => {
    const ledger = new ConsentLedger(async () => true);
    await ledger.mayMount("s");
    ledger.forget("s");
    await ledger.mayMount("s");
    expect(ledger.timesAsked).toBe(2);
  });
});

describe("a card", () => {
  it("shows its source first and keeps it visible", () => {
    const c = card();
    expect(c.sourceIsVisible).toBe(true);
    expect(c.state).toBe("source");
  });

  it("reports a failure with a cause and a fix, and keeps the source", () => {
    const c = card();
    c.fail("That server cannot be reached", "Check it is configured, or read the source below.");
    expect(c.state).toBe("failed");
    expect(c.element.querySelector(".card-failure")?.textContent).toContain("cannot be reached");
    expect(c.sourceIsVisible).toBe(true);
  });

  it("goes back to source when unmounted", () => {
    const c = card();
    c.beginMount();
    const frame = dom.window.document.createElement("iframe");
    c.markMounted(frame);
    expect(c.state).toBe("mounted");
    c.unmount();
    expect(c.state).toBe("source");
    expect(c.element.querySelector("iframe")).toBeNull();
  });
});

describe("the mounter", () => {
  it("mounts nothing until a card is in view", async () => {
    const observer = fakeObserver();
    let mounted = 0;
    const mounter = new Mounter({
      observe: observer,
      mount: async () => {
        mounted++;
      },
    });
    const c = card();
    mounter.watch(c);
    await new Promise((r) => setTimeout(r, 0));
    expect(mounted).toBe(0);
    expect(c.state).toBe("source");
  });

  it("mounts when the card comes into view", async () => {
    const observer = fakeObserver();
    const mounter = new Mounter({
      observe: observer,
      mount: async (c) => {
        c.markMounted(dom.window.document.createElement("iframe"));
      },
    });
    const c = card();
    mounter.watch(c);
    observer.intersect(c.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(c.state).toBe("mounted");
    expect(mounter.mountedCards).toHaveLength(1);
  });

  it("does not remount a card that scrolls out and back", async () => {
    const observer = fakeObserver();
    let mounts = 0;
    const mounter = new Mounter({
      observe: observer,
      mount: async (c) => {
        mounts++;
        c.markMounted(dom.window.document.createElement("iframe"));
      },
    });
    const c = card();
    mounter.watch(c);
    observer.intersect(c.element);
    await new Promise((r) => setTimeout(r, 5));
    observer.intersect(c.element);
    observer.intersect(c.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(mounts).toBe(1);
  });

  it("mounts a second card independently", async () => {
    const observer = fakeObserver();
    const mounter = new Mounter({
      observe: observer,
      mount: async (c) => {
        c.markMounted(dom.window.document.createElement("iframe"));
      },
    });
    const first = card("d2", "one");
    const second = card("mermaid", "two");
    mounter.watch(first);
    mounter.watch(second);
    observer.intersect(first.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(mounter.mountedCards).toHaveLength(1);
    expect(second.state).toBe("source");
  });

  it("names the fault rather than quoting the error at the person", async () => {
    const observer = fakeObserver();
    const mounter = new Mounter({
      observe: observer,
      mount: async () => {
        throw new Error("spawn ENOENT");
      },
    });
    const c = card();
    mounter.watch(c);
    observer.intersect(c.element);
    await new Promise((r) => setTimeout(r, 5));
    const text = c.element.querySelector(".card-failure")?.textContent ?? "";
    expect(text).toContain("could not be reached");
    expect(text).not.toContain("ENOENT");
    expect(c.sourceIsVisible).toBe(true);
  });

  it("reports a failed mount on the card rather than swallowing it", async () => {
    const observer = fakeObserver();
    const mounter = new Mounter({
      observe: observer,
      mount: async () => {
        throw new Error("That resource is above the size a card will mount");
      },
    });
    const c = card();
    mounter.watch(c);
    observer.intersect(c.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(c.state).toBe("failed");
    expect(c.element.querySelector(".card-failure")?.textContent).toContain("above the size");
  });

  it("tells every app before removing it, and only when the document goes", async () => {
    const observer = fakeObserver();
    const told: string[] = [];
    const mounter = new Mounter({
      observe: observer,
      mount: async (c) => {
        c.markMounted(dom.window.document.createElement("iframe"));
      },
      teardown: (c) => {
        told.push(c.spec.language);
      },
    });
    const c = card();
    mounter.watch(c);
    observer.intersect(c.element);
    await new Promise((r) => setTimeout(r, 5));
    expect(told).toEqual([]);

    mounter.teardownDocument();
    expect(told).toEqual(["d2"]);
    expect(mounter.mountedCards).toHaveLength(0);
    expect(mounter.isWatched).toBe(0);
  });
});

describe("a card's height", () => {
  it("takes what the app asks for", () => {
    const c = card();
    c.beginMount();
    const frame = dom.window.document.createElement("iframe");
    c.markMounted(frame, 300);
    expect(frame.style.height).toBe("300px");
    expect(frame.dataset["scrollsInside"]).toBe("false");
  });

  it("caps it and scrolls inside beyond the cap", () => {
    const c = card();
    c.beginMount();
    const frame = dom.window.document.createElement("iframe");
    c.markMounted(frame, 9000);
    expect(Number(frame.style.height.replace("px", ""))).toBeLessThanOrEqual(800);
    expect(frame.dataset["scrollsInside"]).toBe("true");
  });

  it("mounts with no height at all when the app reported none", () => {
    const c = card();
    c.beginMount();
    const frame = dom.window.document.createElement("iframe");
    c.markMounted(frame);
    expect(frame.style.height).toBe("");
  });
});

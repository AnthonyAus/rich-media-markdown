import { JSDOM } from "jsdom";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { MOUNT_SLOTS, PreviewsOrigin } from "../src/preview/server.js";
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

  it("shows only the app once it has mounted, and brings the source back when it goes", () => {
    const c = card();
    c.beginMount();
    c.markMounted(dom.window.document.createElement("iframe"));
    expect(c.element.querySelector("iframe"), "the app is on screen").not.toBeNull();
    expect(c.sourceIsVisible, "and the block's own text is not beside it").toBe(false);
    c.unmount();
    expect(c.element.querySelector("iframe"), "the app went away").toBeNull();
    expect(c.sourceIsVisible, "so the source comes back rather than having been thrown out").toBe(true);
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

describe("a block's history, kept beside the block", () => {
  it("records what happened, and offers it behind an icon rather than in print", () => {
    const block1 = card();
    block1.record("asked isometric's server for an app");
    block1.record("served from http://127.0.0.1:9/w/abc");
    expect(block1.history).toHaveLength(2);
    expect(block1.element.textContent, "nothing is printed into the card by default").not.toContain("http://127.0.0.1:9");
    const button = block1.element.querySelector<HTMLButtonElement>(".card-diary")!;
    expect(button, "offered somewhere on the card").not.toBeNull();
    expect(button?.getAttribute("aria-label")).toBe("What happened to this block");
    button.click();
    const lines = [...block1.element.querySelectorAll(".diary-popup li")].map((item) => item.textContent);
    expect(lines.join(" | ")).toContain("served from http://127.0.0.1:9/w/abc");
    block1.element.querySelector<HTMLButtonElement>(".diary-close")?.click();
    expect(block1.element.querySelector(".diary-popup"), "and closes again").toBeNull();
  });

  it("keeps the history with the card it belongs to, not with the page", () => {
    const earlier = card();
    const later = card();
    earlier.record("only mine");
    expect(later.history).toEqual([]);
  });
});

describe("the pale band a card offers its questions in", () => {
  it("holds whatever may be asked about it, and is made only when there is something to ask", () => {
    const untouched = card();
    expect(untouched.element.querySelector(".card-band"), "a card with nothing to say shows no stripe").toBeNull();

    const spoken = card();
    spoken.record("served from http://127.0.0.1:9/w/abc");
    const band = spoken.element.querySelector<HTMLElement>(".card-band")!;
    expect(band, "one band across the top of the card").not.toBeNull();
    expect(band.querySelector<HTMLButtonElement>(".card-diary")?.getAttribute("aria-label")).toBe(
      "What happened to this block",
    );
    // Above the source rather than inside it: the band frames the answer instead of joining the question.
    expect(spoken.element.firstElementChild, "and comes before what the card says").toBe(band);
  });
});

describe("the band's colour belongs to a question having been asked", () => {
  it("is unmarked while nothing is open, and marked once something is", () => {
    const spoken = card();
    spoken.record("served from http://127.0.0.1:9/w/abc");
    const band = spoken.element.querySelector<HTMLElement>(".card-band")!;
    // A pale stripe above every codeblock would be a border on the person's own text, so there is no fill
    // until an icon has actually been pressed.
    expect(band.dataset["open"], "nothing asked yet").toBeUndefined();

    spoken.element.querySelector<HTMLButtonElement>(".card-diary")!.click();
    expect(band.dataset["open"], "asked").toBe("true");
    expect(spoken.element.querySelectorAll('[role="dialog"]')).toHaveLength(1);

    spoken.element.querySelector<HTMLButtonElement>(".diary-close")!.click();
    expect(band.dataset["open"], "and unmarked again once answered").toBeUndefined();
  });
});

describe("a card reconsidering its measure when the surface changes shape", () => {
  it("scales a height an app reported rather than trusting it forever", () => {
    const framed = card();
    const frame = framed.element.ownerDocument.createElement("iframe");
    Object.defineProperty(framed.element, "clientWidth", { value: 600, configurable: true });
    framed.markMounted(frame, 400);
    expect(framed.element.dataset["height"]).toBe("400");

    Object.defineProperty(framed.element, "clientWidth", { value: 900, configurable: true });
    framed.relayout();
    // Proportional rather than re-measured: a cross-origin document will not say how tall it has become, and
    // inventing a number would answer a question nobody asked.
    expect(Number.parseInt(framed.element.dataset["height"] ?? "", 10)).toBeGreaterThan(400);
    expect(frame.style.height).toBe(`${framed.element.dataset["height"]}px`);
  });

  it("leaves a card whose app said nothing to the stylesheet", () => {
    const fluid = card();
    const frame = fluid.element.ownerDocument.createElement("iframe");
    fluid.markMounted(frame);
    Object.defineProperty(fluid.element, "clientWidth", { value: 1200, configurable: true });
    fluid.relayout();
    expect(fluid.element.dataset["height"], "no measure was ever reported").toBeUndefined();
    expect(frame.style.height, "and nothing is invented for it").toBe("");
  });
});

describe("the numbers mounts land on", () => {
  it("offers the ones used last before taking any the system will hand out", async () => {
    const busy = createServer();
    await new Promise<void>((resolve) => busy.listen(0, "127.0.0.1", resolve));
    const taken = (busy.address() as AddressInfo).port;
    const previews = new PreviewsOrigin({ prefer: [taken, 51001] });
    try {
      await previews.start();
      const ports = previews.origins.map((origin) => Number(/:(\d+)$/.exec(origin)?.[1]));
      // The first choice belonged to somebody else, so it fell back rather than refusing to serve at all.
      expect(ports).not.toContain(taken);
      expect(ports.length).toBe(MOUNT_SLOTS);
      expect(new Set(ports).size).toBe(MOUNT_SLOTS);
    } finally {
      await previews.close();
      busy.close();
    }
  });
});

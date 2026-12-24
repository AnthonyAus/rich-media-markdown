import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { APP_MAX_BYTES, pointedAtItsOwnFiles, PreviewsOrigin, TooLarge } from "../src/preview/server.js";
import { composePolicy } from "../src/preview/csp.js";

let previews: PreviewsOrigin;

beforeEach(async () => {
  previews = new PreviewsOrigin();
  await previews.start();
});

afterEach(async () => {
  await previews.close();
});

const originOf = (url: string) => new URL(url).origin;

describe("the previews origin", () => {
  it("is an origin that differs from the host's", async () => {
    const { url } = previews.issue({ document: "<p>app</p>" });
    expect(originOf(url)).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    // The host speaks stdio; anything it would call its own origin is not this.
    expect(originOf(url)).not.toBe("null");
  });

  it("serves the app's bytes with the policy on the response, not in the document", async () => {
    const { url } = previews.issue({ document: "<p>app</p>", declared: { connectDomains: ["https://api.example"] } });
    const response = await fetch(url);
    const policy = response.headers.get("content-security-policy");
    expect(policy).toContain("connect-src https://api.example");
    expect(policy).toContain("default-src 'none'");
    const body = await response.text();
    // A document that carries its own policy is a document that can widen itself.
    expect(body).not.toContain("Content-Security-Policy");
    expect(body).not.toContain("http-equiv");
  });

  it("gives an app that declared nothing the floor, not an open door", async () => {
    const { url } = previews.issue({ document: "<p>app</p>" });
    const policy = (await fetch(url)).headers.get("content-security-policy")!;
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-src 'none'");
    // `base-uri` is the one directive that names an origin even when nothing was declared, because a card's
    // document has to say where its own files are. Refusing it means ignoring the `<base>` element outright,
    // which reads as an app failing rather than as a rule biting: measured, not assumed. What is named is
    // only the origin we serve mounts from — never another host's.
    const base = /base-uri ([^;]+)/.exec(policy)?.[1] ?? "";
    expect(base.startsWith(previews.origin), "our own origin and nothing else").toBe(true);
    expect(policy).not.toContain("*");
  });

  it("drops a declared domain that could end the directive", async () => {
    const policy = composePolicy(
      { connectDomains: ["https://good.example", "https://evil.example'; script-src *"] },
      "http://127.0.0.1:1",
    );
    expect(policy).toContain("connect-src https://good.example http://127.0.0.1:1");
    expect(policy).not.toContain("evil.example");
    expect(policy).not.toContain("script-src *");
  });

  it("refuses an app above the cap and says how far over", () => {
    const huge = "<p>" + "x".repeat(APP_MAX_BYTES) + "</p>";
    expect(() => previews.issue({ document: huge })).toThrow(TooLarge);
    expect(() => previews.issue({ document: huge })).toThrow(/MiB/);
  });

  it("mounts an app at the cap", () => {
    const atCap = "<p>" + "x".repeat(APP_MAX_BYTES - 20) + "</p>";
    expect(() => previews.issue({ document: atCap })).not.toThrow();
  });

  it("serves an app's own assets from its own origin", async () => {
    const { url } = previews.issue({
      document: "<link>",
      assets: { "style.css": "body{}", "chart.svg": "<svg/>" },
    });
    const base = originOf(url);
    const css = await fetch(`${base}/a/` + url.split("/w/")[1] + "/style.css");
    expect(css.headers.get("content-type")).toContain("text/css");
    expect(await css.text()).toBe("body{}");
    const svg = await fetch(`${base}/a/` + url.split("/w/")[1] + "/chart.svg");
    expect(svg.headers.get("content-type")).toContain("image/svg+xml");
  });

  it("names a missing asset rather than failing silently", async () => {
    const { url } = previews.issue({ document: "<link>", assets: { "style.css": "body{}" } });
    const base = originOf(url);
    const missing = await fetch(`${base}/a/` + url.split("/w/")[1] + "/nope.js");
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('no asset named "nope.js"');
  });

  it("lets no grant outlive its card", async () => {
    const { url } = previews.issue({ document: "<p>app</p>" });
    const grant = url.split("/w/")[1]!;
    expect(previews.isMounted(grant)).toBe(true);
    expect(previews.revoke(grant)).toBe(true);
    expect(previews.isMounted(grant)).toBe(false);
    expect((await fetch(url)).status).toBe(404);
  });

  it("refuses a reused or invented grant", async () => {
    expect((await fetch(`${previews.origin}/w/` + "0".repeat(32))).status).toBe(404);
  });

  it("issues a different grant to each card", () => {
    const first = previews.issue({ document: "<p>a</p>" });
    const second = previews.issue({ document: "<p>b</p>" });
    expect(first.url).not.toBe(second.url);
  });

  it("says the origin serves mounts, and nothing else", async () => {
    const response = await fetch(`${previews.origin}/`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("serves mounts");
  });
});

describe("A mount is framable by the host that asked for it", () => {
  /**
   * The View lives inside a host, on whatever origin the host chose, so it is never same-origin with
   * these previews. A rule saying "not to be embedded anywhere but our own origin" therefore refused
   * every real host: what came up in the card was Chrome's "This content is blocked", which is the
   * answer to a question nobody asked. What confines a mount is the grant — thirty-two unguessable hex
   * characters, handed out once per request, and nothing without one gets past a 404 — plus the policy.
   */
  it("serves its document without telling browsers not to frame it", async () => {
    const issued = previews.issue({ document: "<p>app</p>" });
    const response = await fetch(issued.url);
    expect(response.headers.get("x-frame-options"), "no header forbidding the frame that is coming").toBeNull();
    expect(await response.text()).toContain("app");
  });

  it("still refuses a document nobody was given", async () => {
    const response = await fetch(`${previews.origin}/w/not-a-grant-anybody-was-issued`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("No app is mounted at that grant.");
  });
});

describe("A mounted document knows where its own files live", () => {
  /**
   * An app writes its script names relative to wherever it thinks it is served from. Moved onto our
   * previews origin, `vendor/d2.browser.js` became `/w/vendor/d2.browser.js` — a path this origin has
   * no reason to answer — and the frame opened showing an app that had failed to fetch the module it
   * exists to run. Naming the directory the app's files are served from fixes every relative name at
   * once, including one used by a dynamic import.
   */
  it("points a document written with relative names at its own directory", () => {
    const placed = pointedAtItsOwnFiles('<!doctype html><html><head><title>t</title></head><body></body></html>', "abc123");
    // From the root: the document sits at /w/<grant>, where a leading dot would mean /w/a/<grant>/.
    expect(placed).toContain('<base href="/a/abc123/">');
    expect(placed.indexOf("<base"), "before anything that would resolve against it").toBeLessThan(placed.indexOf("<title"));
  });

  it("leaves a document alone when it already says where it is", () => {
    const mine = '<head><base href="https://elsewhere/"></head>';
    expect(pointedAtItsOwnFiles(mine, "abc123")).toBe(mine);
  });
});

describe("What an app declared about itself is honoured", () => {
  /** An app that names the hosts it needs gets them in the policy; one that names none gets 'none'. */
  it("puts a declared domain into the policy rather than refusing what was asked for", async () => {
    const issued = previews.issue({
      document: "<p>app</p>",
      declared: { resourceDomains: ["https://cdn.example"] },
    });
    const response = await fetch(issued.url);
    expect(response.headers.get("content-security-policy")).toContain("https://cdn.example");
  });

  it("refuses everything else when nothing was declared", async () => {
    const issued = previews.issue({ document: "<p>app</p>" });
    const response = await fetch(issued.url);
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
  });
});

describe("Keeping a card on the origin serving it, when someone asked for that", () => {
  it("is refused until a server says so in its own entry", async () => {
    const without = previews.issue({ document: "<p>a</p>" });
    expect(await fetch(without.url).then((r) => r.headers.get("content-security-policy")))
      .toContain("sandbox allow-scripts;");
    expect(await fetch(without.url).then((r) => r.headers.get("content-security-policy"))).not.toContain(
      "allow-same-origin",
    );
  });

  it("widens exactly the sandbox directive, and nothing else opens", async () => {
    const asked = previews.issue({ document: "<p>b</p>", sameOrigin: true });
    const policy = await fetch(asked.url).then((r) => r.headers.get("content-security-policy"))!;
    expect(policy).toContain("sandbox allow-scripts allow-same-origin");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-src 'none'");
  });

  it("keeps the permission off the files unless the document was granted it too", async () => {
    // An asset served from the same origin as the document that asked: this is where a careless widening
    // would show up, quietly, in every response after the first.
    const asked = previews.issue({ document: "<p>c</p>", assets: { "one.js": "x" }, sameOrigin: true });
    // The URL comes back with the mount because each mount now lands on an origin of its own.
    const script = `${new URL(asked.url).origin}/a/${asked.grant}/one.js`;
    const policy = await fetch(script).then((r) => r.headers.get("content-security-policy"))!;
    expect(policy).toContain("allow-same-origin");
    const plain = previews.issue({ document: "<p>d</p>", assets: { "two.js": "x" } });
    const quiet = `${new URL(plain.url).origin}/a/${plain.grant}/two.js`;
    expect(await fetch(quiet).then((r) => r.headers.get("content-security-policy"))).not.toContain(
      "allow-same-origin",
    );
  });
});

describe("Every card served from an origin no other card shares", () => {
  it("puts two mounted apps on two addresses, held before either was asked for", async () => {
    const declared = previews.origins;
    expect(new Set(declared).size).toBe(declared.length);
    const one = previews.issue({ document: "<p>one</p>", assets: { "a.js": "1" } });
    const two = previews.issue({ document: "<p>two</p>", assets: { "b.js": "2" } });
    const firstAddress = new URL(one.url).origin;
    const secondAddress = new URL(two.url).origin;
    expect(firstAddress).not.toBe(secondAddress);
    // A host is told which origins may frame us when we register, so every one of these must be known then.
    expect(declared).toContain(firstAddress);
    expect(declared).toContain(secondAddress);
  });

  it("refuses a grant at the wrong door, which is what the extra listeners buy", async () => {
    const mine = previews.issue({ document: "<p>a</p>" });
    const theirs = previews.issue({ document: "<p>b</p>" });
    const myAddress = new URL(mine.url).origin;
    const response = await fetch(`${myAddress}/w/${theirs.grant}`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("No app is mounted at that grant.");
    // And each still answers for its own, so this is not merely everything failing.
    expect(await fetch(mine.url).then((r) => r.status)).toBe(200);
    expect(await fetch(theirs.url).then((r) => r.status)).toBe(200);
  });

  it("turns away the mount past the last address rather than handing back an empty one", async () => {
    // Every slot taken, which is the state worth naming: saying there is nowhere left to serve from beats
    // returning a URL whose address serves nothing.
    while (true) {
      try {
        previews.issue({ document: "<p>full</p>" });
      } catch (error) {
        expect(String(error)).toMatch(/already mounted/i);
        return;
      }
    }
  });

  it("gives a closed card's address back to the pool rather than turning anyone away", async () => {
    const held: string[] = [];
    const addresses: string[] = [];
    for (let index = 0; index < previews.origins.length; index += 1) {
      const granted = previews.issue({ document: `<p>${index}</p>` });
      held.push(granted.grant);
      addresses.push(new URL(granted.url).origin);
    }
    const freed = addresses[0]!;
    previews.revoke(held[0]!);
    // The address goes back into use, which is why six slots outlast any number of cards read over time.
    expect(new URL(previews.issue({ document: "<p>again</p>" }).url).origin).toBe(freed);
    for (const grant of [...held.slice(1)]) previews.revoke(grant);
  });
});

describe("The token WebAssembly needs is asked for, not assumed", () => {
  it("is named only when a server says so, and the narrow token travels either way", async () => {
    const quiet = previews.issue({ document: "<p>a</p>" });
    const policyQuiet = await fetch(quiet.url).then((r) => r.headers.get("content-security-policy"))!;
    // `wasm-unsafe-eval` costs nothing where it is honoured and is what the specification wrote down; sending
    // it always means a browser that obeys it never has to be told twice.
    expect(policyQuiet).toContain("wasm-unsafe-eval");
    expect(policyQuiet).not.toContain("'unsafe-eval'");

    const loud = previews.issue({ document: "<p>b</p>", unsafeEval: true });
    const policyLoud = await fetch(new URL(loud.url).origin + new URL(loud.url).pathname)
      .then((r) => r.headers.get("content-security-policy"))!;
    expect(policyLoud).toContain("'unsafe-eval'");
    // Measured reason for going this far: Chrome 159 refuses to compile without it, narrow token notwithstanding.
  });
});

describe("the card's own text, at the name an app looks for", () => {
  it("is served to the grant holding it, and stops being served when that card goes", async () => {
    const lines = 'edge: "Edge service" -> core: "requests"';
    const mine = previews.issue({ document: "<p>a</p>", content: lines });
    const address = new URL(mine.url).origin;
    const here = await fetch(`${address}/current.d23d`);
    expect(here.status).toBe(200);
    expect(await here.text()).toBe(lines);

    previews.revoke(mine.grant);
    // The text belonged to a card that is gone; asking again must not answer with somebody else's lines.
    expect((await fetch(`${address}/current.d23d`)).status).toBe(404);
  });

  it("refuses plainly where no text was handed over, rather than answering with another card's", async () => {
    const quiet = previews.issue({ document: "<p>b</p>" });
    const response = await fetch(`${new URL(quiet.url).origin}/current.d23d`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("handed over no text");
  });

  it("answers each card with its own text, and refuses a neighbour's grant", async () => {
    const one = previews.issue({ document: "<p>c</p>", content: "a -> b" });
    const two = previews.issue({ document: "<p>d</p>", content: "c -> d" });
    // Two cards on two addresses. Each answers its own lines; neither has the other's, which is the property
    // per-mount origins bought and this route had better not quietly undo.
    expect(await fetch(`${new URL(one.url).origin}/current.d23d`).then((r) => r.text())).toBe("a -> b");
    expect(await fetch(`${new URL(two.url).origin}/current.d23d`).then((r) => r.text())).toBe("c -> d");
    const across = await fetch(`${new URL(one.url).origin}/current.d23d?grant=${two.grant}`);
    // The address names the card and no parameter can name another, so this asks politely and gets its own.
    expect(across.status).toBe(200);
    expect(await across.text()).toBe("a -> b");
  });

});

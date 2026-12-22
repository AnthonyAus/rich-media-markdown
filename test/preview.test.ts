import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { APP_MAX_BYTES, PreviewsOrigin, TooLarge } from "../src/preview/server.js";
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
    expect(policy).toContain("base-uri 'none'");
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

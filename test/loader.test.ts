import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AppLoader } from "../src/mount/loader.js";
import { ServerPool } from "../src/client/pool.js";
import { PreviewsOrigin } from "../src/preview/server.js";
import type { Configuration } from "../src/config/config.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "fake-app-server.mjs");

const CONFIGURATION: Configuration = {
  servers: {
    "fake-app": { kind: "command", command: process.execPath, args: [FIXTURE], env: {}, cwd: undefined, allowSameOrigin: false, allowUnsafeEval: false },
  },
  mappings: { d2: [{ uri: "ui://fake/viewer.html", server: "fake-app" }] },
};

let previews: PreviewsOrigin;
let pool: ServerPool;

afterEach(async () => {
  await pool?.close();
  await previews?.close();
});

describe("an app from another server, onto our origin", () => {
  it("fetches it there and serves it from here", async () => {
    previews = new PreviewsOrigin();
    await previews.start();
    pool = new ServerPool({ configuration: () => CONFIGURATION });

    const loaded = await new AppLoader({ pool, previews }).load({
      uri: "ui://fake/viewer.html",
      server: "fake-app",
    });

    // Served from our origin, not theirs.
    expect(new URL(loaded.url).origin).toBe(previews.origin);
    expect(loaded.url).not.toContain("ui://");
    expect(loaded.bytes).toBeGreaterThan(0);

    const response = await fetch(loaded.url);
    expect(await response.text()).toContain("an app, served by another server");
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
  }, 20000);

  it("gives the app the floor when it declared nothing", async () => {
    previews = new PreviewsOrigin();
    await previews.start();
    pool = new ServerPool({ configuration: () => CONFIGURATION });
    const loaded = await new AppLoader({ pool, previews }).load({
      uri: "ui://fake/viewer.html",
      server: "fake-app",
    });
    const policy = loaded.policy;
    expect(policy).toContain("frame-src 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).not.toContain("*");
  }, 20000);

  it("widens the policy only as far as the app declared", async () => {
    previews = new PreviewsOrigin();
    await previews.start();
    pool = new ServerPool({ configuration: () => CONFIGURATION });
    const loaded = await new AppLoader({
      pool,
      previews,
      declared: async () => ({ connectDomains: ["https://api.example"] }),
    }).load({ uri: "ui://fake/viewer.html", server: "fake-app" });

    expect(loaded.policy).toContain("connect-src https://api.example");
    // Everything else is still closed.
    expect(loaded.policy).toContain("object-src 'none'");
    expect(loaded.policy).not.toContain("api.example'; ");
  }, 20000);

  it("issues a different grant to each card, from the same server", async () => {
    previews = new PreviewsOrigin();
    await previews.start();
    pool = new ServerPool({ configuration: () => CONFIGURATION });
    const loader = new AppLoader({ pool, previews });
    const candidate = { uri: "ui://fake/viewer.html", server: "fake-app" };
    const first = await loader.load(candidate);
    const second = await loader.load(candidate);
    expect(first.url).not.toBe(second.url);
    // One server, one process.
    expect(pool.connectedServers).toEqual(["fake-app"]);
  }, 30000);
});

describe("A permission a server was given in its own entry reaches the frame it serves", () => {
  const candidate = { uri: "ui://fake/viewer.html", server: "fake-app" };

  it("is asked for, arrives on the document, and is absent when nobody asked", async () => {
    previews = new PreviewsOrigin();
    await previews.start();
    pool = new ServerPool({ configuration: () => CONFIGURATION });

    const quiet = await new AppLoader({ pool, previews }).load(candidate);
    const policyWithout = await fetch(quiet.url).then((r) => r.headers.get("content-security-policy"))!;
    expect(policyWithout).not.toContain("allow-same-origin");

    const asked = await new AppLoader({ pool, previews, sameOrigin: () => true }).load(candidate);
    const policyWith = await fetch(new URL(asked.url).origin + new URL(asked.url).pathname)
      .then((r) => r.headers.get("content-security-policy"))!;
    // The setting says the frame keeps its own origin, which is only worth doing if it does — measured here
    // rather than assumed from the code that passes it along.
    expect(policyWith).toContain("sandbox allow-scripts allow-same-origin");
  });
});

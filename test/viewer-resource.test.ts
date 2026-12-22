import path from "node:path";
import { describe, expect, it } from "vitest";
import { readViewer, VIEWER_MIME_TYPE, VIEWER_URI, viewerPath } from "../src/server/resource.js";

describe("the View as a resource", () => {
  it("is declared under the ui:// scheme the specification requires", () => {
    expect(VIEWER_URI).toMatch(/^ui:\/\//);
  });

  it("is served with the profile mime type, which is not optional", () => {
    expect(VIEWER_MIME_TYPE).toBe("text/html;profile=mcp-app");
  });

  it("is a built document, with its script inside it", async () => {
    const text = await readViewer();
    expect(text).toContain('<div id="app">');
    expect(text).toContain("<script>");
    // A placeholder left in place would mean the build never ran.
    expect(text.includes("<!--BUNDLE-->")).toBe(false);
  });

  it("says what to do when it has not been built", async () => {
    // A path with no package above it cannot find the root, and says so rather than
    // quietly serving nothing.
    expect(() => viewerPath("file:///nowhere/tools.js")).toThrow(/package root/);
  });

  it("is found from the package root, so it is the same file in test and in production", () => {
    expect(viewerPath()).toBe(path.join(packageRoot(), "dist", "ui", "viewer.html"));
  });

  it("refuses a template that was never bundled", async () => {
    const { viewerPath: vp } = await import("../src/server/resource.js");
    const { readFile } = await import("node:fs/promises");
    const template = await readFile(path.join(packageRoot(), "src/ui/viewer.html"), "utf8");
    expect(template.includes("<!--BUNDLE-->")).toBe(true);
    expect(vp()).not.toBe(path.join(packageRoot(), "src/ui/viewer.html"));
  });
});

function packageRoot(): string {
  return path.resolve(import.meta.dirname, "..");
}

describe("the inlined bundle", () => {
  it("arrives as itself, not as a string replacement's vocabulary", async () => {
    // `String.replace` reads `$&`, `$'` and `$\`` out of a string replacement and puts the
    // matched text in. Minified JavaScript is full of those sequences: milkdown's bundle
    // carried four, and each became the marker itself, spliced into the middle of an
    // expression the browser then refused to parse. So the document is checked for the
    // marker anywhere in it, and for the script parsing at all.
    const text = await readViewer();
    expect(text.includes("<!--BUNDLE-->")).toBe(false);

    const script = /<script[^>]*>([\s\S]*?)<\/script>/.exec(text)?.[1] ?? "";
    expect(script.length).toBeGreaterThan(0);
    expect(() => new Function(script)).not.toThrow();
  });
});

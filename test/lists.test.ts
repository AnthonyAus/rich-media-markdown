import { describe, expect, it } from "vitest";
import { simpleRenderer } from "../src/shell/renderer.js";

describe("lists", () => {
  it("renders a bulleted list as a list", () => {
    const r = simpleRenderer("- one\n- two\n");
    expect(r.html).toBe("<ul><li>one</li><li>two</li></ul>");
  });
  it("renders an ordered list", () => {
    expect(simpleRenderer("1. one\n2. two\n").html).toBe("<ol><li>one</li><li>two</li></ol>");
  });
  it("keeps a list out of the paragraph it follows", () => {
    const r = simpleRenderer("A line.\n\n- item\n");
    expect(r.html).toBe("<p>A line.</p>\n<ul><li>item</li></ul>");
  });
  it("nests by indentation, not by a marker changing", () => {
    const r = simpleRenderer("- one\n  - nested\n- two\n");
    expect(r.html).toContain("<ul>");
    expect(r.html).toContain("nested");
    expect(r.html).toBe("<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul>");
  });
  it("leaves a line that is only a marker alone", () => {
    expect(simpleRenderer("-\n").html).toBe("<p>-</p>");
  });
});

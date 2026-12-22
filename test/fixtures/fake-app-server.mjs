/**
 * A server that serves one app, for testing the client against the real protocol rather
 * than a stand-in. Started as a child process over stdio, exactly as a mapped server is.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

export const APP_HTML =
  "<!doctype html><html><body><p>an app, served by another server</p>" +
  "<script>document.body.dataset.mounted = \"1\";</script></body></html>";

const server = new McpServer({ name: "fake-app", version: "0.0.0" });

server.registerResource(
  "viewer",
  "ui://fake/viewer.html",
  { title: "A fake app", mimeType: "text/html;profile=mcp-app" },
  async () => ({ contents: [{ uri: "ui://fake/viewer.html", mimeType: "text/html;profile=mcp-app", text: APP_HTML }] }),
);

// An app that can be told something. A server that registers no tools has no tools
// capability, and asking it for tools is answered — honestly — with "method not found".
server.registerTool(
  "on_event",
  {
    title: "Receive an event",
    description: "Called when a codeblock publishes an event.",
    inputSchema: { subject: z.string(), action: z.string() },
  },
  async ({ subject, action }) => ({
    content: [{ type: "text", text: `received ${action} on ${subject}` }],
  }),
);

await server.connect(new StdioServerTransport());

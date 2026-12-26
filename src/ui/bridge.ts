/**
 * The View's side of the host bridge: JSON-RPC over `postMessage`.
 *
 * A View is an MCP client talking to a host that acts as a server, and the specification is
 * explicit that no SDK is required for it — the transport is this file's shape and nothing
 * more. Hand-rolled here so the whole bridge can be driven from a test: a fake parent frame
 * is an object with a `postMessage` method, which is all this depends on.
 *
 * The handshake is the specification's: `initialize`, then
 * `ui/notifications/initialized`. A host MUST NOT send us anything before the second, so
 * nothing is listened for until it has been sent.
 */

export interface JsonRpcMessage {
  readonly jsonrpc: "2.0";
  readonly id?: number;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: { code: number; message: string };
}

/**
 * A `Postable` that sends through one window and listens through another.
 *
 * A View lives between two of them and conflating them is a bug that shows as a blank page. It
 * sends to the frame that raised it, and a host answers by posting *into* that frame — so what the
 * View must listen for lands on its own window, not on the parent's. Listening on the parent hears
 * nothing at all: no answer, no refusal, and no error to read. The handshake simply never
 * completes, the document stays empty, and the only symptom is a page that drew nothing.
 *
 * Two windows are given rather than looked up so that a test can hold them apart, which is the one
 * thing a single fake cannot do — one object playing both roles cannot lose a message.
 */
export function splitSides(sender: Postable, listener: Postable): Postable {
  return {
    postMessage: (message, targetOrigin) => sender.postMessage(message, targetOrigin),
    addEventListener: (type, handleMessage) => listener.addEventListener(type, handleMessage),
  };
}

/** The only thing this needs from the outside world. */
export interface Postable {
  postMessage(message: unknown, targetOrigin: string): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
}

/** How long a request waits for an answer before it is refused rather than waited on. */
const REQUEST_TIMEOUT_MS = 15_000;

export class Bridge {
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve(value: unknown): void; reject(error: Error): void }
  >();
  private readonly listeners = new Set<(method: string, params: unknown) => void>();
  private initialised = false;

  constructor(private readonly target: Postable) {
    target.addEventListener("message", (event) => this.receive(event.data));
  }

  /** Whether the initialized notification has gone out. */
  get isInitialised(): boolean {
    return this.initialised;
  }

  async request(method: string, params: unknown = {}): Promise<unknown> {
    const id = this.nextId++;
    const message: JsonRpcMessage = { jsonrpc: "2.0", id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.target.postMessage(message, "*");
      // A request nobody answers must fail rather than wait. Ignoring our own echo stopped the
      // nonsense answer, but it also meant a View whose host never replied would sit there blank,
      // which is a worse thing to show than the reason.
      setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error(`${method} was never answered`));
      }, REQUEST_TIMEOUT_MS);
    });
  }

  notify(method: string, params: unknown = {}): void {
    this.target.postMessage({ jsonrpc: "2.0", method, params } satisfies JsonRpcMessage, "*");
  }

  /**
   * The call's own arguments, the moment the host says them. A host answers `initialized` with
   * `ui/notifications/tool-input`, and a View that only starts listening later can miss it whole:
   * the notification is sent once, whether or not anyone is ready. So the bridge keeps what it
   * hears from the second the page loads, whoever asks after.
   */
  private toolInput: { path?: unknown; [key: string]: unknown } | undefined = undefined;

  /** The mounting call's arguments, once spoken, whatever happened before anyone was listening. */
  mountArguments(): Readonly<Record<string, unknown>> | undefined {
    return this.toolInput;
  }

  private settled: (() => void) | undefined = undefined;

  /**
   * Wait, bounded, for the host to say what the mounting call asked. Usually it has already:
   * the notification lands while the View is still building. But "usually" is a race, and a
   * View that opens wherever it happens to be by the time it asks opens somewhere else on the
   * unlucky day. This ends the gambling: the answer or a short patience, whichever finishes first.
   */
  async settleMount(timeoutMs: number): Promise<Readonly<Record<string, unknown>> | undefined> {
    if (this.toolInput !== undefined) return this.toolInput;
    return await new Promise((resolve) => {
      const timer = setTimeout(() => { this.settled = undefined; resolve(undefined); }, timeoutMs);
      this.settled = () => { clearTimeout(timer); resolve(this.toolInput); };
    });
  }

  onMessage(listener: (method: string, params: unknown) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * The handshake the specification writes: an **`ui/initialize`** request, then the
   * `ui/notifications/initialized` notification a host waits for before sending us anything.
   *
   * The first half is a View-to-Host message, not an MCP `initialize` — a host answers it with what
   * *it* can do (`hostCapabilities`, `hostContext`), which is a different question from the one MCP
   * `initialize` asks. Sending `initialize` here gets answered `-32601` by any host following the
   * specification, which is how the View came up empty in FreeHand.
   *
   * A failure to answer is not fatal: the notification still goes out, because a host that never
   * replies has not stopped us from asking it for anything else, and refusing to start over a
   * greeting would be worse than starting without one.
   */
  async handshake(clientInfo: { name: string; version: string }): Promise<unknown> {
    let result: unknown = null;
    try {
      result = await this.request("ui/initialize", {
        appCapabilities: {},                 // we expose no tools of our own for a host to call
        clientInfo,
        protocolVersion: "2025-06-18",
      });
    } catch {
      // A host that declines the greeting still carries the bridge.
    }
    this.notify("ui/notifications/initialized");
    this.initialised = true;
    return result;
  }

  private receive(data: unknown): void {
    const message = data as JsonRpcMessage | null;
    if (message === null || typeof message !== "object" || message.jsonrpc !== "2.0") return;

    // A reply carries an id and **no method**. A message that carries both is a request — and if it
    // is one we sent, our own posting has come back to us, which happens when `window.parent` is
    // this window. Answering our own request with it resolved it with `undefined`, and the failure
    // surfaced far away as "Cannot read properties of undefined (reading 'content')".
    if (message.id !== undefined && message.method === undefined && this.pending.has(message.id)) {
      const waiting = this.pending.get(message.id)!;
      this.pending.delete(message.id);
      if (message.error) waiting.reject(new Error(message.error.message));
      else waiting.resolve(message.result);
      return;
    }
    if (message.method !== undefined) {
      if (message.method === "ui/notifications/tool-input") {
        const said = message.params as { arguments?: unknown } | undefined;
        const asked = said?.arguments;
        if (asked !== null && typeof asked === "object") {
          this.toolInput = asked as { path?: unknown; [key: string]: unknown };
          this.settled?.();
        }
      }
      for (const listener of this.listeners) listener(message.method, message.params);
    }
  }
}

/**
 * What a card says when it cannot do its job, and how tall it is allowed to get.
 *
 * Every failure names its cause and what to do about it, because "something went wrong" on a
 * codeblock teaches a person nothing and sends them back to the source they would have read
 * anyway. And every failure leaves the source on screen: a card that cannot render is still
 * telling you what the block said.
 *
 * One of these is not a failure at all. A harness may be stricter than we are — no nested
 * frames, no scripts, a CSP we cannot satisfy — and in that case the codeblock **degrades to
 * its source** rather than failing. That is the specification's own permission and it is why
 * this application is usable in a host that allows us nothing.
 */

export interface Fault {
  /** Short, stable code. */
  readonly code: string;
  /** What is wrong, in words a person can act on. */
  readonly message: string;
  /** What to do about it. */
  readonly fix: string;
  /** Whether the source is still the answer. */
  readonly fallsBackToSource: boolean;
}

export const FAULTS = {
  unreachable: {
    code: "server-unreachable",
    message: "That app's server could not be reached.",
    fix: "Check it is configured and starts. The source below is the block as written.",
    fallsBackToSource: true,
  },
  noResource: {
    code: "resource-missing",
    message: "That server served nothing at the resource named.",
    fix: "The mapping may name a resource that no longer exists. The source below still says what the block was.",
    fallsBackToSource: true,
  },
  tooLarge: {
    code: "resource-too-large",
    message: "That app is too large for a card to mount.",
    fix: "Raise the cap, or read the source below.",
    fallsBackToSource: true,
  },
  noConsent: {
    code: "consent-refused",
    message: "Nothing was mounted: that server was not permitted to run.",
    fix: "Allow it, or read the source below.",
    fallsBackToSource: true,
  },
  unknownApp: {
    code: "app-not-mapped",
    message: "No app is mapped to that.",
    fix: "Add a mapping in markdown-mcp.json at the Space root. The source below is untouched.",
    fallsBackToSource: true,
  },
  vanishedApp: {
    code: "app-vanished",
    message: "That block names an app that is no longer mapped.",
    fix: "It is left as written rather than quietly remapped to a different app. Choose one from the list, or fix the mapping.",
    fallsBackToSource: true,
  },
  harnessStricter: {
    code: "harness-stricter",
    message: "This host will not frame an app here.",
    fix: "Nothing is wrong with the document. The source below is what the block said, and it will render wherever apps are allowed.",
    fallsBackToSource: true,
  },
} as const satisfies Record<string, Fault>;

export type FaultCode = (typeof FAULTS)[keyof typeof FAULTS]["code"];

/** Name the fault an error describes, when the error names one. */
export function faultFor(error: unknown): Fault {
  const message = error instanceof Error ? error.message : String(error);
  if (/MiB/.test(message)) return FAULTS.tooLarge;
  if (/could not be reached|ENOENT|spawn|ECONNREFUSED/i.test(message)) return FAULTS.unreachable;
  if (/served nothing|not found|no such resource/i.test(message)) return FAULTS.noResource;
  if (/not permitted to run/.test(message)) return FAULTS.noConsent;
  // A harness being stricter than we are is a fact about the harness, not a fault of the
  // document — and it must not read like one.
  if (/will not frame|refused to frame|frame-src/.test(message)) return FAULTS.harnessStricter;
  if (/no app is mapped|No app named/.test(message)) return FAULTS.unknownApp;
  return {
    code: "mount-failed",
    message,
    fix: "The source below is the block as written.",
    fallsBackToSource: true,
  };
}

/**
 * How tall a card may be.
 *
 * An app reports the height it wants and we take it **up to a cap**: past that the card scrolls
 * inside itself rather than growing, because a document of ten full-height diagrams is a
 * document nobody can navigate, however well each diagram renders.
 */
export const HEIGHT_CAP_PX = 800;

export class HeightBudget {
  constructor(readonly cap: number = HEIGHT_CAP_PX) {}

  /** The height to give a card asking for `wanted`. */
  take(wanted: number): number {
    if (!Number.isFinite(wanted) || wanted <= 0) return 0;
    return Math.min(Math.ceil(wanted), this.cap);
  }

  /** Whether a card asking for this must scroll inside itself. */
  scrollsInside(wanted: number): boolean {
    return this.take(wanted) < wanted;
  }
}

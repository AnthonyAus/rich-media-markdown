/**
 * The policy a mounted app's document is served under.
 *
 * Ported from Microsoft FreeHand's `html_preview.py` (`widget_csp`), MIT licensed — see
 * `NOTICE.md`. The structure is FreeHand's because it answers the question correctly: a
 * server that declared domains gets them, and a server that declared nothing gets the
 * floor rather than an open door.
 *
 * One rule here is FreeHand's and is load-bearing: a declared domain becomes a CSP source,
 * so it must not be able to end the directive. Quotes, spaces, semicolons and wildcards do
 * not survive the check, and a domain that fails it is dropped rather than escaped.
 */

/** What a server may declare about itself. */
export interface DeclaredDomains {
  readonly connectDomains?: readonly string[];
  readonly resourceDomains?: readonly string[];
  readonly frameDomains?: readonly string[];
  readonly baseUriDomains?: readonly string[];
}

/**
 * A domain that cannot end the directive it lands in.
 * FreeHand's own pattern, ported as it stands.
 */
const DECLARED = /^https?:\/\/[^/\s'"`;*]+$/;

function listed(domains: DeclaredDomains, key: keyof DeclaredDomains): string[] {
  const found = domains[key];
  if (!Array.isArray(found)) return [];
  return found
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => DECLARED.test(entry));
}

/** Domains that may load things, plus our own origin, which always may. */
function sources(domains: DeclaredDomains, key: keyof DeclaredDomains, origin: string): string {
  return [...listed(domains, key), origin].join(" ");
}

/** Domains that are *only* allowed if declared: these have no floor, because widening them is a grant. */
function only(domains: DeclaredDomains, key: keyof DeclaredDomains): string {
  return listed(domains, key).join(" ") || "'none'";
}

export interface PolicyOptions {
  /**
   * Whether scripts may be evaluated the way WebAssembly compilers require.
   *
   * The specification added `wasm-unsafe-eval` so that running compiled code need not mean opening every
   * interpreter to injection — we send it. Measured on Chrome 159 it is ignored outright: a five-line
   * instantiate test answers "refused" with the narrow token and "compiled" with `'unsafe-eval'`, so an app
   * built for wasm either gets this or does not run at all. That makes it someone's decision rather than ours,
   * and the same shape as `sameOrigin`: asked for in a configuration file, absent means no.
   */
  readonly unsafeEval?: boolean;
  /** Whether the app keeps its own origin. FreeHand's `same_origin`; it widens the sandbox directive only. */
  readonly sameOrigin?: boolean;
}

export function composePolicy(
  declared: DeclaredDomains,
  origin: string,
  options: PolicyOptions = {},
): string {
  const sandbox = options.sameOrigin
    ? "sandbox allow-scripts allow-same-origin"
    : "sandbox allow-scripts";
  return (
    `${sandbox}; default-src 'none'; object-src 'none'; ` +
    // Two tokens an app cannot do without, and both narrower than they first look. `blob:` is where a worker
    // built from code the page already holds comes from — refusing it fails a mount with nothing to read but
    // "worker encountered an error". `wasm-unsafe-eval` permits compiling WebAssembly and nothing else: it is
    // what the specification added so that running wasm need not mean `unsafe-eval`, which would open every
    // interpreter to injection. Measured, not assumed: with either missing the diagram's renderer refuses to
    // start, and with both present it reports its version normally.
    `script-src 'unsafe-inline' blob: wasm-unsafe-eval${options.unsafeEval === true ? " 'unsafe-eval'" : ""} ` +
      `${sources(declared, "resourceDomains", origin)}; ` +
    `style-src 'unsafe-inline' ${sources(declared, "resourceDomains", origin)}; ` +
    `img-src data: blob: ${sources(declared, "resourceDomains", origin)}; ` +
    `font-src data: ${sources(declared, "resourceDomains", origin)}; ` +
    `media-src ${sources(declared, "resourceDomains", origin)}; ` +
    `connect-src ${sources(declared, "connectDomains", origin)}; ` +
    `frame-src ${only(declared, "frameDomains")}; ` +
    `base-uri ${only(declared, "baseUriDomains")}`
  );
}

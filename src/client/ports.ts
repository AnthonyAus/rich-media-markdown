/**
 * Ports an app is told to bind, chosen rather than inherited.
 *
 * A configuration names a port because one person running one app wants a predictable address. But several
 * host sessions each start their own copy of that app, and a fixed number guarantees the second and every
 * later one is refused by the operating system — which surfaces as a pipe that closed and nothing else. So a
 * configured port is kept whenever nothing holds it, and when something does, a free one is found and named
 * in place of it. Which variable was changed is reported, because an app answering somewhere nobody wrote down
 * would be its own kind of confusion.
 *
 * Racing between two launches is not prevented and cannot be from here: we ask whether a port is free and the
 * answer expires the moment it is given. What is avoided is the certain collision — everyone told the same
 * busy number — in favour of the improbable one.
 */

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** An environment value that looks like a port, which is how we know it names one. */
const LOOKS_LIKE_A_PORT = /^\d{2,5}$/;

/** One variable we changed, and what it was going to be instead. */
export interface Substituted {
  readonly variable: string;
  readonly wanted: string;
  readonly given: string;
}

/** Ports this process has already promised somebody, so two apps are not sent to the same free number. */
const promised = new Set<number>();

async function free(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

/** Whether something already answers on this port. Asked by trying to bind it, which is the only honest way. */
async function taken(port: number): Promise<boolean> {
  if (promised.has(port)) return true;
  const probe = createServer();
  const bound = await new Promise<boolean>((resolve, reject) => {
    // EADDRINUSE arrives as an error rather than a refusal we can read, so both endings are listened for.
    probe.once("error", (error: NodeJS.ErrnoException) =>
      error.code === "EADDRINUSE" ? resolve(true) : reject(error),
    );
    probe.listen(port, "127.0.0.1", () => resolve(false));
  });
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return bound;
}

/**
 * The environment to launch an app with, and what had to be said about it.
 *
 * A number that is not held is left exactly as written — the point of writing it down at all is that someone
 * can go and look at that port and find the app there.
 */
/** Whether every number-named variable is to be moved off whatever it names, taken or not. */
export interface ChooseOptions {
  readonly force?: boolean;
}

export async function choosePorts(
  env: Readonly<Record<string, string>>,
  options: ChooseOptions = {},
): Promise<{
  readonly env: Record<string, string>;
  readonly substituted: readonly Substituted[];
}> {
  const chosen: Record<string, string> = { ...env };
  const substituted: Substituted[] = [];
  for (const [variable, value] of Object.entries(env)) {
    if (!LOOKS_LIKE_A_PORT.test(value)) continue;
    const wanted = Number(value);
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > 65535) continue;
    // A launch that has already failed once gets no more chance with the same numbers: two hosts asking at
    // the same moment both find the port free, both are told to take it, and one of them is wrong.
    if (!options.force && !(await taken(wanted))) continue;
    const given = await free();
    promised.add(given);
    chosen[variable] = String(given);
    substituted.push({ variable, wanted: value, given: String(given) });
  }
  return { env: chosen, substituted };
}

/** Whether a port has been promised in this process, which is enough to stop offering it twice. */
export function forgetPromised(): void {
  promised.clear();
}

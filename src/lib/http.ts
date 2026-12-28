// Requests to public databases. Every one is something the user asked for.

import { LookupError } from "./errors.ts";
import type { Reader } from "./shape.ts";
import type { LookupOptions } from "./types.ts";

// Crossref answers 429 when several requests arrive together, so each host gets one at a time.
const queues = new Map<string, Promise<unknown>>();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ask for JSON. An answer that `read` does not recognise counts as a failure of the database. */
export function getJson<T>(
  url: string,
  read: Reader<T>,
  { fetch = globalThis.fetch, retryDelay = 1000, timeout = 15000 }: LookupOptions = {},
): Promise<T> {
  const host = new URL(url).host;
  const run = async (): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetch(url, {
          headers: { Accept: "application/json" },
          credentials: "omit",
          signal: AbortSignal.timeout(timeout),
        });
      } catch (error) {
        // Waiting the same time again would keep people waiting for the same answer.
        if (error instanceof Error && error.name === "TimeoutError")
          throw new LookupError("busy", `${host} is taking too long to answer. Try again in a minute.`);
        if (attempt < 1) {
          await sleep(retryDelay);
          continue;
        }
        throw new LookupError("offline", `Could not reach ${host}. Check your connection and try again.`);
      }
      if (response.ok) {
        const answer = read(await response.json().catch(() => undefined));
        if (answer === undefined)
          throw new LookupError("busy", `${host} sent an answer we could not read. Try again in a minute.`);
        return answer;
      }
      if (response.status === 404 || response.status === 400)
        throw new LookupError("not-found", `${host} has no record of this work.`);
      if (attempt >= 2) throw new LookupError("busy", `${host} is busy. Try again in a minute.`);
      const wait = Number(response.headers.get("retry-after")) * 1000;
      await sleep(Math.min(wait || retryDelay * 2 ** attempt, 5000));
    }
  };
  const result = (queues.get(host) ?? Promise.resolve()).then(run, run);
  queues.set(
    host,
    result.catch(() => {}),
  );
  return result;
}

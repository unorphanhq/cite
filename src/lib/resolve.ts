// From a page to one trustworthy reference: identify it, look it up, check that it matches.

import { idsFromUrl } from "./ids.ts";
import { clean, fillFrom, sameKey } from "./reference.ts";
import { interpretPage } from "./page.ts";
import { lookup } from "./databases/lookup.ts";
import { today } from "./dates.ts";
import { codeOf, messageOf } from "./errors.ts";
import { similarity, stripTags } from "./text.ts";
import type { Identifier, IdKind, Ids, LookupOptions, Notice, PageData, Reference } from "./types.ts";

/** An identifier to try. A guess counts only when the titles agree. */
type Step = Identifier & { guess?: boolean };

/** `raw` is what readPage() returned, or null when the page cannot be read (a PDF). */
export async function resolvePage(
  raw: PageData | null,
  tab: { url?: string; status?: string },
  options: LookupOptions = {},
): Promise<{ item: Reference | null; notices: Notice[] }> {
  const page: { ids: Ids; item: Reference | null; scholarly?: boolean } = raw
    ? interpretPage(raw)
    : { ids: idsFromUrl(tab.url), item: null };
  const { ids, item: found } = page;
  const notices: Notice[] = [];
  const steps = candidates(ids, tab.url);
  // The browser shares the address only when it lets us read the page. It does not while a page is
  // still arriving, even though the user clicked our button, nor for its own pages.
  if (!raw && !tab.url) {
    const text =
      tab.status === "loading"
        ? "This page was still loading, so the browser did not let us read it. When it has finished, open Copy Citation again."
        : "The browser did not let us read this page. If it is an ordinary web page, open Copy Citation again.";
    return { item: null, notices: [{ level: "warn", text }] };
  }
  let item: Reference | null = null;
  let failure: unknown = null;

  for (const step of steps) {
    try {
      const record = await lookup(step, options);
      // A page called "Diabetes" may link to one paper on diabetes without being that paper.
      if (step.guess && similarity(record.title, found?.title, { whole: true }) < 0.7) continue;
      if (found?.title && step.kind !== "arxiv" && !matches(record, found, raw)) {
        notices.push({
          level: "warn",
          text: `Check the title: this page is called “${stripTags(found.title)}”, but its ${step.kind.toUpperCase()} belongs to the work below.`,
        });
        item = record;
      } else {
        item = found ? fillFrom(record, found) : record;
      }
      break;
    } catch (error) {
      failure = error;
      if (codeOf(error) !== "not-found") break;
    }
  }

  if (!item && found?.title) {
    item = { ...found, _: { source: "this page" } };
    if (failure && codeOf(failure) !== "not-found")
      notices.push({ level: "warn", text: `${messageOf(failure)} Showing what the page says instead.` });
    else if (page.scholarly)
      notices.push({
        level: "info",
        text: `${steps.length ? "Not found in a public database" : "This page gives no DOI or other identifier"}, so this comes from the page itself. Check it before you use it.`,
      });
    else if (item["container-title"] === "YouTube" && !item.issued)
      notices.push({
        level: "info",
        text: "YouTube gives the date only for the first video in a tab. Reload the page to get it.",
      });
  } else if (!item && failure) {
    notices.push({ level: "warn", text: messageOf(failure) });
  }
  if (item) {
    if (item.URL && !item.DOI) item.accessed = today();
    notices.push(...noticesFor(item));
  }
  return { item: item && clean(item), notices };
}

/** Warnings that hold for a work wherever we found it. */
export function noticesFor(item: Reference): Notice[] {
  const notes: Notice[] = [];
  if (item._?.retracted)
    notes.push({
      level: "danger",
      text: "This work has been retracted. Cite it only if you are discussing the retraction.",
    });
  if (item._?.concern)
    notes.push({ level: "warn", text: "The publisher has issued an expression of concern about this work." });
  if (item._?.corrected && !item._.retracted)
    notes.push({ level: "info", text: "A correction to this work has been published." });
  if (item._?.source === "Open Library")
    notes.push({
      level: "info",
      text: "Open Library is edited by volunteers. Check the authors and year against the book.",
    });
  if (item._?.published)
    notes.push({ level: "info", text: "This preprint has since been published.", doi: item._.published });
  return notes;
}

function candidates(ids: Ids, url: string | undefined): Step[] {
  const onArxiv = /^https?:\/\/(?:[^/]+\.)?arxiv\.org\//.test(url ?? "");
  const order: IdKind[] = onArxiv ? ["arxiv", "doi"] : ["doi", "arxiv", "pmid", "pmcid", "pii", "isbn"];
  const steps: Step[] = order.flatMap((kind) => (ids[kind] ? { kind, value: ids[kind] } : []));
  if (ids.doiGuess) steps.push({ kind: "doi", value: ids.doiGuess, guess: true });
  return steps;
}

const matches = (record: Reference, found: Reference, raw: PageData | null) =>
  [found.title, raw?.heading, raw?.title].some((title) => similarity(record.title, title) >= 0.6) ||
  // Nothing to compare with, for example a title in another script.
  similarity(record.title, record.title) === 0;

/** Look up pasted identifiers one after another. Failures are reported, not thrown. */
export async function resolveMany(
  identifiers: Identifier[],
  options: LookupOptions = {},
  { onProgress, onItem }: { onProgress?: (n: number, all: number) => void; onItem?: (item: Reference) => unknown } = {},
) {
  const items: Reference[] = [];
  const failed: (Identifier & { message: string })[] = [];
  for (const [i, identifier] of identifiers.entries()) {
    onProgress?.(i + 1, identifiers.length);
    try {
      const item = await lookup(identifier, options);
      if (items.some((x) => sameKey(x) === sameKey(item))) continue;
      items.push(item);
      await onItem?.(item);
    } catch (error) {
      failed.push({ ...identifier, message: messageOf(error) });
    }
  }
  return { items, failed };
}

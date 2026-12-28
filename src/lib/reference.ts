// Tidy, complete and compare references.

import type { Reference } from "./types.ts";

/** Remove empty values so "is it there?" checks stay simple. */
export function clean<T extends object>(object: T): T {
  const fields = object as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    const v = fields[key];
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) delete fields[key];
  }
  return object;
}

const FILLABLE = [
  "abstract",
  "page",
  "number",
  "volume",
  "issue",
  "container-title",
  "container-title-short",
  "ISSN",
  "ISBN",
  "publisher",
  "language",
  "keyword",
  "PMID",
  "PMCID",
  "issued",
  "author",
  "title",
  "URL",
] as const;

/** Keep the database record and use the page only for what the database left out. */
export function fillFrom(item: Reference, page: Reference): Reference {
  const out = { ...item };
  for (const key of FILLABLE) {
    // A shop or library page is not where a book was published.
    if (key === "URL" && item.type === "book") continue;
    // Pages often list the editors of a work as its authors.
    if (key === "author" && item.editor?.length) continue;
    // Many journals number articles instead of pages, and their pages then hold an internal number.
    if (key === "page" && (item.number || !hasPages(item))) continue;
    if (out[key] === undefined && page[key] !== undefined) Object.assign(out, { [key]: page[key] });
  }
  return out;
}

/** The same work saved twice should be recognised. */
export function sameKey(item: Reference): string {
  if (item.DOI) return "doi:" + item.DOI.toLowerCase();
  if (item.ISBN && item.type === "book") return "isbn:" + item.ISBN;
  return "url:" + (item.URL ?? "") + "|" + (item.title ?? "").toLowerCase();
}

/** Whether a kind of work appears on certain pages of something larger. */
export const hasPages = (item: Pick<Reference, "type">) =>
  isPeriodical(item) || ["chapter", "paper-conference", "entry-encyclopedia"].includes(item.type);
export const isPeriodical = (item: Pick<Reference, "type">) =>
  /^article-(?:journal|magazine|newspaper)$/.test(item.type);
export const firstPage = (page: string | undefined) =>
  String(page ?? "").split(/\s*[-\u2010-\u2015]+\s*/)[0] || undefined;
export function lastPage(page: string | undefined) {
  const parts = String(page ?? "").split(/\s*[-\u2010-\u2015]+\s*/);
  return parts.length === 2 ? parts[1] : undefined;
}

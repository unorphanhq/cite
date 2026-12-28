// Open Library: books.

import { parseDate } from "../dates.ts";
import { LookupError } from "../errors.ts";
import { getJson } from "../http.ts";
import { parseName } from "../names.ts";
import { clean } from "../reference.ts";
import { dictionary, list, object, type Shape, text } from "../shape.ts";
import { cleanMarkup } from "../text.ts";
import type { FoundReference, LookupOptions } from "../types.ts";

const named = list(object({ name: text }));
export const openLibraryBook = object({
  title: text,
  subtitle: text,
  authors: named,
  publish_date: text,
  publishers: named,
  publish_places: named,
});
export type OpenLibraryBook = Shape<typeof openLibraryBook>;
export async function openLibrary(isbn: string, options: LookupOptions) {
  const result = await getJson(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
    dictionary(openLibraryBook),
    options,
  );
  const book = result[`ISBN:${isbn}`];
  if (!book) throw new LookupError("not-found", "Open Library has no record of this book.");
  return fromOpenLibrary(book, isbn);
}

export function fromOpenLibrary(b: OpenLibraryBook, isbn: string): FoundReference {
  return clean<FoundReference>({
    type: "book",
    title: [b.title, b.subtitle].filter(Boolean).map(cleanMarkup).join(": "),
    author: (b.authors ?? []).map((a) => parseName(a.name)).filter(Boolean),
    issued: parseDate(b.publish_date),
    publisher: cleanMarkup(b.publishers?.[0]?.name),
    "publisher-place": cleanMarkup(b.publish_places?.[0]?.name),
    ISBN: isbn,
    _: { source: "Open Library" },
  });
}

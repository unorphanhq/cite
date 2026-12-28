// Citation keys such as "yousef2011tactile", built from a pattern the user can change.

import { date } from "./dates.ts";
import { isPerson, lastName } from "./names.ts";
import { firstPage } from "./reference.ts";
import { foldAccents, stripTags, type Textish } from "./text.ts";
import type { Reference } from "./types.ts";

const SKIP = new Set(
  "a an the on in of for and or to from with by at as is are do does can how what why when which der die das ein eine und zur zum le la les un une des du de el los las una y".split(
    " ",
  ),
);

export const DEFAULT_KEY = "{author}{year}{word}";

const ascii = (text: Textish) => foldAccents(text).replace(/[^A-Za-z0-9]/g, "");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function citeKey(item: Reference, pattern = DEFAULT_KEY): string {
  const lead = item.author?.[0] ?? item.editor?.[0];
  const words = (
    foldAccents(stripTags(item.title))
      .replace(/^(?:retracted|withdrawn)(?: article)?:\s*/i, "")
      .toLowerCase()
      .match(/[a-z0-9][a-z0-9'’-]*/g) ?? []
  )
    .map(ascii)
    .filter((w) => w && !SKIP.has(w));
  // "The Royal Society" becomes "royal".
  const name = lead && !isPerson(lead) ? lead.literal.split(" ").find((w) => !SKIP.has(w.toLowerCase())) : lead?.family;
  const family = ascii(name).toLowerCase();
  const { year } = date(item);
  const values: Record<string, string> = {
    author: family,
    Author: capital(family),
    authors: (item.author ?? [])
      .slice(0, 3)
      .map((a) => capital(ascii(lastName(a)).toLowerCase()))
      .join(""),
    year: year ? String(year) : "",
    yy: year ? String(year).slice(-2) : "",
    word: words[0] ?? "",
    Word: capital(words[0] ?? ""),
    words: words.slice(0, 3).map(capital).join(""),
    journal: (stripTags(item["container-title-short"] ?? item["container-title"]).match(/\b[A-Z]/g) ?? []).join(""),
    page: ascii(firstPage(item.page) ?? ""),
  };
  const key = (pattern || DEFAULT_KEY)
    .replace(/\{(\w+)\}/g, (_, field: string) => (Object.hasOwn(values, field) ? values[field]! : ""))
    .replace(/[^A-Za-z0-9_:.+/-]/g, "");
  return key || (words[0] ?? "ref") + (year ?? "");
}

/** Keys for a list, with a, b, c added where two would be the same. */
export function uniqueKeys(items: Reference[], pattern?: string): string[] {
  const keys = items.map((item) => citeKey(item, pattern));
  const totals = new Map<string, number>();
  for (const key of keys) totals.set(key, (totals.get(key) ?? 0) + 1);
  const used = new Set(keys);
  return keys.map((key) => {
    if (totals.get(key) === 1) return key;
    for (let n = 0; ; n++) {
      const next = key + (n < 26 ? String.fromCharCode(97 + n) : `-${n + 1}`);
      if (used.has(next)) continue;
      used.add(next);
      return next;
    }
  });
}

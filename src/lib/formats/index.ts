// The list of output formats, and one function that writes any of them.

import { citeKey, uniqueKeys } from "../key.ts";
import { isPerson, NAME_STYLES, spellInitials } from "../names.ts";
import { date } from "../dates.ts";
import { plain, stripTags } from "../text.ts";
import type { CustomFormat, Name, Reference, WriteOptions } from "../types.ts";
import { biblatex, bibtex } from "./bibtex.ts";
import { cslJson, endnote, ris, wordXml } from "./exchange.ts";
import { apa, chicago, harvard, ieee, mla, type Styled, vancouver } from "./styles.ts";
import { renderTemplate } from "./template.ts";

type WriteAll = (items: Reference[], keys: string[], options: WriteOptions) => string;

interface Common {
  name: string;
  group: string;
}
/** Every format is one of three kinds: a file for another program, a written style, or a template. */
interface FileFormat extends Common {
  kind: "file";
  extension: string;
  mime: string;
  write: WriteAll;
}
interface StyleFormat extends Common {
  kind: "style";
  style: (item: Reference, letter?: string) => Styled;
  /** Works by the same authors in the same year get a letter: 2020a, 2020b. */
  letters?: boolean;
  numbered?: (n: number) => string;
}
interface TemplateFormat extends Common {
  kind: "template";
  extension: string;
  template: string;
}
export type Format = FileFormat | StyleFormat | TemplateFormat;

const perItem =
  (write: (item: Reference, key: string, options: WriteOptions) => string, joiner = "\n\n"): WriteAll =>
  (items, keys, options) =>
    items.map((item, i) => write(item, keys[i]!, options)).join(joiner);

export const FORMATS = {
  bibtex: {
    name: "BibTeX",
    group: "Reference managers",
    kind: "file",
    extension: "bib",
    mime: "application/x-bibtex",
    write: perItem(bibtex),
  },
  biblatex: {
    name: "BibLaTeX",
    group: "Reference managers",
    kind: "file",
    extension: "bib",
    mime: "application/x-bibtex",
    write: perItem(biblatex),
  },
  ris: {
    name: "RIS (Zotero, Mendeley, EndNote)",
    group: "Reference managers",
    kind: "file",
    extension: "ris",
    mime: "application/x-research-info-systems",
    write: perItem(ris, "\r\n\r\n"),
  },
  endnote: {
    name: "EndNote",
    group: "Reference managers",
    kind: "file",
    extension: "enw",
    mime: "application/x-endnote-refer",
    write: perItem(endnote),
  },
  word: {
    name: "Microsoft Word sources",
    group: "Reference managers",
    kind: "file",
    extension: "xml",
    mime: "application/xml",
    write: wordXml,
  },
  csl: {
    name: "CSL-JSON (Zotero, Pandoc)",
    group: "Reference managers",
    kind: "file",
    extension: "json",
    mime: "application/json",
    write: cslJson,
  },
  apa: { name: "APA 7", group: "Written styles", kind: "style", style: apa, letters: true },
  mla: { name: "MLA 9", group: "Written styles", kind: "style", style: mla },
  chicago: { name: "Chicago author-date", group: "Written styles", kind: "style", style: chicago, letters: true },
  harvard: { name: "Harvard", group: "Written styles", kind: "style", style: harvard, letters: true },
  ieee: { name: "IEEE", group: "Written styles", kind: "style", style: ieee, numbered: (n) => `[${n}] ` },
  vancouver: { name: "Vancouver", group: "Written styles", kind: "style", style: vancouver, numbered: (n) => `${n}. ` },
} satisfies Record<string, Format>;

/** Built-in formats plus the user's own, as [id, format] pairs. */
export function allFormats(templates: CustomFormat[] = []): [id: string, format: Format][] {
  return [
    ...Object.entries(FORMATS),
    ...templates.map((t): [string, Format] => [
      `custom:${t.id}`,
      { name: t.name, group: "My formats", kind: "template", extension: t.extension || "txt", template: t.template },
    ]),
  ];
}

export function findFormat(id: string, templates?: CustomFormat[]): Format {
  return new Map(allFormats(templates)).get(id) ?? FORMATS.bibtex;
}

export interface Written {
  text: string;
  /** The same with italics and so on, for formats that have them. */
  html: string | null;
  /** The short citation for the running text. */
  inText: string | null;
  extension: string;
  mime: string;
}

const withInitials = (item: Reference): Reference => {
  const tidy = (list: Name[] | undefined) =>
    list?.map((n) => (isPerson(n) && n.given ? { ...n, given: spellInitials(n.given) } : n));
  return {
    ...item,
    ...(item.author && { author: tidy(item.author) }),
    ...(item.editor && { editor: tidy(item.editor) }),
  };
};

/** Write references in one format. */
export function write(
  works: Reference[],
  formatId: string,
  { templates = [], ...options }: WriteOptions = {},
): Written {
  const format = findFormat(formatId, templates);
  const items = works.map(withInitials);
  const keys = uniqueKeys(items, options.keyPattern);
  switch (format.kind) {
    case "file":
      return {
        text: format.write(items, keys, options),
        html: null,
        inText: null,
        extension: format.extension,
        mime: format.mime,
      };
    case "template": {
      const html = items.map((item, i) => renderTemplate(format.template, item, { key: keys[i], options })).join("\n");
      return {
        text: plain(html),
        html: /<(?:i|b|sub|sup)>/.test(html) ? html : null,
        inText: null,
        extension: format.extension,
        mime: "text/plain",
      };
    }
    case "style":
      return writeStyle(format, items);
  }
}

/** "a", "b" … "z", "aa" for works that share their authors and year, in the order of their titles. */
function yearLetters(items: Reference[]): Map<Reference, string> {
  const groups = new Map<string, Reference[]>();
  for (const item of items) {
    const names = item.author?.length ? item.author : item.editor;
    if (!names?.length) continue;
    const key = [date(item).year, ...names.map(NAME_STYLES["Last, F."])].join("|").toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const title = (item: Reference) => stripTags(item.title).replace(/^(?:an?|the)\s+/i, "");
  const letters = new Map<Reference, string>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => title(a).localeCompare(title(b)));
    for (const [n, item] of group.entries())
      letters.set(
        item,
        (n >= 26 ? String.fromCharCode(96 + Math.floor(n / 26)) : "") + String.fromCharCode(97 + (n % 26)),
      );
  }
  return letters;
}

function writeStyle(format: StyleFormat, items: Reference[]): Written {
  const letters = format.letters ? yearLetters(items) : new Map<Reference, string>();
  const results = items.map((item) => format.style(item, letters.get(item)));
  // Author-date lists are alphabetical. Numbered lists keep the order they were added in.
  if (!format.numbered) results.sort((a, b) => plain(a.entry).localeCompare(plain(b.entry)));
  const lines = results.map((r, i) => (format.numbered && items.length > 1 ? format.numbered(i + 1) : "") + r.entry);
  const html = lines.join("\n");
  return {
    text: plain(html),
    html,
    inText: items.length === 1 ? plain(results[0]!.inText) : null,
    extension: "txt",
    mime: "text/plain",
  };
}

export function fileName(
  items: Reference[],
  extension: string,
  options: Pick<WriteOptions, "keyPattern"> = {},
): string {
  const [first] = items;
  const base = first && items.length === 1 ? citeKey(first, options.keyPattern).replace(/[:/]/g, "-") : "references";
  return `${base}.${extension}`;
}

// Custom formats. A template is text with {fields}, {fields|filters} and [optional parts].
//
//   {authors|name:Last, F.|max:3} ({year}). {title|italic}.[ {journal}, {volume}[({issue})].][ {doiurl}]
//
// A part in [ ] disappears when none of its fields has a value. A backslash makes the
// next character literal: \{ \} \[ \] \\, and \n is a line break.

import { doiUrl } from "../ids.ts";
import { date, monthName } from "../dates.ts";
import { firstPage, lastPage } from "../reference.ts";
import { citeKey } from "../key.ts";
import { joinNames, NAME_STYLES, type NameStyle } from "../names.ts";
import { escapeHtml, plain, rich, stripTags, type Textish } from "../text.ts";
import type { CustomFormat, Name, Reference, WriteOptions } from "../types.ts";

export class TemplateError extends Error {}

export const FIELDS = {
  key: "Citation key",
  authors: "All authors",
  editors: "All editors",
  title: "Title",
  shorttitle: "Title before the colon",
  journal: "Journal, book or site",
  journalabbr: "Short journal name",
  year: "Year",
  month: "Month number, 01 to 12",
  monthname: "Month name",
  day: "Day, 01 to 31",
  date: "Date as 2011-06-03",
  volume: "Volume",
  issue: "Issue",
  pages: "Pages",
  firstpage: "First page",
  lastpage: "Last page",
  number: "Article or report number",
  publisher: "Publisher",
  place: "Place of publication",
  edition: "Edition",
  doi: "DOI",
  doiurl: "DOI as a link",
  url: "Web address",
  isbn: "ISBN",
  issn: "ISSN",
  pmid: "PubMed ID",
  abstract: "Abstract",
  keywords: "Keywords",
  type: "Type of work",
  accessed: "Date you opened the page",
};
type FieldName = keyof typeof FIELDS;

interface Filter {
  filter: string;
  arg?: string;
}
interface Field {
  field: FieldName;
  filters: Filter[];
}
type Node = { literal: string } | { group: Node[] } | Field;

interface Context {
  key?: string;
  options?: WriteOptions;
}

const pad = (n: number | undefined) => (n ? String(n).padStart(2, "0") : "");

function value(item: Reference, name: FieldName, context: Context): Textish | Name[] | { rich: string } {
  const issued = date(item);
  const accessed = date(item, "accessed");
  const day = (d: typeof issued) => (d.year ? [d.year, pad(d.month), pad(d.day)].filter(Boolean).join("-") : "");
  switch (name) {
    case "key":
      return context.key ?? citeKey(item, context.options?.keyPattern);
    case "authors":
      return item.author ?? [];
    case "editors":
      return item.editor ?? [];
    case "title":
      return { rich: rich(item.title) };
    case "shorttitle":
      return { rich: rich((item.title ?? "").split(/:\s/)[0]) };
    case "journal":
      return { rich: rich(item["container-title"]) };
    case "journalabbr":
      return { rich: rich(item["container-title-short"] ?? item["container-title"]) };
    case "year":
      return issued.year;
    case "month":
      return pad(issued.month);
    case "monthname":
      return issued.month ? monthName(issued.month) : "";
    case "day":
      return pad(issued.day);
    case "date":
      return day(issued);
    case "volume":
      return item.volume;
    case "issue":
      return item.issue;
    case "pages":
      return item.page ?? "";
    case "firstpage":
      return firstPage(item.page);
    case "lastpage":
      return lastPage(item.page);
    case "number":
      return item.number;
    case "publisher":
      return item.publisher;
    case "place":
      return item["publisher-place"];
    case "edition":
      return item.edition;
    case "doi":
      return item.DOI;
    case "doiurl":
      return item.DOI ? doiUrl(item.DOI) : item.URL;
    case "url":
      return item.URL;
    case "isbn":
      return item.ISBN;
    case "issn":
      return item.ISSN;
    case "pmid":
      return item.PMID;
    case "abstract":
      return { rich: rich(item.abstract) };
    case "keywords":
      return item.keyword;
    case "type":
      return item.type;
    case "accessed":
      return day(accessed);
  }
}

const PEOPLE_FILTERS = ["name", "max", "show", "sep", "and", "etal", "each"];
const onText = (change: (text: string) => string) => (html: string) =>
  html.replace(/<[^>]+>|&\w+;|[^<&]+/g, (part) => (/^[<&]/.test(part) ? part : change(part)));

export const FILTERS: Record<string, (html: string, arg?: string) => string> = {
  italic: (h) => `<i>${h}</i>`,
  bold: (h) => `<b>${h}</b>`,
  upper: onText((t) => t.toUpperCase()),
  lower: onText((t) => t.toLowerCase()),
  plain: (h) => escapeHtml(plain(h)),
  short: (h, n) => {
    const text = plain(h);
    const max = Number(n) || 80;
    return escapeHtml(text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text);
  },
  dash: (h, mark) => h.replace(/\s*[-\u2010-\u2015]+\s*/g, () => escapeHtml(mark ?? "–")),
  // For YAML and JSON: escape quotes, backslashes and line breaks.
  quoted: (h) => escapeHtml(JSON.stringify(plain(h))),
};

export function parseTemplate(text: string): Node[] {
  let at = 0;
  const fail: (message: string) => never = (message) => {
    throw new TemplateError(message);
  };
  function sequence(inside: boolean): Node[] {
    const nodes: Node[] = [];
    let literal = "";
    const flush = () => {
      if (literal) nodes.push({ literal });
      literal = "";
    };
    while (at < text.length) {
      const c = text[at];
      if (c === "\\" && at + 1 < text.length) {
        literal += text[at + 1] === "n" ? "\n" : text[at + 1];
        at += 2;
      } else if (c === "{") {
        flush();
        nodes.push(field());
      } else if (c === "[") {
        flush();
        at++;
        nodes.push({ group: sequence(true) });
      } else if (c === "]" && inside) {
        flush();
        at++;
        return nodes;
      } else if (c === "]" || c === "}") {
        fail(`There is a “${c}” without a partner. Write \\${c} to print it.`);
      } else {
        literal += c;
        at++;
      }
    }
    if (inside) fail("A “[” is never closed.");
    flush();
    return nodes;
  }
  function field(): Field {
    const parts: string[] = [];
    let part = "";
    for (at++; ; at++) {
      const c = text[at];
      if (c === undefined) fail("A “{” is never closed.");
      if (c === "}") break;
      if (c === "\\" && at + 1 < text.length) part += text[++at] === "n" ? "\n" : text[at];
      else if (c === "|") {
        parts.push(part);
        part = "";
      } else part += c;
    }
    at++;
    const [first = "", ...rest] = [...parts, part];
    const name = first.trim();
    if (!isField(name)) return fail(`“${name}” is not a field.`);
    const people = name === "authors" || name === "editors";
    const filters = rest.map((part) => {
      const colon = part.indexOf(":");
      const filter = (colon < 0 ? part : part.slice(0, colon)).trim();
      const arg = colon < 0 ? undefined : part.slice(colon + 1);
      if (!Object.hasOwn(FILTERS, filter) && !(people && PEOPLE_FILTERS.includes(filter)))
        fail(`“${filter}” is not a filter${PEOPLE_FILTERS.includes(filter) ? " for this field" : ""}.`);
      if (filter === "name" && !Object.hasOwn(NAME_STYLES, (arg ?? "").trim()))
        fail(`“${arg ?? ""}” is not a name style. Use one of: ${Object.keys(NAME_STYLES).join("; ")}.`);
      return { filter, arg };
    });
    return { field: name, filters };
  }
  return sequence(false);
}

const isField = (name: string): name is FieldName => Object.hasOwn(FIELDS, name);

/** Render a template to rich text. */
export function renderTemplate(source: string, item: Reference, context: Context = {}): string {
  const run = (nodes: Node[]): { out: string; filled: boolean; fields: boolean } => {
    let out = "";
    let filled = false;
    let fields = false;
    for (const node of nodes) {
      if ("literal" in node) out += escapeHtml(node.literal);
      else if ("group" in node) {
        const inner = run(node.group);
        if (inner.filled || !inner.fields) out += inner.out;
        filled ||= inner.filled;
        fields ||= inner.fields;
      } else {
        fields = true;
        const html = show(node);
        if (html) filled = true;
        out += html;
      }
    }
    return { out, filled, fields };
  };
  const show = ({ field, filters }: Field) => {
    const raw = value(item, field, context);
    let html = Array.isArray(raw)
      ? listNames(raw, filters)
      : typeof raw === "object" && raw
        ? raw.rich
        : escapeHtml(raw);
    if (!html) return "";
    for (const { filter, arg } of filters) html = FILTERS[filter]?.(html, arg) ?? html;
    return html;
  };
  return run(parseTemplate(source)).out;
}

function listNames(list: Name[], filters: Filter[]) {
  if (!list.length) return "";
  const option = (name: string) => filters.find((f) => f.filter === name)?.arg;
  const written = list.map(NAME_STYLES[(option("name")?.trim() ?? "First Last") as NameStyle]).map(stripTags);
  const each = option("each");
  if (each !== undefined)
    return written.map((n) => escapeHtml(each.replaceAll("*", () => n))).join(escapeHtml(option("sep") ?? ""));
  const max = Number(option("max")) || Infinity;
  const sep = option("sep") ?? ", ";
  if (written.length > max)
    return escapeHtml(written.slice(0, Number(option("show")) || 1).join(sep) + (option("etal") ?? " et al."));
  const and = option("and");
  return escapeHtml(
    and === undefined || and.trim() === ""
      ? written.join(sep)
      : joinNames(written, { sep, and: and.trim(), lastComma: "many" }),
  );
}

export const PRESETS: Omit<CustomFormat, "id">[] = [
  {
    name: "Markdown link",
    extension: "md",
    template: "\\[{authors|name:Last|max:2|and:and} {year}. {title|plain}\\]({doiurl})",
  },
  {
    name: "Obsidian note",
    extension: "md",
    template:
      '---\ntitle: {title|quoted}\nauthors:{authors|name:First Last|each:\\n  - "*"}\nyear: {year}\njournal: {journal|quoted}\ndoi: {doi|quoted}\nurl: {url|quoted}\ncitekey: {key}\n---\n\n# {title|plain}\n[\n## Abstract\n\n{abstract|plain}\n]',
  },
  {
    name: "Wikipedia",
    extension: "txt",
    template:
      "\\{\\{cite journal [|vauthors={authors|name:Last F} ]|title={title|plain} [|journal={journal|plain} ][|date={date} ][|volume={volume} ][|issue={issue} ][|pages={pages|dash} ][|doi={doi} ][|pmid={pmid} ]\\}\\}",
  },
  {
    name: "Slide footnote",
    extension: "txt",
    template: "{authors|name:Last|max:2|and:&}, {journalabbr|italic} {year}",
  },
];

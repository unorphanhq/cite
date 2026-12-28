import { date } from "../dates.ts";
import { latex, latexTitle } from "../latex.ts";
import { isPerson, NAME_STYLES } from "../names.ts";
import { stripTags, type Textish } from "../text.ts";
import type { Name, Reference, WorkType, WriteOptions } from "../types.ts";

type Kinds = Partial<Record<WorkType, string>>;
/** A field is left out when it has no value. A raw value is printed without braces. */
type Field = [name: string, value: string | { raw: string } | false | 0 | undefined];

const BIBTEX: Kinds = {
  "article-journal": "article",
  "article-magazine": "article",
  "article-newspaper": "article",
  article: "misc",
  "paper-conference": "inproceedings",
  chapter: "incollection",
  "entry-encyclopedia": "incollection",
  book: "book",
  thesis: "phdthesis",
  report: "techreport",
};
const BIBLATEX: Kinds = {
  ...BIBTEX,
  article: "online",
  webpage: "online",
  thesis: "thesis",
  report: "report",
  dataset: "dataset",
  software: "software",
  "entry-encyclopedia": "inreference",
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export const bibtex = (item: Reference, key: string, options: WriteOptions) => entry(item, key, options, false);
export const biblatex = (item: Reference, key: string, options: WriteOptions) => entry(item, key, options, true);

function entry(item: Reference, key: string, options: WriteOptions, modern: boolean) {
  const {
    ascii = !modern,
    protect = "smart",
    includeAbstract = false,
    includeUrl = false,
    includeKeywords = false,
    journal = "full",
  } = options;
  const tex = (value: string | undefined) => value && latex(value, { ascii });
  const { year, month, day } = date(item);
  const masters = item.type === "thesis" && /master|m\.?sc|m\.?a\b/i.test(item.genre ?? "");
  const kind = masters && !modern ? "mastersthesis" : ((modern ? BIBLATEX : BIBTEX)[item.type] ?? "misc");
  const container = (journal === "short" && item["container-title-short"]) || item["container-title"];
  const inBook = ["inproceedings", "incollection", "inreference"].includes(kind);
  const arxiv = /^arXiv:(.+)$/.exec(item.number ?? "")?.[1];
  const online = kind === "online" || kind === "misc" || !item.DOI;
  const accessed = date(item, "accessed");
  const pages = item.page?.replace(/\s*[-\u2010-\u2015]+\s*/g, "--");

  const fields: Field[] = [
    ["author", names(item.author, ascii)],
    ["editor", names(item.editor, ascii)],
    ["title", item.title && latexTitle(item.title, { ascii, protect })],
    [modern ? "journaltitle" : "journal", kind === "article" && tex(container)],
    ["booktitle", inBook && tex(item["container-title"])],
    ["series", tex(item["collection-title"])],
    ["volume", tex(item.volume)],
    ["number", tex(item.issue ?? (item.type === "report" ? item.number : undefined))],
    ["pages", pages ? tex(pages) : !modern && kind === "article" ? tex(item.number) : undefined],
    ["eid", modern && !arxiv && !pages && item.type !== "report" ? tex(item.number) : undefined],
    ["edition", tex(item.edition)],
    ...((modern
      ? [
          [
            "date",
            year &&
              [String(year).padStart(4, "0"), month, day]
                .filter(Boolean)
                .map((n) => String(n).padStart(2, "0"))
                .join("-"),
          ],
        ]
      : [
          ["year", year && String(year)],
          ["month", month && { raw: MONTHS[month - 1]! }],
        ]) satisfies Field[]),
    [
      publisherField(kind, modern),
      !arxiv &&
        kind !== "article" &&
        tex(item.publisher ?? (modern && kind === "online" ? item["container-title"] : undefined)),
    ],
    [
      "type",
      modern && kind === "thesis"
        ? masters
          ? "mathesis"
          : "phdthesis"
        : modern && kind === "report"
          ? "techreport"
          : undefined,
    ],
    [modern ? "location" : "address", tex(item["publisher-place"])],
    ["version", modern && tex(item.version)],
    ["eprint", arxiv],
    [modern ? "eprinttype" : "archiveprefix", arxiv && (modern ? "arxiv" : "arXiv")],
    [
      "howpublished",
      !modern && kind === "misc" && !arxiv && item["container-title"] ? tex(item["container-title"]) : undefined,
    ],
    ["issn", item.ISSN],
    ["isbn", item.ISBN],
    ["doi", item.DOI],
    ["url", (includeUrl || online) && item.URL && item.URL.replace(/[{}\\]/g, encodeURIComponent)],
    [
      "urldate",
      online &&
        !item.DOI &&
        accessed.year &&
        [accessed.year, accessed.month, accessed.day]
          .filter(Boolean)
          .map((n) => String(n).padStart(2, "0"))
          .join("-"),
    ],
    ["keywords", includeKeywords && tex(item.keyword)],
    ["abstract", includeAbstract && tex(item.abstract)],
  ];
  const filled = fields.flatMap(([name, value]) => (value ? { name, value } : []));
  const width = Math.max(...filled.map(({ name }) => name.length));
  const lines = filled.map(
    ({ name, value }) => `  ${name.padEnd(width)} = ${typeof value === "string" ? `{${value}}` : value.raw}`,
  );
  return `@${kind}{${key},\n${lines.join(",\n")}\n}`;
}

/** What BibTeX calls the publisher of each kind of entry. */
function publisherField(kind: string, modern: boolean) {
  if (kind === "phdthesis" || kind === "mastersthesis") return "school";
  if (kind === "techreport" || kind === "thesis" || kind === "report") return "institution";
  return modern && kind === "online" ? "organization" : "publisher";
}

function names(list: Name[] | undefined, ascii: boolean) {
  if (!list?.length) return undefined;
  return list
    .map((n) => {
      const part = (v: Textish) => latex(stripTags(v), { ascii });
      // Braces stop BibTeX from splitting "World Health Organization" or a name containing "and".
      if (!isPerson(n) || !n.given) return `{${part(NAME_STYLES["Last, First"](n))}}`;
      const family = /\band\b/i.test(n.family) ? `{${part(n.family)}}` : part(n.family);
      return [family, n.suffix && part(n.suffix), part(n.given)].filter(Boolean).join(", ");
    })
    .join(" and ");
}

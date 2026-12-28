// Formats that other reference managers import.

import { date, monthName } from "../dates.ts";
import { firstPage, lastPage } from "../reference.ts";
import { isPerson, lastName, NAME_STYLES } from "../names.ts";
import { escapeHtml, stripTags, type Textish } from "../text.ts";
import type { Name, Reference, WorkType, WriteOptions } from "../types.ts";

type Kinds = Partial<Record<WorkType, string>>;
/** A line is left out when it has no value. */
type Line = [tag: string, value: Textish | false];

const pad = (n: number | undefined) => String(n).padStart(2, "0");
const oneLine = (v: Textish) => stripTags(v).replace(/\s+/g, " ").trim();
const comma = NAME_STYLES["Last, First"];

const ownNumber = (item: Reference) => (/^arXiv:/.test(item.number ?? "") ? undefined : item.number);

const RIS_TYPES: Kinds = {
  "article-journal": "JOUR",
  "article-magazine": "MGZN",
  "article-newspaper": "NEWS",
  article: "UNPB",
  "paper-conference": "CONF",
  chapter: "CHAP",
  "entry-encyclopedia": "ENCYC",
  book: "BOOK",
  thesis: "THES",
  report: "RPRT",
  webpage: "ELEC",
  dataset: "DATA",
  software: "COMP",
  standard: "STAND",
};

export function ris(item: Reference, _key: string, options: WriteOptions = {}): string {
  const { year, month, day } = date(item);
  const accessed = date(item, "accessed");
  const start = firstPage(item.page) ?? ownNumber(item);
  const inside = ["paper-conference", "chapter", "entry-encyclopedia"].includes(item.type);
  const lines: Line[] = [
    ["TY", RIS_TYPES[item.type] ?? "GEN"],
    ...(item.author ?? []).map((n): Line => ["AU", comma(n)]),
    ...(item.editor ?? []).map((n): Line => [inside ? "A2" : "ED", comma(n)]),
    ["TI", item.title],
    [inside ? "T2" : "JO", item["container-title"]],
    ["J2", item["container-title-short"]],
    ["T3", item["collection-title"]],
    ["VL", item.volume],
    ["IS", item.issue],
    ["ET", item.edition],
    ["SP", start],
    ["EP", lastPage(item.page)],
    ["PY", year],
    // A full date makes some managers misread the year, so it is opt-in.
    ["DA", options.risFullDate && month && [year, pad(month), day ? pad(day) : ""].join("/")],
    ["PB", item.publisher],
    ["CY", item["publisher-place"]],
    ["SN", inside ? (item.ISBN ?? item.ISSN) : (item.ISSN ?? item.ISBN)],
    ["DO", item.DOI],
    ["UR", item.URL],
    ["Y2", accessed.year && [accessed.year, pad(accessed.month), pad(accessed.day)].join("/")],
    ["LA", item.language],
    ...(options.includeKeywords ? (item.keyword ?? "").split(/\s*[,;]\s*/).map((k): Line => ["KW", k]) : []),
    ["AB", options.includeAbstract && item.abstract],
  ];
  return [...lines.flatMap(([tag, v]) => (v ? `${tag}  - ${oneLine(v)}` : [])), "ER  - "].join("\r\n");
}

const ENW_TYPES: Kinds = {
  "article-journal": "Journal Article",
  "article-magazine": "Magazine Article",
  "article-newspaper": "Newspaper Article",
  article: "Unpublished Work",
  "paper-conference": "Conference Paper",
  chapter: "Book Section",
  "entry-encyclopedia": "Encyclopedia",
  book: "Book",
  thesis: "Thesis",
  report: "Report",
  webpage: "Web Page",
  dataset: "Dataset",
  software: "Computer Program",
  standard: "Standard",
};

export function endnote(item: Reference, _key: string, options: WriteOptions = {}): string {
  const { year, month, day } = date(item);
  const inside = ["paper-conference", "chapter", "entry-encyclopedia"].includes(item.type);
  // EndNote reads a comma at the end as "this is an organisation, do not split it".
  const name = (n: Name) => (isPerson(n) ? comma(n) : `${n.literal},`);
  const lines: Line[] = [
    ["%0", ENW_TYPES[item.type] ?? "Generic"],
    ...(item.author ?? []).map((n): Line => ["%A", name(n)]),
    ...(item.editor ?? []).map((n): Line => ["%E", name(n)]),
    ["%T", item.title],
    [inside ? "%B" : "%J", item["container-title"]],
    ["%V", item.volume],
    ["%N", item.issue],
    ["%P", item.page ?? ownNumber(item)],
    ["%D", year],
    ["%8", month && [monthName(month), day].filter(Boolean).join(" ")],
    ["%7", item.edition],
    ["%I", item.publisher],
    ["%C", item["publisher-place"]],
    ["%@", inside ? (item.ISBN ?? item.ISSN) : (item.ISSN ?? item.ISBN)],
    ["%R", item.DOI],
    ["%U", item.URL],
    ["%G", item.language],
    ["%K", options.includeKeywords && item.keyword],
    ["%X", options.includeAbstract && item.abstract],
  ];
  return lines.flatMap(([tag, v]) => (v ? `${tag} ${oneLine(v)}` : [])).join("\n");
}

export function cslJson(items: Reference[], keys: string[], options: WriteOptions = {}): string {
  return JSON.stringify(
    items.map((item, i) => {
      const { _: _facts, abstract, keyword, ...rest } = item;
      return {
        id: keys[i],
        ...rest,
        ...(options.includeAbstract && abstract ? { abstract } : {}),
        ...(options.includeKeywords && keyword ? { keyword } : {}),
      };
    }),
    null,
    2,
  );
}

const WORD_TYPES: Kinds = {
  "article-journal": "JournalArticle",
  "article-magazine": "ArticleInAPeriodical",
  "article-newspaper": "ArticleInAPeriodical",
  "paper-conference": "ConferenceProceedings",
  chapter: "BookSection",
  "entry-encyclopedia": "BookSection",
  book: "Book",
  thesis: "Report",
  report: "Report",
  webpage: "InternetSite",
  article: "DocumentFromInternetSite",
};

const WORD_CONTAINERS: Record<string, string> = {
  JournalArticle: "JournalName",
  ArticleInAPeriodical: "PeriodicalTitle",
  ConferenceProceedings: "ConferenceName",
  BookSection: "BookTitle",
  InternetSite: "InternetSiteTitle",
  DocumentFromInternetSite: "InternetSiteTitle",
};

/** Word reads this file under References > Manage Sources > Browse. */
export function wordXml(items: Reference[], keys: string[]): string {
  const tag = (name: string, value: Textish) => (value ? `<b:${name}>${escapeHtml(oneLine(value))}</b:${name}>` : "");
  const people = (role: "Author" | "Editor", list: Name[] | undefined) => {
    if (!list?.length) return "";
    const body = list.some(isPerson)
      ? `<b:NameList>${list.map((n) => `<b:Person>${tag("Last", lastName(n))}${isPerson(n) ? tag("First", n.given) : ""}</b:Person>`).join("")}</b:NameList>`
      : role === "Author"
        ? tag("Corporate", list.map(lastName).join("; "))
        : "";
    return body && `<b:${role}>${body}</b:${role}>`;
  };
  const sources = items.map((item, i) => {
    const { year, month, day } = date(item);
    const accessed = date(item, "accessed");
    const type = WORD_TYPES[item.type] ?? "Misc";
    const container = WORD_CONTAINERS[type];
    const web = /Internet/.test(type);
    return `  <b:Source>${[
      tag("Tag", keys[i]!.slice(0, 32)),
      tag("SourceType", type),
      `<b:Author>${people("Author", item.author)}${people("Editor", item.editor)}</b:Author>`,
      tag("Title", item.title),
      container ? tag(container, item["container-title"]) : "",
      tag("Year", year),
      tag("Month", monthName(month)),
      tag("Day", day),
      tag("Volume", item.volume),
      tag("Issue", item.issue),
      tag("Pages", item.page ?? (item.type === "article-journal" ? item.number : "")),
      tag("Edition", item.edition),
      tag(type === "Report" ? "Institution" : "Publisher", item.publisher),
      tag("ThesisType", item.type === "thesis" ? (item.genre ?? "Thesis") : ""),
      tag("City", item["publisher-place"]),
      tag("StandardNumber", item.ISBN ?? item.ISSN),
      tag("DOI", item.DOI),
      tag("URL", item.URL),
      web
        ? tag("YearAccessed", accessed.year) +
          tag("MonthAccessed", monthName(accessed.month)) +
          tag("DayAccessed", accessed.day)
        : "",
    ].join("")}</b:Source>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<b:Sources xmlns:b="http://schemas.openxmlformats.org/officeDocument/2006/bibliography" SelectedStyle="">\n${sources.join("\n")}\n</b:Sources>`;
}

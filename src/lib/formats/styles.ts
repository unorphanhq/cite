// Written styles. Each returns { entry, inText } as rich text (escaped HTML with i, b, sub, sup).
// Titles are printed as published: changing their case by machine damages names.
// `letter` tells works by the same authors in the same year apart: 2020a, 2020b.

import { date, monthName } from "../dates.ts";
import { firstPage, isPeriodical, lastPage } from "../reference.ts";
import { doiUrl } from "../ids.ts";
import { joinNames, NAME_STYLES, type NameStyle } from "../names.ts";
import { escapeHtml, plain, rich } from "../text.ts";
import type { Name, Reference, WorkType } from "../types.ts";

export interface Styled {
  entry: string;
  inText: string;
}
/** Labels for some kinds of work. */
type Labels = Partial<Record<WorkType, string>>;

const i = (html: string) => (html ? `<i>${html}</i>` : "");
const e = escapeHtml;
const people = (list: Name[] | undefined, style: NameStyle) => (list ?? []).map(NAME_STYLES[style]).map(e);
const range = (page: string, mark = "–") => e(page).replace(/\s*[-\u2010-\u2015]+\s*/g, mark);
const plural = (page: string) => /[-\u2010-\u2015,]/.test(page);
const link = (item: Reference) => (item.DOI ? e(doiUrl(item.DOI)) : e(item.URL));
/** Add a period unless the text already ends in one, or in ? or !. */
const stop = (html: string) => (!html ? "" : /[.?!]["”’']?$/.test(plain(html)) ? html : html + ".");
const version = (item: Reference) => item.version && e(item.version.replace(/^v(?=\d)/i, ""));
const isArxiv = (item: Reference) => /^arXiv:/.test(item.number ?? "");
const sentence = (...parts: (string | false | 0 | undefined)[]) => parts.filter(Boolean).map(stop).join(" ");
/** 2020, 2020a, n.d. or n.d.-a. */
const yearOf = (year: number | undefined, letter: string) =>
  year ? `${year}${letter}` : letter ? `n.d.-${letter}` : "n.d.";
const ordinal = (edition: string) => {
  const n = /^(\d+)(?:st|nd|rd|th)?$/.exec(edition)?.[1];
  if (!n) return e(edition);
  const tail = +n % 100 >= 11 && +n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][+n % 10] ?? "th");
  return n + tail;
};
const isBook = (item: Reference) => ["book", "thesis", "report", "standard"].includes(item.type);
const isInside = (item: Reference) => ["chapter", "paper-conference", "entry-encyclopedia"].includes(item.type);
/** A short name for a work without authors. */
const shortTitle = (item: Reference) => rich((item.title ?? "Untitled").split(/[:.?!]\s/)[0]);
/** The number shown for works without pages, but never an arXiv ID. */
const articleNumber = (item: Reference) => (item.page || isArxiv(item) ? "" : e(item.number));

function inTextNames(item: Reference, { and, max = 2, comma = "," }: { and: string; max?: number; comma?: string }) {
  const list = item.author?.length ? item.author : item.editor;
  if (!list?.length) return isBook(item) ? i(shortTitle(item)) : `“${shortTitle(item)}”`;
  const last = people(list, "Last");
  return last.length > max
    ? `${last[0]} et al.`
    : last.length === 3
      ? `${last[0]}, ${last[1]}${comma} ${and} ${last[2]}`
      : last.join(` ${and} `);
}

/** APA, 7th edition. */
export function apa(item: Reference, letter = ""): Styled {
  const { year, month, day } = date(item);
  const written = (list: Name[] | undefined) => {
    const names = people(list, "Last, F.");
    if (names.length > 20) return `${names.slice(0, 19).join(", ")}, . . . ${names.at(-1)}`;
    return joinNames(names, { and: "&", lastComma: "always" });
  };
  const byEditors = !item.author?.length && Boolean(item.editor?.length);
  const who = byEditors
    ? `${written(item.editor)} (${item.editor!.length > 1 ? "Eds." : "Ed."})`
    : written(item.author);
  const dated = ["webpage", "article-newspaper", "article-magazine"].includes(item.type) && month;
  const when = `(${yearOf(year, letter)}${year && dated ? `, ${monthName(month)}${day ? ` ${day}` : ""}` : ""})`;
  const title = rich(item.title ?? "Untitled");
  const container = rich(item["container-title"]);
  let body;
  if (isPeriodical(item)) {
    const volume = [i(e(item.volume)) + (item.issue ? `(${e(item.issue)})` : "")].filter(Boolean)[0];
    const where = [
      i(container),
      volume,
      item.page ? range(item.page) : articleNumber(item) && `Article ${articleNumber(item)}`,
    ]
      .filter(Boolean)
      .join(", ");
    body = [title, where];
  } else if (isInside(item)) {
    const editors =
      item.editor?.length && !byEditors
        ? `${joinNames(people(item.editor, "F. Last"), { and: "&" })} (${item.editor.length > 1 ? "Eds." : "Ed."}), `
        : "";
    const detail = [
      item.edition && `${ordinal(item.edition)} ed.`,
      item.page && `${plural(item.page) ? "pp." : "p."} ${range(item.page)}`,
    ]
      .filter(Boolean)
      .join(", ");
    body = [title, container && `In ${editors}${i(container)}${detail ? ` (${detail})` : ""}`, e(item.publisher)];
  } else {
    const labels: Labels = {
      thesis: `[${e(item.genre ?? "Doctoral dissertation")}, ${e(item.publisher)}]`,
      webpage: item.genre === "Video" ? "[Video]" : "",
      dataset: "[Data set]",
      software: "[Computer software]",
    };
    const kind = labels[item.type];
    const note = [
      item.edition && `${ordinal(item.edition)} ed.`,
      item.version && `Version ${version(item)}`,
      item.type === "article" && isArxiv(item) && e(item.number),
    ]
      .filter(Boolean)
      .join(", ");
    const source =
      item.type === "thesis"
        ? ""
        : item.type === "webpage" || item.type === "article"
          ? container || e(item.publisher)
          : e(item.publisher);
    body = [`${i(title)}${note ? ` (${note})` : ""}${kind ? ` ${kind}` : ""}`, source === who ? "" : source];
  }
  const text = who ? sentence(who, when, ...body) : sentence(body[0], when, ...body.slice(1));
  return {
    entry: [text, link(item)].filter(Boolean).join(" "),
    inText: `(${inTextNames(item, { and: "&amp;" })}, ${yearOf(year, letter)})`,
  };
}

/** MLA, 9th edition. */
export function mla(item: Reference): Styled {
  const { year, month, day } = date(item);
  const short = (m: number | undefined) =>
    monthName(m).length > 4 ? `${m === 9 ? "Sept" : monthName(m).slice(0, 3)}.` : monthName(m);
  const names = (list: Name[] | undefined) => {
    if (!list?.length) return "";
    const [first] = people(list, "Last, First");
    return list.length > 2
      ? `${first}, et al.`
      : list.length === 2
        ? `${first}, and ${people(list, "First Last")[1]}`
        : first;
  };
  const who =
    names(item.author) ||
    (item.editor?.length ? `${names(item.editor)}, editor${item.editor.length > 1 ? "s" : ""}` : "");
  const title = rich(item.title ?? "Untitled");
  const own = isBook(item) || item.type === "software" || item.type === "dataset";
  const titled = own ? i(title) : `“${stop(title)}”`;
  const container = own ? "" : i(rich(item["container-title"]));
  const when =
    year &&
    (isPeriodical(item) || item.type === "webpage"
      ? [day && item.type !== "article-journal" ? day : "", month ? short(month) : "", year].filter(Boolean).join(" ")
      : String(year));
  const parts = [
    container,
    isInside(item) && item.editor?.length && item.author?.length
      ? `edited by ${joinNames(people(item.editor, "First Last"))}`
      : "",
    item.edition && `${ordinal(item.edition)} ed.`,
    item.version && `${own ? "V" : "v"}ersion ${version(item)}`,
    item.volume && `vol. ${e(item.volume)}`,
    item.issue && `no. ${e(item.issue)}`,
    !isPeriodical(item) && item.publisher && !["webpage", "article"].includes(item.type) ? e(item.publisher) : "",
    item.type === "thesis" ? e(item.genre ?? "PhD dissertation") : when,
    item.page
      ? `${plural(item.page) ? "pp." : "p."} ${range(shortRange(item.page))}`
      : articleNumber(item) && `article ${articleNumber(item)}`,
    link(item),
  ]
    .filter(Boolean)
    .join(", ");
  const accessed = date(item, "accessed");
  const seen = accessed.year && !item.DOI ? ` Accessed ${accessed.day} ${short(accessed.month)} ${accessed.year}.` : "";
  const list = item.author ?? item.editor ?? [];
  const named = list.length
    ? list.length > 2
      ? `${people(list, "Last")[0]} et al.`
      : people(list, "Last").join(" and ")
    : own
      ? i(shortTitle(item))
      : `“${shortTitle(item)}”`;
  return {
    entry: sentence(who, titled, item.type === "thesis" && year && String(year), parts) + seen,
    inText: `(${named})`,
  };
}

/** 637-641 -> 637-41, as MLA and Vancouver print it. MLA keeps two digits. */
function shortRange(page: string, keep = 2) {
  const [a, b] = [firstPage(page) ?? "", lastPage(page) ?? ""];
  if (!/^\d+$/.test(a) || !/^\d+$/.test(b) || a.length !== b.length) return page;
  let same = 0;
  while (same < b.length - keep && a[same] === b[same]) same++;
  return `${a}-${b.slice(same)}`;
}

/** 171-187 -> 171-87, 101-108 -> 101-8, 100-104 stays whole (Chicago 9.63). */
function chicagoRange(page: string) {
  const [a, b] = [firstPage(page) ?? "", lastPage(page) ?? ""];
  if (!/^\d+$/.test(a) || !/^\d+$/.test(b) || a.length !== b.length || +a < 100 || +a % 100 === 0) return page;
  return shortRange(page, +a % 100 < 10 ? 1 : 2);
}

/** Chicago author-date, 18th edition. */
export function chicago(item: Reference, letter = ""): Styled {
  const { year, month, day } = date(item);
  const names = (list: Name[] | undefined) => {
    if (!list?.length) return "";
    const all = [...people(list.slice(0, 1), "Last, First"), ...people(list, "First Last").slice(1)];
    return list.length > 6 ? `${all.slice(0, 3).join(", ")}, et al.` : joinNames(all, { lastComma: "always" });
  };
  const who =
    names(item.author) || (item.editor?.length ? `${names(item.editor)}, ed${item.editor.length > 1 ? "s" : ""}.` : "");
  const title = rich(item.title ?? "Untitled");
  const container = i(rich(item["container-title"]));
  const quoted = `“${stop(title)}”`;
  let body;
  if (isPeriodical(item)) {
    const pages = item.page ? range(chicagoRange(item.page)) : articleNumber(item);
    const place = [
      container,
      e(item.volume),
      item.issue ? `(${e(item.issue)})` : item.volume && month && `(${monthName(month)})`,
    ]
      .filter(Boolean)
      .join(" ");
    body = [
      quoted,
      item.type === "article-journal"
        ? [place, pages].filter(Boolean).join(": ")
        : [container, month && `${monthName(month)}${day ? ` ${day}` : ""}`].filter(Boolean).join(", "),
    ];
  } else if (isInside(item)) {
    const editors =
      item.editor?.length && item.author?.length ? `, edited by ${joinNames(people(item.editor, "First Last"))}` : "";
    body = [
      quoted,
      container &&
        `In ${container}${editors}${item.page && item.type !== "chapter" ? `, ${range(chicagoRange(item.page))}` : ""}`,
      e(item.publisher),
    ];
  } else if (item.type === "thesis") {
    body = [quoted, [e(item.genre ?? "PhD diss."), e(item.publisher)].filter(Boolean).join(", ")];
  } else if (item.type === "webpage" || item.type === "article") {
    const site = rich(item["container-title"] ?? item.publisher);
    body = [
      quoted,
      (item.type === "article" ? ["Preprint", site] : [site, month && `${monthName(month)}${day ? ` ${day}` : ""}`])
        .filter(Boolean)
        .join(", "),
    ];
  } else {
    body = [
      i(title),
      item.edition && `${ordinal(item.edition)} ed.`,
      item.version && `Version ${version(item)}`,
      e(item.publisher),
    ];
  }
  const text = who
    ? sentence(who, yearOf(year, letter), ...body)
    : sentence(body[0], yearOf(year, letter), ...body.slice(1));
  return {
    entry: sentence(text, link(item)),
    inText: `(${inTextNames(item, { and: "and" })} ${yearOf(year, letter)})`,
  };
}

/** Harvard, as in Cite Them Right. */
export function harvard(item: Reference, letter = ""): Styled {
  const { year } = date(item);
  const tight = (name: string) => name.replace(/(\p{L}\.) (?=\p{L}\.)/gu, "$1");
  const names = (list: Name[] | undefined, style: NameStyle = "Last, F.") => {
    const all = people(list, style).map(tight);
    return all.length > 3 ? `${all[0]} ${i("et al.")}` : joinNames(all, { lastComma: "never" });
  };
  const who =
    names(item.author) ||
    (item.editor?.length ? `${names(item.editor)} (ed${item.editor.length > 1 ? "s" : ""}.)` : "");
  const title = rich(item.title ?? "Untitled");
  const container = i(rich(item["container-title"]));
  const pages = item.page
    ? `${plural(item.page) ? "pp." : "p."} ${range(item.page)}`
    : articleNumber(item) && `article ${articleNumber(item)}`;
  const dated = year ? `${year}${letter}` : ["no date", letter].filter(Boolean).join(" ");
  const when = `(${dated})`;
  const whole = isBook(item) || ["webpage", "dataset", "software"].includes(item.type);
  const lead = `${[who || (whole ? i(title) : `‘${title}’`), when].join(" ")}${who ? ` ${whole ? i(title) : `‘${title}’`}` : ""}`;
  const inside =
    isInside(item) && container
      ? `in ${item.author?.length && item.editor?.length ? `${names(item.editor, "F. Last")} (ed${item.editor.length > 1 ? "s" : ""}.) ` : ""}${container}`
      : container;
  const parts = whole
    ? [
        item.edition && `${ordinal(item.edition)} edn.`,
        item.type === "thesis" && `${e(item.genre ?? "PhD thesis")}.`,
        item.version && `Version ${version(item)}.`,
        e(item.publisher),
      ]
    : [
        isInside(item) && item.publisher ? `${stop(inside)} ${e(item.publisher)}` : inside,
        isPeriodical(item) && (item.volume || item.issue)
          ? `${e(item.volume)}${item.issue ? `(${e(item.issue)})` : ""}`
          : "",
        pages,
      ];
  const rest = parts.filter(Boolean).join(whole ? " " : ", ");
  const accessed = date(item, "accessed");
  const seen =
    accessed.year && !item.DOI ? ` (Accessed: ${accessed.day} ${monthName(accessed.month)} ${accessed.year})` : "";
  const text = whole ? sentence(lead, rest) : stop([lead, rest].filter(Boolean).join(", "));
  return {
    entry: `${text}${link(item) ? ` Available at: ${link(item)}${seen}.` : ""}`,
    inText: `(${inTextNames(item, { and: "and", max: 3, comma: "" })}, ${dated})`,
  };
}

/** IEEE. */
export function ieee(item: Reference): Styled {
  const { year, month } = date(item);
  const short = (m: number | undefined) =>
    ["May", "June", "July"].includes(monthName(m)) ? monthName(m) : `${m === 9 ? "Sept" : monthName(m).slice(0, 3)}.`;
  const names = (list: Name[] | undefined) => {
    const all = people(list, "F. Last");
    return all.length > 6 ? `${all[0]} <i>et al.</i>` : joinNames(all);
  };
  const title = rich(item.title ?? "Untitled");
  const container = rich((isPeriodical(item) && item["container-title-short"]) || item["container-title"]);
  const when = [isPeriodical(item) || item.type === "paper-conference" ? month && short(month) : "", year]
    .filter(Boolean)
    .join(" ");
  const pages = item.page
    ? `${plural(item.page) ? "pp." : "p."} ${range(item.page)}`
    : articleNumber(item) && `Art. no. ${articleNumber(item)}`;
  const own = item.type === "book" || item.type === "standard";
  const who =
    names(item.author) || (item.editor?.length ? `${names(item.editor)}, Ed${item.editor.length > 1 ? "s" : ""}.` : "");
  const quoted = `“${title}${/[?!]$/.test(plain(title)) ? "" : ","}”`;
  const work = own ? stop(i(title) + (item.edition ? `, ${ordinal(item.edition)} ed.` : "")) : quoted;
  const parts = [
    isInside(item)
      ? container && `in ${i(container)}`
      : own || isArxiv(item)
        ? ""
        : item.type === "thesis"
          ? e(item.genre ?? "Ph.D. dissertation")
          : i(container),
    isInside(item) && item.editor?.length && item.author?.length
      ? `${names(item.editor)}, Ed${item.editor.length > 1 ? "s" : ""}.`
      : "",
    item.version && `version ${version(item)}`,
    isPeriodical(item) && item.volume && `vol. ${e(item.volume)}`,
    isPeriodical(item) && item.issue && `no. ${e(item.issue)}`,
    !isPeriodical(item) && item.publisher && !(item.type === "article" && container) ? e(item.publisher) : "",
    isPeriodical(item) ? pages : "",
    when,
    isPeriodical(item) ? "" : pages,
    item.type === "article" && isArxiv(item) ? e(item.number) : "",
    item.DOI ? `doi: ${e(item.DOI)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const accessed = date(item, "accessed");
  const web =
    !item.DOI && item.URL
      ? ` ${accessed.year ? `Accessed: ${short(accessed.month)} ${accessed.day}, ${accessed.year}. ` : ""}[Online]. Available: ${e(item.URL)}`
      : "";
  return { entry: [who && `${who},`, work, stop(parts)].filter(Boolean).join(" ") + web, inText: "[1]" };
}

/** Vancouver, as used by medical journals. */
export function vancouver(item: Reference): Styled {
  const { year, month, day } = date(item);
  const names = (list: Name[] | undefined) => {
    const all = people(list, "Last F");
    return all.length > 6 ? `${all.slice(0, 6).join(", ")}, et al` : all.join(", ");
  };
  const who =
    names(item.author) ||
    (item.editor?.length ? `${names(item.editor)}, editor${item.editor.length > 1 ? "s" : ""}` : "");
  const title = rich(item.title ?? "Untitled");
  const pages = item.page ? range(shortRange(item.page, 1), "-") : articleNumber(item);
  const accessed = date(item, "accessed");
  const cited =
    accessed.year && !item.DOI
      ? ` [cited ${accessed.year} ${monthName(accessed.month).slice(0, 3)} ${accessed.day}]`
      : "";
  let body;
  if (isPeriodical(item)) {
    const when = [year, month && monthName(month).slice(0, 3), day].filter(Boolean).join(" ");
    body = [
      title,
      rich(item["container-title-short"] ?? item["container-title"]).replace(/\.$/, ""),
      `${when}${item.volume || item.issue ? `;${e(item.volume)}${item.issue ? `(${e(item.issue)})` : ""}` : ""}${pages ? `:${pages}` : ""}`,
    ];
  } else if (isInside(item)) {
    body = [
      title,
      `In: ${item.editor?.length && item.author?.length ? `${names(item.editor)}, editor${item.editor.length > 1 ? "s" : ""}. ` : ""}${rich(item["container-title"])}`,
      imprint(),
      pages && `p. ${pages}`,
    ];
  } else {
    const labels: Labels = {
      webpage: " [Internet]",
      dataset: " [dataset]",
      software: " [software]",
      article: " [Preprint]",
      thesis: " [dissertation]",
    };
    const kind = labels[item.type] ?? "";
    body = [title + kind, item.edition && `${ordinal(item.edition)} ed`, imprint(cited)];
  }
  function imprint(note = "") {
    const site = rich(item["container-title"]);
    const maker = (["article", "webpage"].includes(item.type) && site) || e(item.publisher) || site;
    return `${[e(item["publisher-place"]), maker].filter(Boolean).join(": ")}${maker ? "; " : ""}${year ?? "date unknown"}${note}`;
  }
  const where = item.DOI ? `doi:${e(item.DOI)}` : item.URL ? `Available from: ${e(item.URL)}` : "";
  return { entry: [sentence(who, ...body), where].filter(Boolean).join(" "), inText: "(1)" };
}

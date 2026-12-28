// Turn what we read from a page into identifiers and a fallback reference.

import { cleanArxiv, cleanDoi, cleanIsbn, idsFromUrl } from "./ids.ts";
import { parseDate } from "./dates.ts";
import {
  fixCapitals,
  institution,
  isPerson,
  NAME_STYLES,
  parseByline,
  parseName,
  parseNames,
  person,
} from "./names.ts";
import { clean, hasPages } from "./reference.ts";
import { isObject, text } from "./shape.ts";
import { cleanMarkup, similarity, squash } from "./text.ts";
import type { Ids, Name, PageData, Reference, WorkType } from "./types.ts";

/** Structured data is whatever the site wrote, so nothing about it can be assumed. */
type Structured = Record<string, unknown>;
/** The values of the first of these metadata names that the page has. */
type ReadMeta = (...names: string[]) => string[];

const ARTICLE_TYPES =
  /(?:Scholarly|News|Blog|Tech|Medical\w*|Report)?(?:Article|BlogPosting|Posting)$|^(?:Report|Thesis|Dataset|Book|Chapter|SoftwareSourceCode|SoftwareApplication)$/;

export function interpretPage(raw: PageData): { ids: Ids; item: Reference; scholarly: boolean } {
  const meta = new Map<string, string[]>();
  for (const [name, content] of [...(raw.metas ?? []), ...ieeeMetas(raw)]) {
    const value = squash(content);
    if (value) meta.set(name, [...(meta.get(name) ?? []), value]);
  }
  const all: ReadMeta = (...names) => names.map((n) => meta.get(n)).find(Boolean) ?? [];
  const one = (...names: string[]) => all(...names)[0];
  const video = /^video/i.test(one("og:type") ?? "");
  const ld = (video && findStructured(raw.jsonld ?? [], /^VideoObject$/)) || findStructured(raw.jsonld ?? []);

  const ids: Ids = { ...idsFromUrl(raw.canonical), ...idsFromUrl(raw.url) };
  const metaDoi = [
    ...all("citation_doi"),
    ...all("bepress_citation_doi"),
    ...all("prism.doi"),
    ...all("publication_doi"),
    ...all("doi"),
    ...all("evt-doipage"),
    ...all("dc.identifier.doi"),
    ...all("dc.identifier"),
    ...all("dcterms.identifier"),
  ]
    .map(cleanDoi)
    .find(Boolean);
  if (metaDoi) ids.doi = metaDoi;
  ids.doi ??= structuredDoi(ld);
  ids.pmid ??= /^\d+$/.exec(one("citation_pmid") ?? "")?.[0];
  ids.arxiv ??= cleanArxiv(one("citation_arxiv_id")) ?? undefined;
  ids.isbn ??= [...all("citation_isbn"), ...all("book:isbn"), ...[ld?.isbn].flat().map(asText)]
    .map(cleanIsbn)
    .find(Boolean);
  // A link is weak evidence: most DOI links on a page belong to its bibliography.
  // Only trust it when the page looks like a work and names a single DOI.
  const linked = [...new Set((raw.doiLinks ?? []).map(cleanDoi).filter(Boolean))];
  if (!ids.doi && linked.length === 1 && (one("citation_title", "dc.title") || ld)) ids.doiGuess = linked[0];

  const journal = one("citation_journal_title", "prism.publicationname", "bepress_citation_journal_title");
  const conference = one("citation_conference_title", "citation_conference");
  const bookTitle = one("citation_inbook_title", "citation_book_title");
  const thesis = one("citation_dissertation_institution", "bepress_citation_dissertation_institution");
  const report = one("citation_technical_report_institution");
  const scholarly = one("citation_title", "bepress_citation_title", "dc.title", "eprints.title");
  const pageType = (): WorkType => {
    if (/^(?:bio|med)rxiv$/i.test(journal ?? "")) return "article";
    if (journal) return "article-journal";
    if (conference) return "paper-conference";
    if (bookTitle) return "chapter";
    if (thesis) return "thesis";
    if (report) return "report";
    if (one("book:isbn")) return "book";
    if (video) return "webpage";
    return structuredType(ld) ?? (scholarly ? "article" : "webpage");
  };
  const type = pageType();

  const publisher = institution(asText(prop(ld?.publisher, "name")))?.literal;
  const host = hostName(raw.url);
  // Without a name, "Poverty | World Bank Group" on worldbank.org still tells it.
  const site = one("og:site_name") ?? publisher ?? splitSite(squash(raw.title), host).site ?? host;
  const first = one("citation_firstpage", "prism.startingpage", "bepress_citation_firstpage");
  const last = one("citation_lastpage", "prism.endingpage", "bepress_citation_lastpage");
  const item = clean<Reference>({
    type,
    title:
      cleanMarkup(scholarly) ||
      splitSite(webTitle(raw, [asText(ld?.headline), asText(ld?.name), one("og:title", "twitter:title")]), site).title,
    author: authors(all, ld, [site, publisher]),
    issued: [
      one(
        "citation_publication_date",
        "bepress_citation_date",
        "citation_date",
        "prism.publicationdate",
        "citation_online_date",
        "citation_year",
      ),
      asText(ld?.datePublished),
      asText(ld?.uploadDate),
      one("dc.date", "dcterms.issued", "dc.date.issued", "article:published_time", "date"),
    ]
      .map(parseDate)
      .find(Boolean),
    "container-title": cleanMarkup(
      journal ?? conference ?? bookTitle ?? (type === "webpage" || type === "article-newspaper" ? site : ""),
    ),
    "container-title-short": cleanMarkup(one("citation_journal_abbrev")),
    volume: one("citation_volume", "prism.volume", "bepress_citation_volume"),
    issue: one("citation_issue", "prism.number", "bepress_citation_issue"),
    page: !hasPages({ type }) ? undefined : first && last && first !== last ? `${first}-${last}` : first,
    publisher:
      thesis ?? report ?? one("citation_publisher", "dc.publisher") ?? (type === "webpage" ? undefined : publisher),
    genre: video ? "Video" : undefined,
    number: one("citation_technical_report_number"),
    ISSN: one("citation_issn", "prism.issn"),
    ISBN: ids.isbn,
    DOI: ids.doi,
    PMID: ids.pmid,
    PMCID: ids.pmcid,
    abstract: cleanMarkup(one("citation_abstract", "dc.description", "dcterms.abstract")).replace(
      /^abstract:?\s+/i,
      "",
    ),
    keyword: all("citation_keywords", "keywords").join(", "),
    language: one("citation_language", "dc.language") ?? (raw.lang || undefined),
    URL: bestUrl(raw),
  });
  Object.assign(item, siteDetails(raw, item, ld, ids, one("dcterms.modified")));
  return { ids: clean(ids), item: clean(item), scholarly: Boolean(scholarly) };
}

const tight = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The authors from the best source. Some sites name themselves in one place and the person in another. */
function authors(all: ReadMeta, ld: Structured | undefined, site: (string | undefined)[]): Name[] {
  const names = all(
    "citation_author",
    "bepress_citation_author",
    "citation_authors",
    "dc.creator",
    "eprints.creators_name",
  );
  const structured = [ld?.author ?? ld?.creator].flat().flatMap((a) => {
    if (typeof a === "string") return parseByline(a);
    const [family, given, name] = [prop(a, "familyName"), prop(a, "givenName"), prop(a, "name")].map(asText);
    if (family && given) return person(family, given);
    return typeNames(a).some((t) => t.includes("Organization")) ? institution(name) : parseByline(name);
  });
  const lists = [
    names.length === 1 ? parseNames(names[0]) : names.map(parseName),
    structured,
    all("author", "article:author").flatMap(parseByline),
  ]
    .map((list) => list.filter(Boolean))
    .filter((list) => list.length);
  const full = NAME_STYLES["First Last"];
  const isSite = (list: Name[]) => list.length === 1 && site.some((s) => s && tight(s) === tight(full(list[0]!)));
  const list = lists.find((l) => !isSite(l)) ?? lists[0] ?? [];
  // "BBC News" is no person, but a blog often has the name of the one who writes it.
  const outlet =
    /(?:^|\s)(?:\p{Ll}+|\p{Lu}{2,}|News|Online|Daily|Times|Post|Journal|Magazine|Blog|Media|Today|Review|Radio|TV)$/u;
  return isSite(list) &&
    isPerson(list[0]!) &&
    full(list[0])
      .split(" ")
      .some((word) => outlet.test(word))
    ? [{ literal: full(list[0]) }]
    : fixCapitals(list);
}

/** IEEE Xplore describes a paper in a script instead of in metadata tags. Translate it into those tags. */
function ieeeMetas(raw: PageData): PageData["metas"] {
  if (!raw.ieee) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw.ieee);
  } catch {
    return [];
  }
  // The site can move to another paper without loading a new page, and then this describes the old one.
  const shown = /\/document\/(\d+)/.exec(raw.url)?.[1];
  if (!isObject(data) || (shown && shown !== asText(data.articleNumber))) return [];
  const container =
    data.isJournal === true
      ? "citation_journal_title"
      : data.isConference === true
        ? "citation_conference_title"
        : "citation_inbook_title";
  const tags: [string, unknown][] = [
    ["citation_title", data.title],
    ["citation_doi", data.doi],
    ...[data.authors].flat().map((a): [string, unknown] => {
      const [family, given] = [asText(prop(a, "lastName")), asText(prop(a, "firstName"))];
      return ["citation_author", family && given ? `${family}, ${given}` : prop(a, "name")];
    }),
    // A standard is not part of anything.
    ...(data.isStandard === true ? [] : [[container, data.publicationTitle] as [string, unknown]]),
    ["citation_date", data.publicationYear],
    ["citation_volume", data.volume],
    ["citation_issue", data.issue],
    ["citation_firstpage", data.startPage],
    ["citation_lastpage", data.endPage],
    ["citation_publisher", data.publisher],
  ];
  return tags.flatMap(([name, value]) => {
    const content = asText(value);
    return content ? [[name, content] as [string, string]] : [];
  });
}

const prop = (v: unknown, name: string) => (isObject(v) ? v[name] : undefined);

/** The text in a value that may be a list, or an object such as { "@value": "..." } or { name: "..." }. */
function asText(value: unknown): string | undefined {
  let v = value;
  // Sites nest these once or twice. Without a limit, a page could nest them until we run out of memory.
  for (let depth = 0; depth < 5 && isObject(v); depth++) v = Array.isArray(v) ? v[0] : (v["@value"] ?? v.name);
  return text(v);
}

/** Types are written as "Article" or "https://schema.org/Article". */
const typeNames = (node: unknown) =>
  [prop(node, "@type")]
    .flat()
    .map(asText)
    .filter(Boolean)
    .map((t) => t.replace(/^.*[/#]/, ""));

function findStructured(blocks: string[], wanted = ARTICLE_TYPES) {
  const found: Structured[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 4 || !isObject(node)) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, depth + 1);
      return;
    }
    if (typeNames(node).some((t) => wanted.test(t))) found.push(node);
    visit(node["@graph"], depth + 1);
    visit(node.mainEntity, depth + 1);
  };
  for (const block of blocks) {
    try {
      visit(JSON.parse(block.trim().replace(/;$/, "")), 0);
    } catch {
      // Broken structured data is common. The other sources still work.
    }
  }
  return found[0];
}

function structuredDoi(ld: Structured | undefined) {
  if (!ld) return undefined;
  const values = [ld.identifier, ld.sameAs, ld["@id"]]
    .flat()
    .map((v) => asText(isObject(v) ? (v.value ?? v["@id"]) : v));
  return values.map(cleanDoi).find(Boolean);
}

const STRUCTURED_TYPES: Record<string, WorkType> = {
  Report: "report",
  Thesis: "thesis",
  Dataset: "dataset",
  Book: "book",
  Chapter: "chapter",
  SoftwareSourceCode: "software",
  SoftwareApplication: "software",
};

function structuredType(ld: Structured | undefined): WorkType | undefined {
  const type = typeNames(ld).join(" ");
  if (/News/.test(type)) return "article-newspaper";
  if (/Scholarly|Medical/.test(type)) return "article";
  if (/Blog|Article/.test(type)) return "webpage";
  return STRUCTURED_TYPES[type];
}

const hostName = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Structured data can hold a description instead of the title, so prefer what the page shows. */
function webTitle(raw: PageData, candidates: (string | undefined)[]) {
  const shown = [raw.title, raw.heading].map(squash);
  // "<article> HTML element" is about a tag. It is not marked up with one.
  const literal = (t: string) => /<[a-z]/i.test(t) && !/<\/|<br\b/i.test(t) && shown.some((s) => s.includes(t));
  const titles = candidates
    .map(squash)
    .map((t) => (literal(t) ? t : cleanMarkup(t)))
    .filter(Boolean);
  const title =
    titles.find((t) => shown.some((s) => similarity(t, s) >= 0.6)) ??
    titles[0] ??
    (squash(raw.heading) || squash(raw.title));
  // "Ada Lovelace | Biography, Computer, & Facts" has words for search engines after the title.
  const heading = squash(raw.heading);
  return heading && title.startsWith(`${heading} | `) ? heading : title;
}

/** "Some post | Example Blog" -> "Some post" and "Example Blog", when that is the name of the site. */
function splitSite(title: string, site: string): { title: string; site?: string } {
  const m = /^(.*\S)\s+[|\u2013\u2014-]\s+([^|\u2013\u2014]+)$/.exec(title);
  if (!m || !site) return { title };
  const [end, name, first] = [m[2]!, site, site.split(".")[0]!].map(tight) as [string, string, string];
  const same = first && (end.includes(first) || (end.length > 2 && name.includes(end)));
  return same ? { title: m[1]!, site: m[2]! } : { title };
}

/** What a few very common sites leave out of their metadata or get wrong. */
function siteDetails(
  raw: PageData,
  item: Reference,
  ld: Structured | undefined,
  ids: Ids,
  modified: string | undefined,
): Partial<Reference> {
  const { hostname, pathname, search } = URL.canParse(raw.url)
    ? new URL(raw.url)
    : { hostname: "", pathname: "", search: "" };
  if (/(?:^|\.)arxiv\.org$/.test(hostname) && ids.arxiv) {
    return {
      type: "article",
      "container-title": "arXiv",
      number: `arXiv:${ids.arxiv}`,
      genre: "preprint",
      publisher: "arXiv",
      DOI: `10.48550/arXiv.${ids.arxiv}`,
    };
  }
  if (/\.wikipedia\.org$/.test(hostname)) {
    // Articles have no single author and keep changing, so cite the version that was read.
    const version = [raw.permalink, raw.url].find(
      (link) => link?.startsWith(`https://${hostname}/`) && /[?&]oldid=\d+/.test(link),
    );
    return {
      ...(version && { URL: version }),
      author: undefined,
      "container-title": "Wikipedia",
      issued: parseDate(asText(ld?.dateModified)) ?? item.issued,
    };
  }
  if (hostname === "plato.stanford.edu" && pathname.startsWith("/entries/")) {
    // Entries are revised for years, so cite the version that was read.
    return {
      type: "entry-encyclopedia",
      "container-title": "Stanford Encyclopedia of Philosophy",
      publisher: "Stanford University",
      issued: parseDate(modified) ?? item.issued,
    };
  }
  if (hostname === "www.britannica.com" && /^\/(?!story|list|news|quiz|video|procon)[\w-]+\/./.test(pathname)) {
    return {
      type: "entry-encyclopedia",
      "container-title": "Encyclopedia Britannica",
      issued: parseDate(asText(ld?.dateModified)) ?? item.issued,
    };
  }
  const watched = /^(?:www\.|m\.)?youtube\.com$/.test(hostname)
    ? (new URLSearchParams(search).get("v") ?? /^\/(?:shorts|live)\/([\w-]+)/.exec(pathname)?.[1])
    : undefined;
  if (watched) {
    // A click on another video changes the page but not its metadata, which still describes the first one.
    const current = asText(ld?.["@id"])?.endsWith(watched);
    return {
      type: "webpage",
      title: squash(raw.title)
        .replace(/^\(\d+\+?\) /, "")
        .replace(/ - YouTube$/, ""),
      author: raw.channel ? [{ literal: squash(raw.channel) }] : undefined,
      issued: current ? item.issued : undefined,
      "container-title": "YouTube",
      genre: "Video",
      URL: `https://www.youtube.com/watch?v=${watched}`,
    };
  }
  const repo = hostname === "github.com" && /^\/([\w.-]+)\/([\w.-]+)\/?$/.exec(pathname);
  if (repo && item.title?.startsWith(`GitHub - ${repo[1]}/${repo[2]}`)) {
    return {
      type: "software",
      title: repo[2],
      author: [{ literal: repo[1]! }],
      "container-title": undefined,
      publisher: "GitHub",
    };
  }
  return {};
}

/** The canonical address when it points at this page, not at the site's front page. */
function bestUrl(raw: PageData) {
  try {
    const page = new URL(raw.url);
    const canonical = new URL(raw.canonical);
    if (canonical.hostname === page.hostname && (canonical.pathname !== "/" || page.pathname === "/"))
      return canonical.href;
  } catch {
    // No canonical address.
  }
  try {
    const url = new URL(raw.url);
    for (const key of [...url.searchParams.keys()])
      if (/^(?:utm_|fbclid|gclid|mc_)/.test(key)) url.searchParams.delete(key);
    return url.href;
  } catch {
    return raw.url;
  }
}

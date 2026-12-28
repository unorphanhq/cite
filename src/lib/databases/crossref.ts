// Crossref: most journal articles, conference papers and books with a DOI.

import { dateParts } from "../dates.ts";
import { LookupError } from "../errors.ts";
import { getJson } from "../http.ts";
import { doiUrl } from "../ids.ts";
import { fixCapitals, institution, person } from "../names.ts";
import { clean } from "../reference.ts";
import { at, dictionary, list, object, type Reader, type Shape, text } from "../shape.ts";
import { cleanMarkup, similarity, squash, stripTags } from "../text.ts";
import type { Facts, FoundReference, LookupOptions, WorkType } from "../types.ts";

/** Crossref leaves out part of a date by sending null. */
const datePart: Reader<string | null> = (value) => (value === null ? null : text(value));
const crossrefDate = object({ "date-parts": list(list(datePart)) });
const crossrefName = object({ family: text, given: text, suffix: text, name: text });
const typed = object({ type: text, value: text });

export const crossrefWork = object({
  type: text,
  subtype: text,
  title: list(text),
  subtitle: list(text),
  author: list(crossrefName),
  editor: list(crossrefName),
  "container-title": list(text),
  "short-container-title": list(text),
  "group-title": text,
  "published-print": crossrefDate,
  "published-online": crossrefDate,
  published: crossrefDate,
  posted: crossrefDate,
  issued: crossrefDate,
  "journal-issue": object({ issue: text, "published-print": crossrefDate }),
  volume: text,
  issue: text,
  page: text,
  "article-number": text,
  "edition-number": text,
  publisher: text,
  "publisher-location": text,
  institution: list(object({ name: text, place: list(text) })),
  degree: list(text),
  event: object({ name: text, location: text }),
  DOI: text,
  URL: text,
  ISSN: list(text),
  ISBN: list(text),
  "issn-type": list(typed),
  "isbn-type": list(typed),
  abstract: text,
  language: text,
  "updated-by": list(typed),
  /** Where the DOI leads. */
  resource: object({ primary: object({ URL: text }) }),
  relation: dictionary(list(object({ id: text, "id-type": text }))),
});
export type CrossrefWork = Shape<typeof crossrefWork>;
export type CrossrefName = Shape<typeof crossrefName>;

export async function crossref(doi: string, options: LookupOptions) {
  return fromCrossref(
    await getJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, at("message", crossrefWork), options),
    options,
  );
}

const crossrefList = at("message", at("items", list(crossrefWork)));

export async function byPii(pii: string, options: LookupOptions) {
  const [only, ...others] = await getJson(
    `https://api.crossref.org/works?filter=alternative-id:${encodeURIComponent(pii)}&rows=2`,
    crossrefList,
    options,
  );
  if (!only || others.length)
    throw new LookupError("not-found", "Crossref has no single match for this article number.");
  return fromCrossref(only, options);
}

/** Works whose title matches, best first. The caller must let the user choose. */
export async function searchTitle(title: string, options: LookupOptions = {}): Promise<FoundReference[]> {
  const query = squash(stripTags(title)).slice(0, 300);
  // query.bibliographic, meant for whole references, misses well-known papers when given only their title.
  const records = await getJson(
    `https://api.crossref.org/works?query.title=${encodeURIComponent(query)}&rows=8`,
    crossrefList,
    {
      ...options,
      timeout: 30000, // On a slow day Crossref needs more than ten seconds to search, though it finds a DOI at once.
    },
  );
  return (
    records
      .map((record) => fromCrossref(record, options))
      .filter((item) => item.title)
      // Prefer the exact title over a longer one that contains it ("...: A Survey").
      .map((item) => ({
        item,
        score: similarity(query, item.title) - Math.abs(query.length - stripTags(item.title).length) / 1000,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ item }) => item)
  );
}

const CROSSREF_TYPES: Record<string, WorkType> = {
  "journal-article": "article-journal",
  "proceedings-article": "paper-conference",
  "book-chapter": "chapter",
  "book-section": "chapter",
  "book-part": "chapter",
  "reference-entry": "entry-encyclopedia",
  book: "book",
  monograph: "book",
  "edited-book": "book",
  "reference-book": "book",
  proceedings: "book",
  "posted-content": "article",
  report: "report",
  "report-component": "report",
  dissertation: "thesis",
  dataset: "dataset",
  standard: "standard",
  "peer-review": "review",
};

/** Preprint servers whose records do not say which server it is. */
const PREPRINT_SERVERS: Record<string, string> = {
  "preprints.org": "Preprints.org",
  "chemrxiv.org": "ChemRxiv",
  "eartharxiv.org": "EarthArXiv",
  "engrxiv.org": "engrXiv",
  "techrxiv.org": "TechRxiv",
  "authorea.com": "Authorea",
  "essopenarchive.org": "ESS Open Archive",
  "preprints.scielo.org": "SciELO Preprints",
  "preprints.jmir.org": "JMIR Preprints",
};

function preprintServer(m: CrossrefWork) {
  const address = m.resource?.primary?.URL ?? "";
  const host = URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, "") : "";
  // On these sites the group is the server. Elsewhere it is a subject, such as "Immunology".
  const group = ["osf.io", "psyarxiv.org", "ssrn.com"].includes(host) ? m["group-title"] : undefined;
  return cleanMarkup(PREPRINT_SERVERS[host] ?? m.institution?.[0]?.name ?? group);
}

export function fromCrossref(m: CrossrefWork, { dateBasis = "print" }: LookupOptions = {}): FoundReference {
  const type = CROSSREF_TYPES[m.type ?? ""] ?? "document";
  const containers = (m["container-title"] ?? []).map(cleanMarkup);
  // A chapter in a book series lists the series first and the book last.
  const container = type === "chapter" || type === "paper-conference" ? containers.at(-1) : containers[0];
  const short = cleanMarkup(m["short-container-title"]?.[0]);
  let title = cleanMarkup(m.title?.[0]);
  const subtitle = cleanMarkup(m.subtitle?.[0]);
  if (title && subtitle && !title.toLowerCase().includes(subtitle.toLowerCase()))
    title = `${title.replace(/:$/, "")}: ${subtitle}`;
  // Some publishers end their titles with a period. "U.S." and "..." keep theirs.
  title = title.replace(/([\p{L}\p{N}]{3})\.$/u, "$1");
  const names = (list: CrossrefName[] | undefined) =>
    fixCapitals(
      (list ?? [])
        .map((n) =>
          n.family
            ? person(cleanMarkup(n.family), cleanMarkup(n.given), n.suffix)
            : institution(cleanMarkup(n.name ?? n.given)),
        )
        .filter(Boolean),
    );

  const print = m["published-print"] ?? m["journal-issue"]?.["published-print"];
  const online = m["published-online"] ?? m.posted;
  const issued = (dateBasis === "online" ? (online ?? print) : (print ?? online)) ?? m.published ?? m.issued;
  const [year, month, day] = issued?.["date-parts"]?.[0] ?? [];
  const number = m["article-number"] ?? (/^e?\d{5,}$/i.test(m.page ?? "") ? m.page : undefined);
  const updates = m["updated-by"] ?? [];

  return clean<FoundReference>({
    type,
    title,
    author: names(m.author),
    // Journals credit the academic editor of each article. Citations do not.
    editor: type === "article-journal" ? undefined : names(m.editor),
    issued: year ? dateParts(year, month, day) : undefined,
    "container-title": type === "article" ? preprintServer(m) : container,
    "container-title-short": short && short !== container ? short : undefined,
    "collection-title": containers.length > 1 && container !== containers[0] ? containers[0] : undefined,
    "event-title": m.event?.name,
    "event-place": m.event?.location,
    volume: m.volume,
    issue: m.issue ?? m["journal-issue"]?.issue,
    page: number ? undefined : m.page,
    number,
    edition: m["edition-number"],
    publisher: type === "thesis" ? (m.institution?.[0]?.name ?? m.publisher) : cleanMarkup(m.publisher),
    "publisher-place": m["publisher-location"] ?? m.institution?.[0]?.place?.[0],
    genre: type === "thesis" ? m.degree?.[0] : type === "article" ? m.subtype : undefined,
    DOI: m.DOI?.toLowerCase(),
    URL: m.DOI ? doiUrl(m.DOI.toLowerCase()) : m.URL,
    ISSN: m["issn-type"]?.find((i) => i.type === "print")?.value ?? m.ISSN?.[0],
    ISBN: m["isbn-type"]?.find((i) => i.type === "print")?.value ?? m.ISBN?.[0],
    abstract: cleanMarkup(m.abstract).replace(/^abstract:?\s+/i, ""),
    language: m.language,
    _: clean<Facts>({
      source: "Crossref",
      retracted:
        updates.some((u) => /^(?:retraction|withdrawal|removal)$/.test(u.type ?? "")) ||
        /^(?:retracted|withdrawn)\b/i.test(title) ||
        undefined,
      concern: updates.some((u) => u.type === "expression_of_concern") || undefined,
      corrected: updates.some((u) => /^(?:correction|corrigendum|erratum)$/.test(u.type ?? "")) || undefined,
      published: m.relation?.["is-preprint-of"]?.find((r) => r["id-type"] === "doi")?.id,
    }),
  });
}

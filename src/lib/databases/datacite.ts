// DataCite: datasets, software and preprints, such as those on Zenodo and arXiv.

import { dateParts, parseDate } from "../dates.ts";
import { getJson } from "../http.ts";
import { cleanDoi, doiUrl } from "../ids.ts";
import { fixCapitals, institution, parseName, person } from "../names.ts";
import { clean } from "../reference.ts";
import { at, list, object, type Shape, text } from "../shape.ts";
import { cleanMarkup } from "../text.ts";
import type { Facts, FoundReference, LookupOptions, WorkType } from "../types.ts";

export const dataciteWork = object({
  doi: text,
  types: object({ resourceTypeGeneral: text, citeproc: text }),
  titles: list(object({ title: text, titleType: text })),
  creators: list(object({ name: text, nameType: text, familyName: text, givenName: text })),
  dates: list(object({ date: text, dateType: text })),
  publicationYear: text,
  /** A name, or an object that holds it. */
  publisher: (value) => text(value) ?? object({ name: text })(value)?.name,
  container: object({ title: text, volume: text, issue: text, firstPage: text, lastPage: text }),
  version: text,
  language: text,
  descriptions: list(object({ description: text, descriptionType: text })),
  relatedIdentifiers: list(object({ relatedIdentifier: text, relatedIdentifierType: text, relationType: text })),
});
export type DataciteWork = Shape<typeof dataciteWork>;

const DATACITE_TYPES: Record<string, WorkType> = {
  Dataset: "dataset",
  Software: "software",
  ComputationalNotebook: "software",
  Preprint: "article",
  JournalArticle: "article-journal",
  ConferencePaper: "paper-conference",
  Book: "book",
  BookChapter: "chapter",
  Dissertation: "thesis",
  Report: "report",
  Standard: "standard",
};

export async function datacite(doi: string, options: LookupOptions) {
  return fromDatacite(
    await getJson(
      `https://api.datacite.org/dois/${encodeURIComponent(doi)}`,
      at("data", at("attributes", dataciteWork)),
      options,
    ),
  );
}

export function fromDatacite(a: DataciteWork): FoundReference {
  const arxiv = /^10\.48550\/arxiv\.(.+)$/i.exec(a.doi ?? "")?.[1];
  const general = a.types?.resourceTypeGeneral;
  const type = arxiv
    ? "article"
    : (DATACITE_TYPES[general ?? ""] ??
      (a.types?.citeproc === "article-journal" ? "article-journal" : general === "Text" ? "article" : "document"));
  const day = (kind: string) =>
    a.dates
      ?.filter((d) => d.dateType === kind)
      .map((d) => d.date)
      .sort()[0];
  const full = parseDate((arxiv ? day("Submitted") : undefined) ?? day("Issued") ?? day("Available"));
  // The publication year is the citable one. Use a fuller date only when it agrees.
  const year = Number(a.publicationYear) || undefined;
  const issued = full && (!year || full["date-parts"][0][0] === year) ? full : year ? dateParts(year) : undefined;
  const related = a.relatedIdentifiers?.find(
    (r) =>
      r.relationType === "IsVersionOf" &&
      r.relatedIdentifierType === "DOI" &&
      !/arxiv|zenodo/i.test(r.relatedIdentifier ?? ""),
  );
  return clean<FoundReference>({
    type,
    title: cleanMarkup(a.titles?.find((t) => !t.titleType)?.title ?? a.titles?.[0]?.title),
    author: fixCapitals(
      (a.creators ?? [])
        .map((c) =>
          c.nameType !== "Organizational" && c.familyName && c.givenName
            ? person(cleanMarkup(c.familyName), cleanMarkup(c.givenName))
            : c.nameType !== "Organizational" && /^[^,]+,[^,]+$/.test(c.name ?? "")
              ? parseName(c.name)
              : institution(cleanMarkup(c.name)),
        )
        .filter(Boolean),
    ),
    issued,
    "container-title": a.container?.title ?? (arxiv ? "arXiv" : undefined),
    volume: a.container?.volume,
    issue: a.container?.issue,
    page: a.container?.firstPage ? [a.container.firstPage, a.container.lastPage].filter(Boolean).join("-") : undefined,
    number: arxiv ? `arXiv:${arxiv}` : undefined,
    version: arxiv ? undefined : a.version || undefined,
    publisher: a.publisher,
    genre: arxiv ? "preprint" : undefined,
    DOI: arxiv ? `10.48550/arXiv.${arxiv}` : a.doi?.toLowerCase(),
    URL: arxiv ? `https://arxiv.org/abs/${arxiv}` : a.doi && doiUrl(a.doi.toLowerCase()),
    abstract: cleanMarkup(a.descriptions?.find((d) => d.descriptionType === "Abstract")?.description),
    language: a.language || undefined,
    _: clean<Facts>({ source: "DataCite", published: cleanDoi(related?.relatedIdentifier) ?? undefined }),
  });
}

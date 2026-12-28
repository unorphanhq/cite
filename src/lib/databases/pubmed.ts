// PubMed and PubMed Central: medicine and the life sciences.

import { parseDate } from "../dates.ts";
import { LookupError } from "../errors.ts";
import { getJson } from "../http.ts";
import { doiUrl } from "../ids.ts";
import { institution, person } from "../names.ts";
import { clean } from "../reference.ts";
import { dictionary, list, object, type Shape, text } from "../shape.ts";
import { cleanMarkup } from "../text.ts";
import type { Facts, FoundReference, LookupOptions } from "../types.ts";
import { byDoi } from "./doi.ts";

export const pubmedRecord = object({
  error: text,
  title: text,
  authors: list(object({ name: text, authtype: text })),
  articleids: list(object({ idtype: text, value: text })),
  pubdate: text,
  epubdate: text,
  fulljournalname: text,
  source: text,
  volume: text,
  issue: text,
  pages: text,
  issn: text,
  essn: text,
  pubtype: list(text),
});
export type PubmedRecord = Shape<typeof pubmedRecord>;

export async function pubmed(db: "pubmed" | "pmc", id: string, options: LookupOptions): Promise<FoundReference> {
  // PubMed leaves out the result when it does not accept the number.
  const { result } = await getJson(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=${db}&id=${encodeURIComponent(id)}&retmode=json`,
    object({ result: dictionary(pubmedRecord) }),
    options,
  );
  const record = result?.[id];
  if (!record || record.error) throw new LookupError("not-found", "PubMed has no record of this work.");
  const own = fromPubmed(record);
  if (!own.DOI) return own;
  try {
    const full = await byDoi(own.DOI, options);
    return clean<FoundReference>({
      ...full,
      PMID: own.PMID,
      PMCID: own.PMCID,
      "container-title-short": full["container-title-short"] ?? own["container-title-short"],
      // Either database may be the first to know.
      _: clean({ ...full._, retracted: full._.retracted ?? own._.retracted }),
    });
  } catch {
    return own;
  }
}

export function fromPubmed(r: PubmedRecord): FoundReference {
  const id = (...types: string[]) => r.articleids?.find((a) => types.includes(a.idtype ?? ""))?.value;
  const doi = id("doi");
  // PubMed prints page ranges in full ("252-260") or shortened ("252-60").
  const pages = /^(\d+)-(\d+)$/.exec(r.pages ?? "");
  const [, start = "", end = ""] = pages ?? [];
  const page = end.length < start.length ? `${start}-${start.slice(0, start.length - end.length)}${end}` : r.pages;
  const pmid = id("pubmed", "pmid");
  return clean<FoundReference>({
    type: "article-journal",
    title: cleanMarkup(r.title)
      .replace(/^\[(.+)\]\.?$/, "$1")
      .replace(/\.$/, ""),
    author: (r.authors ?? [])
      .filter((a) => a.authtype === "Author" || a.authtype === "CollectiveName")
      .map((a) => {
        const m = /^(.+) ([A-Z]{1,4})(?: (Jr|Sr|2nd|3rd))?$/.exec(a.name ?? "");
        return m && a.authtype === "Author" ? person(m[1], [...m[2]!].join(". ") + ".", m[3]) : institution(a.name);
      })
      .filter(Boolean),
    issued: parseDate(r.pubdate) ?? parseDate(r.epubdate),
    "container-title": cleanMarkup(r.fulljournalname),
    "container-title-short": r.source,
    volume: r.volume,
    issue: r.issue,
    page,
    ISSN: r.issn || r.essn,
    DOI: doi?.toLowerCase(),
    PMID: pmid,
    PMCID: id("pmc", "pmcid")?.match(/PMC\d+/)?.[0],
    URL: doi ? doiUrl(doi.toLowerCase()) : `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    _: clean<Facts>({ source: "PubMed", retracted: r.pubtype?.includes("Retracted Publication") || undefined }),
  });
}

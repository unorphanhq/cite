// Find and clean the identifiers that let us look a work up in a database.

import type { Textish } from "./text.ts";
import type { Identifier, IdKind, Ids } from "./types.ts";

const DOI = /\b10\.\d{4,9}\/[^\s"'<>{}|\\^`]+/i;

// Old Wiley DOIs contain < and >: 10.1002/(SICI)1097-0258(19980815)17:15<1661::AID-SIM968>3.0.CO;2-2
const SICI = /\b10\.\d{4,9}\/\(sici\)[^\s"']+/i;

// Publishers append these to the DOI in their page and PDF addresses.
const URL_TAIL =
  /(?:\/(?:full|abstract|abs|pdf|epdf|pdfdirect|meta|html|summary|references|figures|fulltext|full-text|download|epub|tables|suppl_file)(?:\/.*)?|\.full(?:\.pdf)?(?:\+html)?|\.full-text|\.pdf|\.html?|\.short|\.abstract)$/i;

/** Trim punctuation that belongs to the sentence around a DOI, not to the DOI. */
export function cleanDoi(value: Textish): string | null {
  const text = String(value ?? "");
  const match = SICI.exec(text) ?? DOI.exec(text);
  if (!match) return null;
  let doi = match[0];
  for (;;) {
    const last = doi.at(-1) ?? "";
    const unbalanced =
      (last === ")" && count(doi, ")") > count(doi, "(")) || (last === "]" && count(doi, "]") > count(doi, "["));
    if (!/[.,;:!?*"'”’]/.test(last) && !unbalanced) break;
    doi = doi.slice(0, -1);
  }
  // DataCite registers arXiv papers without a version.
  return doi.toLowerCase().replace(/^(10\.48550\/arxiv\..+?)v\d+$/, "$1");
}

/** A DOI someone typed or pasted, also as a link. Text without a DOI stays as it is. */
export const typedDoi = (value: string) => doiFromUrl(value) ?? cleanDoi(value) ?? value;

/** The link for a DOI. Old DOIs contain characters such as < and # that would break an address. */
export const doiUrl = (doi: string) => "https://doi.org/" + encodeURI(doi).replace(/[?#]/g, encodeURIComponent);

const count = (text: string, char: string) => text.split(char).length - 1;

/** A DOI inside a web address, without the publisher's own path parts. */
export function doiFromUrl(url: string | null | undefined): string | null {
  let text = String(url ?? "");
  try {
    const u = new URL(text);
    // Some sites carry the DOI in a query parameter (?doi=, ?id=); the path wins.
    const fromPath = DOI.test(safeDecode(u.pathname)) ? safeDecode(u.pathname) : null;
    text = fromPath ?? [...u.searchParams.values()].find((v) => DOI.test(v)) ?? "";
  } catch {
    return null;
  }
  const match = SICI.exec(text) ?? DOI.exec(text);
  if (!match) return null;
  let doi = match[0];
  for (let previous: string | undefined; previous !== doi;) {
    previous = doi;
    doi = doi.replace(/\/$/, "").replace(URL_TAIL, "");
  }
  // bioRxiv and medRxiv add a version: 10.1101/2020.03.22.002386v3
  if (/^10\.(?:1101|64898)\//.test(doi)) doi = doi.replace(/v\d+$/, "");
  return cleanDoi(doi);
}

function safeDecode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const ARXIV = String.raw`(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?`;

/** An arXiv ID without its version, from an address, "arXiv:..." text or a bare ID. */
export function cleanArxiv(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  const match =
    new RegExp(String.raw`arxiv\.org\/(?:abs|pdf|html|format)\/(${ARXIV})`, "i").exec(text) ??
    new RegExp(String.raw`arxiv[:.\s]\s*(${ARXIV})`, "i").exec(text) ??
    new RegExp(`^(${ARXIV})$`, "i").exec(text);
  return match?.[1]?.replace(/v\d+$/, "") ?? null;
}

/** ISBN-13 for a valid ISBN-10 or ISBN-13, otherwise null. */
export function cleanIsbn(value: Textish): string | null {
  const text = String(value ?? "")
    .replace(/[\s\u2010-\u2015-]/g, "")
    .toUpperCase();
  if (/^\d{9}[\dX]$/.test(text)) {
    const sum = [...text].reduce((s, c, i) => s + (c === "X" ? 10 : +c) * (10 - i), 0);
    if (sum % 11 !== 0) return null;
    const body = "978" + text.slice(0, 9);
    return body + isbn13Check(body);
  }
  if (/^97[89]\d{10}$/.test(text) && isbn13Check(text.slice(0, 12)) === text[12]) return text;
  return null;
}

function isbn13Check(body: string) {
  const sum = [...body].reduce((s, c, i) => s + +c * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

/** The database identifiers an address reveals by itself. This is all we have on a PDF. */
export function idsFromUrl(url: string | null | undefined): Ids {
  const ids: Ids = {};
  const text = String(url ?? "");
  let host: string;
  try {
    host = new URL(text).hostname;
  } catch {
    return ids;
  }
  const arxiv = /(^|\.)arxiv\.org$/.test(host) ? cleanArxiv(text) : null;
  if (arxiv) ids.arxiv = arxiv;
  const pmid = /pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/.exec(text) ?? /ncbi\.nlm\.nih\.gov\/pubmed\/(\d+)/.exec(text);
  if (pmid) ids.pmid = pmid[1];
  const pmcid =
    /(?:ncbi\.nlm\.nih\.gov\/(?:pmc\/)?articles|europepmc\.org\/(?:article\/PMC|articles))\/(?:PMC)?(\d+)/i.exec(text);
  if (pmcid?.[1]) ids.pmcid = "PMC" + pmcid[1];
  const pii = /(?:sciencedirect|cell|thelancet)\.com\/.*?\b(?:PII)?(S\d{4}-?\d{3}[\dX]\(?\d{2}\)?\d{5}-?[\dX])/i.exec(
    safeDecode(text),
  );
  if (pii?.[1]) ids.pii = pii[1].replace(/[-()]/g, "").toUpperCase();
  // Nature uses the end of the DOI as the address, also for its PDFs.
  const nature =
    /(?:^|\.)nature\.com$/.test(host) &&
    /\/articles\/([sd]\d{5}-\d{3}-\d{4,5}-\w|[a-z]+\d+)(?:_reference)?(?:\.pdf)?\/?$/i.exec(new URL(text).pathname);
  const rfc =
    /(?:^|\.)(?:ietf|rfc-editor)\.org$/.test(host) &&
    /\/rfc0*(\d{1,5})(?:\.\w+)*\/?$/i.exec(new URL(text).pathname)?.[1];
  const doi = doiFromUrl(text);
  if (doi) ids.doi = doi;
  else if (nature && nature[1]) ids.doi = `10.1038/${nature[1].toLowerCase()}`;
  else if (rfc) ids.doi = `10.17487/rfc${rfc}`;
  return ids;
}

/** Every identifier in pasted text, in order: one per line, a list, or a whole paragraph. */
export function parseIdentifiers(text: string | null | undefined): Identifier[] {
  const found: Identifier[] = [];
  const add = (kind: IdKind, value: string | null | undefined) => {
    if (value && !found.some((f) => f.kind === kind && f.value === value)) found.push({ kind, value });
  };
  for (const token of String(text ?? "").split(/\s+|[,;](?=\s|$)/)) {
    if (!token) continue;
    if (/^https?:/i.test(token)) {
      const ids = idsFromUrl(token);
      const kind = (["arxiv", "doi", "pmid", "pmcid", "pii"] as const).find((k) => ids[k]);
      if (kind) add(kind, ids[kind]);
      continue;
    }
    const doi = cleanDoi(token);
    if (doi) {
      add("doi", doi);
      continue;
    }
    const arxiv = /^(?:arxiv:)?\d{4}\.\d{4,5}(?:v\d+)?[.,)]?$/i.test(token)
      ? cleanArxiv(token.replace(/[.,)]$/, ""))
      : cleanArxiv(token);
    if (arxiv) {
      add("arxiv", arxiv);
      continue;
    }
    const pmcid = /^PMC\d+$/i.exec(token);
    if (pmcid) {
      add("pmcid", token.toUpperCase());
      continue;
    }
    const isbn = cleanIsbn(token.replace(/^isbn(?:-1[03])?:?/i, ""));
    if (isbn) add("isbn", isbn);
  }
  // These are only identifiers when labelled or alone, otherwise every number would match.
  for (const m of String(text ?? "").matchAll(/\bpmid:?\s*(\d{1,9})\b/gi)) add("pmid", m[1]);
  const alone = /^\s*(\d{6,8})\s*$/.exec(String(text ?? ""));
  if (alone && !found.length) add("pmid", alone[1]);
  // ISBNs are often printed with spaces.
  for (const m of String(text ?? "").matchAll(/\b97[89](?:[ -]?\d){10}\b/g)) add("isbn", cleanIsbn(m[0]));
  return found;
}

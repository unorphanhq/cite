// From any identifier to the database that knows it.

import type { FoundReference, Identifier, IdKind, LookupOptions } from "../types.ts";
import { byPii } from "./crossref.ts";
import { datacite } from "./datacite.ts";
import { byDoi } from "./doi.ts";
import { openLibrary } from "./open-library.ts";
import { pubmed } from "./pubmed.ts";

/** Look up one identifier. */
export async function lookup({ kind, value }: Identifier, options: LookupOptions = {}): Promise<FoundReference> {
  const key = `${kind}:${value}:${options.dateBasis ?? "print"}`;
  const saved = await options.cache?.get(key);
  if (saved) return saved;
  const item = await fetchRecord(kind, value, options);
  await options.cache?.set(key, item);
  return item;
}

async function fetchRecord(kind: IdKind, value: string, options: LookupOptions): Promise<FoundReference> {
  switch (kind) {
    case "doi":
      return byDoi(value, options);
    case "arxiv":
      return datacite(`10.48550/arxiv.${value}`, options);
    case "pmid":
      return pubmed("pubmed", value, options);
    case "pmcid":
      return pubmed("pmc", value.replace(/^PMC/i, ""), options);
    case "pii":
      return byPii(value, options);
    case "isbn":
      return openLibrary(value, options);
  }
}

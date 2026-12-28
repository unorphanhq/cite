// A DOI belongs to one of two registries, and does not say which.

import { codeOf, LookupError } from "../errors.ts";
import type { FoundReference, LookupOptions } from "../types.ts";
import { crossref } from "./crossref.ts";
import { datacite } from "./datacite.ts";

export async function byDoi(doi: string, options: LookupOptions): Promise<FoundReference> {
  // arXiv, Zenodo, figshare, Dryad: registered with DataCite, so ask there first.
  const [first, second]: [typeof crossref, typeof crossref] = /^10\.(?:48550|5281|6084|5061|17632|7910)\//i.test(doi)
    ? [datacite, crossref]
    : [crossref, datacite];
  try {
    return await first(doi, options);
  } catch (error) {
    if (codeOf(error) !== "not-found") throw error;
  }
  try {
    return await second(doi, options);
  } catch (error) {
    if (codeOf(error) !== "not-found") throw error;
    throw new LookupError("not-found", "Crossref and DataCite have no record of this DOI.");
  }
}

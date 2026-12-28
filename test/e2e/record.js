// Saves the database answers the browser tests use: node test/e2e/record.js
import { writeFileSync } from "node:fs";

const doi = (value) => `https://api.crossref.org/works/${encodeURIComponent(value)}`;
const URLS = [
  ...[
    "10.1016/j.sna.2011.02.038",
    "10.1016/s0140-6736(97)11096-0",
    "10.1109/cvpr.2016.90",
    "10.1371/journal.pone.0185809",
    "10.17487/rfc9110",
  ].map(doi),
  "https://api.crossref.org/works?query.title=Deep%20residual%20learning%20for%20image%20recognition&rows=8",
  "https://api.datacite.org/dois/10.48550%2Farxiv.1706.03762",
];
const BULKY = new Set([
  "reference",
  "abstract",
  "license",
  "link",
  "assertion",
  "funder",
  "indexed",
  "affiliation",
  "descriptions",
  "xml",
  "viewsOverTime",
  "downloadsOverTime",
  "citationsOverTime",
  "relationships",
]);
const slim = (value) =>
  Array.isArray(value)
    ? value.map(slim)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => !BULKY.has(key))
            .map(([key, v]) => [key, slim(v)]),
        )
      : value;

const answers = {};
for (const url of URLS) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  answers[url] = slim(await response.json());
}
writeFileSync(new URL("../fixtures/answers.json", import.meta.url), JSON.stringify(answers, null, 1) + "\n");
console.log(`Saved ${URLS.length} answers.`);

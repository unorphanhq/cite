// Checks the real databases, to notice when one of them changes. Needs a connection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { write } from "../src/lib/formats/index.ts";
import { searchTitle } from "../src/lib/databases/crossref.ts";
import { lookup } from "../src/lib/databases/lookup.ts";

const CASES = [
  [
    { kind: "doi", value: "10.1016/j.sna.2011.02.038" },
    { "container-title": "Sensors and Actuators A: Physical", volume: "167", page: "171-187" },
  ],
  [{ kind: "pii", value: "S0924424711001105" }, { DOI: "10.1016/j.sna.2011.02.038" }],
  [
    { kind: "arxiv", value: "1706.03762" },
    { title: "Attention Is All You Need", DOI: "10.48550/arXiv.1706.03762" },
  ],
  [{ kind: "arxiv", value: "hep-th/9901001" }, { type: "article" }],
  [{ kind: "doi", value: "10.5281/zenodo.3509134" }, { type: "software" }],
  [
    { kind: "pmid", value: "33283989" },
    { volume: "384", PMID: "33283989" },
  ],
  [
    { kind: "pmcid", value: "PMC7095418" },
    { DOI: "10.1038/s41586-020-2012-7", PMCID: "PMC7095418" },
  ],
  [
    { kind: "isbn", value: "9780262035613" },
    { title: "Deep Learning", type: "book" },
  ],
  [
    { kind: "doi", value: "10.1002/(sici)1097-0258(19980815/30)17:15/16<1661::aid-sim968>3.0.co;2-2" },
    { type: "article-journal" },
  ],
];
for (const [identifier, expected] of CASES) {
  test(`${identifier.kind} ${identifier.value}`, async () => {
    const item = await lookup(identifier);
    for (const [key, value] of Object.entries(expected)) assert.equal(item[key], value, key);
    assert.ok(item.author?.length && item.issued);
    console.log(write([item], "apa").text.slice(0, 230));
  });
}
// The last three were missing from the results when we used Crossref's other search field.
const TITLES = [
  ["Deep residual learning for image recognition", "10.1109/cvpr.2016.90"],
  ["The FAIR Guiding Principles for scientific data management and stewardship", "10.1038/sdata.2016.18"],
  ["Highly accurate protein structure prediction with AlphaFold", "10.1038/s41586-021-03819-2"],
  ["array programming with numpy", "10.1038/s41586-020-2649-2"],
];
for (const [title, doi] of TITLES) {
  test(`title search: ${title}`, async () => assert.equal((await searchTitle(title))[0]?.DOI, doi));
}

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanArxiv,
  cleanDoi,
  cleanIsbn,
  doiFromUrl,
  doiUrl,
  idsFromUrl,
  parseIdentifiers,
  typedDoi,
} from "../../src/lib/ids.ts";

test("a DOI loses the punctuation around it but keeps its own", () => {
  assert.equal(cleanDoi("See https://doi.org/10.1016/j.sna.2011.02.038."), "10.1016/j.sna.2011.02.038");
  assert.equal(cleanDoi("(doi:10.1016/S0140-6736(97)11096-0)"), "10.1016/s0140-6736(97)11096-0");
  assert.equal(
    cleanDoi("10.1002/(SICI)1097-0258(19980815/30)17:15/16<1661::AID-SIM968>3.0.CO;2-2"),
    "10.1002/(sici)1097-0258(19980815/30)17:15/16<1661::aid-sim968>3.0.co;2-2",
  );
  assert.equal(cleanDoi("version 10.4 of 2020/21"), null);
});

test("publisher addresses give the DOI without the publisher's path", () => {
  const cases = {
    "https://www.biorxiv.org/content/10.1101/2020.03.22.002386v3.full.pdf": "10.1101/2020.03.22.002386",
    "https://onlinelibrary.wiley.com/doi/full/10.1002/anie.202000001": "10.1002/anie.202000001",
    "https://onlinelibrary.wiley.com/doi/10.1002/anie.202000001/abstract": "10.1002/anie.202000001",
    "https://iopscience.iop.org/article/10.1088/1742-6596/1000/1/012001/meta": "10.1088/1742-6596/1000/1/012001",
    "https://www.frontiersin.org/articles/10.3389/fpsyg.2020.00001/full": "10.3389/fpsyg.2020.00001",
    "https://www.frontiersin.org/articles/10.3389/fpsyg.2020.00001/pdf?download=true": "10.3389/fpsyg.2020.00001",
    "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0185809": "10.1371/journal.pone.0185809",
    "https://link.springer.com/content/pdf/10.1007%2F978-3-319-24574-4_28.pdf": "10.1007/978-3-319-24574-4_28",
    "https://dl.acm.org/doi/pdf/10.1145/3292500.3330701": "10.1145/3292500.3330701",
  };
  for (const [url, doi] of Object.entries(cases)) assert.equal(doiFromUrl(url), doi, url);
  assert.equal(doiFromUrl("https://example.com/10.5/thing"), null);
});

test("other identifiers are read from addresses", () => {
  assert.equal(idsFromUrl("https://arxiv.org/pdf/1706.03762v7").arxiv, "1706.03762");
  assert.equal(idsFromUrl("https://arxiv.org/abs/hep-th/9901001").arxiv, "hep-th/9901001");
  assert.equal(idsFromUrl("https://pubmed.ncbi.nlm.nih.gov/33283989/").pmid, "33283989");
  assert.equal(idsFromUrl("https://pmc.ncbi.nlm.nih.gov/articles/PMC7095418/").pmcid, "PMC7095418");
  assert.equal(
    idsFromUrl("https://www.sciencedirect.com/science/article/abs/pii/S0924424711001105?via%3Dihub").pii,
    "S0924424711001105",
  );
  assert.equal(
    idsFromUrl("https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(97)11096-0/fulltext").pii,
    "S0140673697110960",
  );
  assert.equal(idsFromUrl("https://www.nature.com/articles/s41586-020-2649-2.pdf").doi, "10.1038/s41586-020-2649-2");
  assert.equal(idsFromUrl("https://www.nature.com/articles/nature14539").doi, "10.1038/nature14539");
  assert.equal(idsFromUrl("https://www.nature.com/nature/articles").doi, undefined);
  assert.deepEqual(idsFromUrl("https://example.com/2017/06/post"), {});
  assert.deepEqual(idsFromUrl("not a url"), {});
});

test("arXiv IDs", () => {
  assert.equal(cleanArxiv("arXiv:1706.03762v5 [cs.CL]"), "1706.03762");
  assert.equal(cleanArxiv("math.GT/0309136"), "math.GT/0309136");
  assert.equal(cleanArxiv("1706"), null);
});

test("ISBNs must have a valid check digit", () => {
  assert.equal(cleanIsbn("0-262-03561-8"), "9780262035613");
  assert.equal(cleanIsbn("978-0-262-03561-3"), "9780262035613");
  assert.equal(cleanIsbn("978-0-262-03561-4"), null);
  assert.equal(cleanIsbn("080442957X"), "9780804429573");
});

test("pasted text can mix identifiers", () => {
  const text = `10.1109/CVPR.2016.90, arXiv:1706.03762
    https://pubmed.ncbi.nlm.nih.gov/33283989/ ; PMID: 32015507
    PMC7095418 ISBN 978 0 262 03561 3
    10.1109/cvpr.2016.90`;
  assert.deepEqual(
    parseIdentifiers(text)
      .map((i) => `${i.kind}:${i.value}`)
      .sort(),
    [
      "arxiv:1706.03762",
      "doi:10.1109/cvpr.2016.90",
      "isbn:9780262035613",
      "pmcid:PMC7095418",
      "pmid:32015507",
      "pmid:33283989",
    ],
  );
  assert.deepEqual(parseIdentifiers("33283989"), [{ kind: "pmid", value: "33283989" }]);
  assert.deepEqual(parseIdentifiers("Attention is all you need"), []);
  assert.deepEqual(parseIdentifiers("Global warming of 1.5 degrees, 2018 and 2019"), []);
});

test("old DOIs with < and > survive addresses in both directions", () => {
  const doi = "10.1002/(sici)1097-0258(19980815/30)17:15/16<1661::aid-sim968>3.0.co;2-2";
  assert.equal(
    doiFromUrl(
      "https://onlinelibrary.wiley.com/doi/abs/10.1002/(SICI)1097-0258(19980815/30)17:15/16%3C1661::AID-SIM968%3E3.0.CO;2-2",
    ),
    doi,
  );
  assert.equal(
    doiUrl(doi),
    "https://doi.org/10.1002/(sici)1097-0258(19980815/30)17:15/16%3C1661::aid-sim968%3E3.0.co;2-2",
  );
  assert.equal(doiFromUrl(doiUrl(doi)), doi);
});

test("an arXiv DOI loses its version", () => {
  assert.equal(cleanDoi("10.48550/arXiv.1706.03762v5"), "10.48550/arxiv.1706.03762");
});

test("a DOI typed into a form may be a link", () => {
  for (const typed of [
    "10.1000/XYZ",
    "https://doi.org/10.1000/xyz",
    "http://dx.doi.org/10.1000/xyz",
    "doi:10.1000/xyz",
    "DOI: 10.1000/xyz.",
    "https://journal.example/doi/full/10.1000/xyz",
  ])
    assert.equal(typedDoi(typed), "10.1000/xyz", typed);
  assert.equal(typedDoi("10.10"), "10.10", "half typed");
});

test("an RFC is found by its number, which its DOI writes without zeros", () => {
  for (const address of [
    "https://datatracker.ietf.org/doc/html/rfc7230",
    "https://datatracker.ietf.org/doc/rfc7230/",
    "https://datatracker.ietf.org/doc/html/rfc7230#section-3.1",
    "https://www.rfc-editor.org/rfc/rfc7230.html",
    "https://www.rfc-editor.org/rfc/rfc7230",
    "https://www.rfc-editor.org/info/rfc7230",
    "https://www.rfc-editor.org/rfc/pdfrfc/rfc7230.txt.pdf",
    "https://tools.ietf.org/html/rfc7230",
  ])
    assert.equal(idsFromUrl(address).doi, "10.17487/rfc7230", address);
  for (const address of ["https://www.rfc-editor.org/rfc/rfc791", "https://www.rfc-editor.org/rfc/rfc0791.txt"])
    assert.equal(idsFromUrl(address).doi, "10.17487/rfc791", address);
  for (const other of [
    "https://datatracker.ietf.org/doc/draft-ietf-httpbis-rfc7230bis/",
    "https://datatracker.ietf.org/doc/html/rfc7230-notes",
    "https://example.com/rfc7230",
  ])
    assert.equal(idsFromUrl(other).doi, undefined, other);
});

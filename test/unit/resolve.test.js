import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FORMATS, write } from "../../src/lib/formats/index.ts";
import { interpretPage } from "../../src/lib/page.ts";
import { resolveMany, resolvePage } from "../../src/lib/resolve.ts";
import { fromCrossref, searchTitle } from "../../src/lib/databases/crossref.ts";
import { lookup } from "../../src/lib/databases/lookup.ts";
import { getJson } from "../../src/lib/http.ts";

const records = JSON.parse(readFileSync(new URL("../fixtures/records.json", import.meta.url), "utf8"));
const page = (over) => ({
  url: "https://journal.example/a",
  canonical: "",
  title: "",
  heading: "",
  lang: "en",
  metas: [],
  jsonld: [],
  doiLinks: [],
  ...over,
});

const anything = (value) => value;

/** A stand-in for the network: { "part of an address": body or status }. */
function network(routes) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(decodeURIComponent(url));
    const [, answer] = Object.entries(routes).find(([part]) => decodeURIComponent(url).includes(part)) ?? [null, 404];
    const next = Array.isArray(answer) ? answer.shift() : answer;
    if (next === "offline") throw new TypeError("network");
    return typeof next === "number" ? new Response("", { status: next }) : Response.json(next);
  };
  return { fetch, calls, retryDelay: 1 };
}

test("a page's DOI is looked up and the page fills only the gaps", async () => {
  const net = network({ "crossref.org/works/10.1109/cvpr.2016.90": { message: records.resnet } });
  const { item, notices } = await resolvePage(
    page({
      metas: [
        ["citation_title", "Deep Residual Learning for Image Recognition"],
        ["citation_doi", "10.1109/CVPR.2016.90"],
        ["citation_abstract", "Deeper networks…"],
        ["citation_publisher", "Wrong"],
      ],
    }),
    { url: "https://journal.example/a" },
    net,
  );
  assert.equal(item.publisher, "IEEE");
  assert.equal(item.abstract, "Deeper networks…");
  assert.deepEqual(notices, []);
});

test("a record that is a different work is flagged", async () => {
  const net = network({ "10.1109/cvpr.2016.90": { message: records.resnet } });
  const { notices } = await resolvePage(
    page({
      title: "Baking bread at home",
      metas: [
        ["citation_title", "Baking bread at home"],
        ["citation_doi", "10.1109/cvpr.2016.90"],
      ],
    }),
    {},
    net,
  );
  assert.match(notices[0].text, /Check the title/);
});

test("a DOI link that belongs to another work is ignored", async () => {
  const net = network({ "10.1109/cvpr.2016.90": { message: records.resnet } });
  const { item } = await resolvePage(
    page({ metas: [["citation_title", "My notes on bread"]], doiLinks: ["https://doi.org/10.1109/cvpr.2016.90"] }),
    {},
    net,
  );
  assert.equal(item.title, "My notes on bread");
  assert.equal(item.DOI, undefined);
});

test("retractions are reported", async () => {
  const net = network({ crossref: { message: records.lancet } });
  const { notices } = await resolvePage(
    null,
    { url: "https://example.org/doi/pdf/10.1016/S0140-6736(97)11096-0" },
    net,
  );
  assert.equal(notices[0].level, "danger");
});

test("without a database the page still gives a reference, and says so", async () => {
  const metas = [
    ["citation_title", "A small study"],
    ["citation_author", "Lovelace, Ada"],
    ["citation_author", "Turing, Alan"],
    ["citation_doi", "10.9999/x"],
    ["citation_journal_title", "Notes"],
    ["citation_date", "2020/03/01"],
    ["citation_firstpage", "1"],
    ["citation_lastpage", "9"],
  ];
  const down = await resolvePage(page({ metas }), {}, network({ crossref: "offline" }));
  assert.equal(down.item.page, "1-9");
  assert.equal(down.item.author.length, 2);
  assert.match(down.notices[0].text, /Could not reach api\.crossref\.org/);
  const missing = await resolvePage(page({ metas }), {}, network({}));
  assert.match(missing.notices[0].text, /Not found in a public database/);
});

test("an arXiv PDF needs only its address", async () => {
  const net = network({ "datacite.org/dois/10.48550/arxiv.1706.03762": { data: { attributes: records.arxiv } } });
  const { item } = await resolvePage(null, { url: "https://arxiv.org/pdf/1706.03762v7" }, net);
  assert.equal(item.title, "Attention Is All You Need");
  assert.equal(item.DOI, "10.48550/arXiv.1706.03762");
});

test("a PDF with nothing to go on returns no item", async () => {
  assert.deepEqual(await resolvePage(null, { url: "https://example.com/paper.pdf" }, network({})), {
    item: null,
    notices: [],
  });
});

test("an ordinary web page becomes a web reference", () => {
  const { item } = interpretPage(
    page({
      url: "https://blog.example.com/post?utm_source=x",
      title: "How to cite | Example Blog",
      metas: [
        ["og:site_name", "Example Blog"],
        ["og:title", "How to cite"],
        ["author", "Grace Hopper"],
        ["article:published_time", "2024-05-06T10:00:00Z"],
      ],
    }),
  );
  assert.equal(item.type, "webpage");
  assert.equal(item.URL, "https://blog.example.com/post");
  assert.deepEqual(item.author, [{ family: "Hopper", given: "Grace" }]);
  assert.deepEqual(item.issued["date-parts"][0], [2024, 5, 6]);
});

test("structured data is read, and broken structured data is survived", () => {
  const { ids, item } = interpretPage(
    page({
      jsonld: [
        "{oops",
        JSON.stringify({
          "@graph": [
            {
              "@type": "ScholarlyArticle",
              headline: "T",
              author: [
                { "@type": "Person", name: "Ada Lovelace" },
                { "@type": "Organization", name: "CERN Lab" },
              ],
              sameAs: "https://doi.org/10.5555/abc",
            },
          ],
        }),
      ],
    }),
  );
  assert.equal(ids.doi, "10.5555/abc");
  assert.deepEqual(item.author, [{ family: "Lovelace", given: "Ada" }, { literal: "CERN Lab" }]);
});

test("requests to one host never overlap, and a busy answer is retried", async () => {
  let open = 0;
  let most = 0;
  let count = 0;
  const fetch = async () => {
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 3));
    open--;
    return ++count === 2 ? new Response("", { status: 429 }) : Response.json({ ok: true });
  };
  const results = await Promise.all(
    [1, 2, 3].map((n) => getJson(`https://queue.example/${n}`, anything, { fetch, retryDelay: 1 })),
  );
  assert.equal(results.length, 3);
  assert.equal(most, 1);
  assert.equal(count, 4);
  await assert.rejects(
    getJson("https://busy.example/", anything, { fetch: async () => new Response("", { status: 503 }), retryDelay: 1 }),
    { code: "busy" },
  );
});

test("DataCite is asked when Crossref does not know a DOI", async () => {
  const net = network({ "datacite.org": { data: { attributes: records.pandas } } });
  assert.equal((await lookup({ kind: "doi", value: "10.1234/other" }, net)).type, "software");
  assert.equal(net.calls.length, 2);
});

test("PubMed leads to the full record, or is enough by itself", async () => {
  const summary = { result: { 33283989: records.pubmed } };
  const full = await lookup(
    { kind: "pmid", value: "33283989" },
    network({ eutils: summary, crossref: { message: records.resnet } }),
  );
  assert.equal(full.PMID, "33283989");
  assert.equal(full.author[0].given, "Kaiming");
  const alone = await lookup({ kind: "pmid", value: "33283989" }, network({ eutils: summary, crossref: "offline" }));
  assert.equal(alone["container-title-short"], "N Engl J Med");
});

test("a batch reports what it could not find", async () => {
  const net = network({ 10.1109: { message: records.resnet } });
  const { items, failed } = await resolveMany(
    [
      { kind: "doi", value: "10.1109/a" },
      { kind: "doi", value: "10.1109/a2" },
      { kind: "doi", value: "10.5555/none" },
    ],
    net,
  );
  assert.equal(items.length, 1, "the same work twice is one entry");
  assert.equal(failed[0].value, "10.5555/none");
});

test("a database that never answers is reported once, not as a broken connection", async () => {
  let calls = 0;
  const fetch = (url, { signal }) =>
    new Promise((resolve, reject) => {
      calls++;
      const alive = setTimeout(resolve, 5000);
      signal.addEventListener("abort", () => {
        clearTimeout(alive);
        reject(signal.reason);
      });
    });
  await assert.rejects(getJson("https://slow.example/", anything, { fetch, timeout: 20, retryDelay: 1 }), {
    code: "busy",
    message: /too long to answer/,
  });
  assert.equal(calls, 1);
});

test("a retraction known only to PubMed is kept, and a batch hands over each work as it arrives", async () => {
  const summary = {
    result: {
      1: {
        articleids: [
          { idtype: "doi", value: "10.1109/x" },
          { idtype: "pubmed", value: "1" },
        ],
        pubtype: ["Retracted Publication"],
        title: "T",
        source: "N Engl J Med",
      },
    },
  };
  const net = network({
    eutils: summary,
    "crossref.org/works/": { message: { ...records.resnet, "short-container-title": [] } },
  });
  const saved = [];
  await resolveMany([{ kind: "pmid", value: "1" }], net, { onItem: (item) => saved.push(item) });
  assert.equal(saved[0]._.retracted, true);
  assert.equal(saved[0]["container-title-short"], "N Engl J Med");
});

test("a page the browser keeps from us is explained, not reported as having no reference", async () => {
  const loading = await resolvePage(null, { status: "loading" }, network({}));
  assert.equal(loading.item, null);
  assert.match(loading.notices[0].text, /still loading.*open Copy Citation again/);
  assert.match(
    (await resolvePage(null, { status: "complete" }, network({}))).notices[0].text,
    /did not let us read this page/,
  );
});

test("a title is searched among titles, and the exact one comes before works about it", async () => {
  const asked = [];
  const items = ["Review of Array Programming with NumPy", "Array programming with NumPy"].map((title, i) => ({
    type: "journal-article",
    title: [title],
    DOI: `10.1000/${i}`,
  }));
  const fetch = async (url) => (asked.push(new URL(url)), new Response(JSON.stringify({ message: { items } })));
  const found = await searchTitle("array programming with numpy", { fetch });
  assert.equal(asked[0].searchParams.get("query.title"), "array programming with numpy");
  assert.deepEqual(
    found.map((item) => item.DOI),
    ["10.1000/1", "10.1000/0"],
  );
});

test("a preprint names its server, never its subject", () => {
  const source = (URL, more) =>
    fromCrossref({
      type: "posted-content",
      title: ["A preprint"],
      publisher: "Publisher",
      resource: { primary: { URL } },
      ...more,
    })["container-title"];
  assert.equal(
    source("https://www.preprints.org/manuscript/202407.1143/v1", { "group-title": "Social Sciences" }),
    "Preprints.org",
  );
  assert.equal(
    source("https://eartharxiv.org/repository/view/1/", { "group-title": "Geophysics and Seismology" }),
    "EarthArXiv",
  );
  assert.equal(source("https://chemrxiv.org/engage/1"), "ChemRxiv");
  assert.equal(
    source("https://essopenarchive.org/1", { institution: [{ name: "Authorea Inc." }], "group-title": "Preprints" }),
    "ESS Open Archive",
  );
  assert.equal(
    source("http://biorxiv.org/lookup/doi/10.1101/1", {
      institution: [{ name: "bioRxiv" }],
      "group-title": "Immunology",
    }),
    "bioRxiv",
  );
  assert.equal(source("https://osf.io/abc", { "group-title": "SocArXiv" }), "SocArXiv");
  assert.equal(source("https://www.ssrn.com/abstract=1", { "group-title": "SSRN" }), "SSRN");
  assert.equal(source("https://unknown.example/1", { "group-title": "Medicine" }), undefined);
});

test("an answer in an unexpected form falls back to the page, in words people understand", async () => {
  const metas = [
    ["citation_title", "A small study"],
    ["citation_doi", "10.9999/x"],
  ];
  for (const answer of [null, [], {}, "sorry", { message: null }, { message: [] }]) {
    const { item, notices } = await resolvePage(page({ metas }), {}, network({ crossref: [answer] }));
    assert.equal(item.title, "A small study");
    assert.deepEqual(
      notices.map((n) => n.text),
      ["api.crossref.org sent an answer we could not read. Try again in a minute. Showing what the page says instead."],
      JSON.stringify(answer),
    );
  }
});

test("fields of the wrong type are converted or left out, and every format can write the result", async () => {
  const message = {
    type: "journal-article",
    title: [null, "A small study"],
    author: [null, { family: 7 }, { given: null }, "Ada"],
    volume: 12,
    page: 5,
    issue: {},
    issued: { "date-parts": [[2020, null]] },
    relation: { x: null },
    DOI: "10.9999/x",
  };
  const item = await lookup({ kind: "doi", value: "10.9999/x" }, network({ crossref: { message } }));
  assert.deepEqual(
    [item.title, item.author, item.volume, item.issue, item.page, item.issued],
    ["A small study", [{ family: "7" }], "12", undefined, "5", { "date-parts": [[2020]] }],
  );
  const attributes = {
    doi: "10.5281/x",
    titles: [{ title: "A tool" }],
    types: { resourceTypeGeneral: "Software" },
    version: 2,
    publicationYear: "2021",
    publisher: { name: "Zenodo" },
  };
  const software = await lookup({ kind: "doi", value: "10.5281/x" }, network({ datacite: { data: { attributes } } }));
  assert.deepEqual([software.version, software.publisher], ["2", "Zenodo"]);
  for (const id of Object.keys(FORMATS))
    assert.doesNotMatch(write([item], id).text + write([software], id).text, /undefined|null|\[object/, id);
});

test("people the database lists as editors are not added again as authors", async () => {
  const message = {
    type: "report",
    title: ["HTTP Semantics"],
    editor: [{ given: "R.", family: "Fielding" }],
    issued: { "date-parts": [[2022, 6]] },
    DOI: "10.17487/rfc9110",
  };
  const raw = page({
    url: "https://www.rfc-editor.org/rfc/rfc9110.html",
    title: "RFC 9110: HTTP Semantics",
    metas: [["citation_author", "Fielding, Roy T."]],
  });
  const { item } = await resolvePage(raw, {}, network({ "10.17487/rfc9110": { message } }));
  assert.equal(item.author, undefined);
  assert.match(write([item], "apa").text, /^Fielding, R\. \(Ed\.\)\. \(2022\)\. HTTP Semantics\./);
});

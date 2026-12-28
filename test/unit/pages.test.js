// What real sites publish about themselves, captured in December 2026 with readPage().
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { write } from "../../src/lib/formats/index.ts";
import { interpretPage } from "../../src/lib/page.ts";
import { resolvePage } from "../../src/lib/resolve.ts";

const pages = JSON.parse(readFileSync(new URL("../fixtures/pages.json", import.meta.url), "utf8"));
const refused = async () => new Response("", { status: 404 });

const IDS = {
  arxiv: { arxiv: "1706.03762" },
  plos: { doi: "10.1371/journal.pone.0185809" },
  acl: { doi: "10.18653/v1/n19-1423" },
  biorxiv: { doi: "10.1101/2020.03.22.002386" },
  zenodo: { doi: "10.5281/zenodo.24692789" },
  frontiers: { doi: "10.3389/fpsyg.2020.00001" },
  nber: { doi: "10.3386/w25018" },
  distill: { doi: "10.23915/distill.00006" },
  ieee: { doi: "10.1109/cvpr.2016.90" },
  ieeeJournal: { doi: "10.1109/tpami.2016.2577031" },
  pmlr: {},
  jmlr: {},
  neurips: {},
  github: {},
  mdn: {},
  bbc: {},
  who: {},
  wikipedia: {},
  youtube: {},
};
for (const [name, expected] of Object.entries(IDS)) {
  test(`${name}: identifiers`, () => {
    const { doiGuess: _, ...ids } = interpretPage(pages[name]).ids;
    assert.deepEqual(ids, expected);
  });
}

// With no database to ask, the page has to be enough.
const APA = {
  arxiv:
    "Vaswani, A., Shazeer, N., & Parmar, N. (2017). Attention Is All You Need (arXiv:1706.03762). arXiv. https://doi.org/10.48550/arXiv.1706.03762",
  jmlr: "Srivastava, N., Hinton, G., & Krizhevsky, A. (2014). Dropout: A Simple Way to Prevent Neural Networks from Overfitting. Journal of Machine Learning Research, 15(56), 1929–1958. https://jmlr.org/papers/v15/srivastava14a.html",
  biorxiv:
    "Gordon, D. E., Jang, G. M., & Bouhaddou, M. (2020). A SARS-CoV-2-Human Protein-Protein Interaction Map Reveals Drug Targets and Potential Drug-Repurposing. bioRxiv. https://doi.org/10.1101/2020.03.22.002386",
  zenodo:
    "The pandas development team. (2026). pandas-dev/pandas: Pandas [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24692789",
  github: "pandas-dev. (n.d.). pandas [Computer software]. GitHub. https://github.com/pandas-dev/pandas",
  ieee: "He, K., Zhang, X., Ren, S., & Sun, J. (2016). Deep Residual Learning for Image Recognition. In 2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR) (pp. 770–778). IEEE. https://doi.org/10.1109/cvpr.2016.90",
  ieeeJournal:
    "Ren, S., He, K., Girshick, R., & Sun, J. (2017). Faster R-CNN: Towards Real-Time Object Detection with Region Proposal Networks. IEEE Transactions on Pattern Analysis and Machine Intelligence, 39(6), 1137–1149. https://doi.org/10.1109/tpami.2016.2577031",
  mdn: "<cite> HTML citation element - HTML. (n.d.). MDN Web Docs. https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/cite",
  bbc: "Poynting, M., & Brian, A. (2013, September 23). What is climate change? A really simple guide. BBC News. https://www.bbc.com/news/articles/c9w15nggj58o",
  heise:
    "Koch, M.-C. (2026, December 28). Geheimdienstreform ist „Träume für autoritäre Regierungen“: Klagen angekündigt. heise online. https://www.heise.de/news/Geheimdienstreform-ist-Traum-fuer-autoritaere-Regierungen-Klagen-angekuendigt-11572792.html",
  pew: "Americans’ Use of Mobile Devices in 2026. (2026, October 19). Pew Research Center. https://www.pewresearch.org/internet/fact-sheet/mobile/",
  who: "World Health Organization. (2026, November 11). Diabetes. https://www.who.int/news-room/fact-sheets/detail/diabetes",
  worldbank: "Poverty. (n.d.). World Bank Group. https://www.worldbank.org/ext/en/topic/poverty",
  mdnArticle:
    "<article> HTML article contents element - HTML. (n.d.). MDN Web Docs. https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/article",
  sep: "Rohlf, M. (2024). Immanuel Kant. In Stanford Encyclopedia of Philosophy. Stanford University. https://plato.stanford.edu/entries/kant/",
  ted: "Robinson, K. (2006, June 27). Do schools kill creativity? [Video]. TED. https://www.ted.com/talks/sir_ken_robinson_do_schools_kill_creativity",
  youtube:
    "Rick Astley. (2009, October 24). Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster) [Video]. YouTube. https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  // Reached by a click on another video, so the metadata is still that of the one above.
  youtubeNext:
    "Rick Astley. (n.d.). Rick Astley - Together Forever (Official HD Video) [Video]. YouTube. https://www.youtube.com/watch?v=E9de-cmycx8",
  wikipedia: "Citation. (2026, November 28). Wikipedia. https://en.wikipedia.org/wiki/Citation",
};
for (const [name, expected] of Object.entries(APA)) {
  test(`${name}: a citation from the page alone`, async () => {
    const { item } = await resolvePage(pages[name], { url: pages[name].url }, { fetch: refused, retryDelay: 1 });
    assert.equal(write([item], "apa").text, expected);
  });
}

test("IEEE data that is broken or describes another paper is ignored", () => {
  for (const over of [{ ieee: "{" }, { ieee: "null" }, { url: "https://ieeexplore.ieee.org/document/726791" }]) {
    const { ids, item } = interpretPage({ ...pages.ieee, ...over });
    assert.equal(ids.doi, undefined);
    assert.equal(item.author, undefined);
  }
});

test("a paper the page only links to is not mistaken for the page", async () => {
  const fetch = async () =>
    Response.json({
      message: {
        type: "journal-article",
        DOI: "10.1016/j.diabres.2025.112277",
        title: ["Global prevalence of diabetes"],
      },
    });
  const { item } = await resolvePage(pages.who, { url: pages.who.url }, { fetch });
  assert.equal(item.title, "Diabetes");
  assert.equal(item._.source, "this page");
});

test("a database's article number is not overruled by a page number", async () => {
  const record = {
    type: "journal-article",
    DOI: "10.3389/fpsyg.2020.00001",
    title: ["Left Amygdala Regulates the Cerebral Reading Network During Fast Emotion Word Processing"],
    volume: "11",
    "article-number": "1",
  };
  const { item } = await resolvePage(
    pages.frontiers,
    { url: pages.frontiers.url },
    { fetch: async () => Response.json({ message: record }) },
  );
  assert.equal(item.page, undefined);
  assert.match(write([item], "apa").text, /Frontiers in Psychology, 11, Article 1\. /);
});

test("structured data in unexpected shapes does not stop the page from being read", () => {
  const read = (ld) =>
    interpretPage({
      url: "https://news.example/a",
      canonical: "",
      title: "A headline | Example News",
      heading: "",
      lang: "en",
      metas: [],
      doiLinks: [],
      jsonld: [JSON.stringify({ "@type": "NewsArticle", ...ld })],
    }).item;
  assert.equal(read({ publisher: { name: ["Example News"] } }).title, "A headline");
  assert.equal(read({ publisher: { name: { "@value": "Example News" } } }).publisher, "Example News");
  assert.equal(read({ publisher: "Example News", author: 7, headline: { text: "x" } }).title, "A headline");
  assert.deepEqual(read({ author: { "@type": ["Person"], name: { "@value": "Ada Lovelace" } } }).author, [
    { family: "Lovelace", given: "Ada" },
  ]);
  assert.deepEqual(read({ author: { "@type": "Organization", name: ["Example Desk"] } }).author, [
    { literal: "Example Desk" },
  ]);
  assert.deepEqual(read({ datePublished: ["2024-05-06"] }).issued, { "date-parts": [[2024, 5, 6]] });
});

test("structured data nested without end is ignored", () => {
  const deep = "[".repeat(20000) + "]".repeat(20000);
  for (const field of ["headline", "name", "identifier", "author", "isbn", "publisher", "datePublished"]) {
    const { item } = interpretPage({
      url: "https://site.example/a",
      canonical: "",
      title: "A page",
      heading: "",
      lang: "",
      metas: [],
      doiLinks: [],
      jsonld: [`{"@type":"Article","${field}":${deep}}`, `{"@type":["Article",${deep}]}`],
    });
    assert.equal(item.title, "A page", field);
  }
});

test("a Wikipedia article links to the version that was read", () => {
  const wiki = (over) =>
    interpretPage({
      url: "https://en.wikipedia.org/wiki/Citation",
      canonical: "https://en.wikipedia.org/wiki/Citation",
      title: "Citation - Wikipedia",
      heading: "Citation",
      lang: "en",
      metas: [],
      jsonld: [],
      doiLinks: [],
      ...over,
    }).item.URL;
  const version = "https://en.wikipedia.org/w/index.php?title=Citation&oldid=951608890";
  assert.equal(wiki({ permalink: version }), version);
  assert.equal(wiki({ url: version }), version, "an old version, also without the link");
  assert.equal(wiki({}), "https://en.wikipedia.org/wiki/Citation");
  assert.equal(wiki({ permalink: "https://evil.example/?oldid=1" }), "https://en.wikipedia.org/wiki/Citation");
});

test("the site is not taken for the author when it also names a person", () => {
  const author = (metas, ld) =>
    interpretPage({
      url: "https://news.example/a",
      canonical: "",
      title: "A",
      heading: "A",
      lang: "en",
      metas: [["og:site_name", "BBC News"], ...metas],
      jsonld: ld ? [JSON.stringify({ "@type": "Article", headline: "A", ...ld })] : [],
      doiLinks: [],
    }).item.author;
  const ada = [{ family: "Lovelace", given: "Ada" }];
  assert.deepEqual(
    author([
      ["dc.creator", "BBC News"],
      ["author", "Ada Lovelace"],
    ]),
    ada,
  );
  assert.deepEqual(author([["author", "Ada Lovelace"]], { author: { "@type": "Person", name: "BBC News" } }), ada);
  assert.deepEqual(author([["author", "BBC News"]]), [{ literal: "BBC News" }]);
  assert.deepEqual(author([["author", "Ada Lovelace"]]), ada);
  for (const nobody of ["No Author", "admin", "Staff", "https://www.facebook.com/ada"])
    assert.equal(author([["author", nobody]]), undefined, nobody);
});

test("a video is recognized by its page, not by a clip inside an article", () => {
  const type = (og) =>
    interpretPage({
      url: "https://news.example/a",
      canonical: "",
      title: "A",
      heading: "A",
      lang: "en",
      metas: [["og:type", og]],
      jsonld: ['{"@type":"VideoObject","name":"Clip","uploadDate":"2001-01-01"}'],
      doiLinks: [],
    }).item;
  assert.equal(type("article").genre, undefined);
  assert.equal(type("article").issued, undefined);
  assert.equal(type("video.other").genre, "Video");
});

test("YouTube says how to get a date that is missing", async () => {
  const { notices } = await resolvePage(pages.youtubeNext, { url: pages.youtubeNext.url }, { fetch: refused });
  assert.match(notices[0].text, /Reload the page/);
});

// Britannica turns test browsers away, so this is written after what a reader saw.
test("a Britannica entry has its own title and the date of its last revision", () => {
  const { item } = interpretPage({
    url: "https://www.britannica.com/biography/Ada-Lovelace",
    canonical: "https://www.britannica.com/biography/Ada-Lovelace",
    title: "Ada Lovelace | Biography, Computer, Day, & Facts | Britannica",
    heading: "Ada Lovelace",
    lang: "en",
    metas: [
      ["og:site_name", "Encyclopedia Britannica"],
      ["og:title", "Ada Lovelace | Biography, Computer, Day, & Facts"],
    ],
    jsonld: [
      JSON.stringify({
        "@type": "Article",
        headline: "Ada Lovelace | Biography, Computer, Day, & Facts",
        author: { "@type": "Organization", name: "Britannica Editors" },
        datePublished: "1999-03-04",
        dateModified: "2026-12-06",
      }),
    ],
    doiLinks: [],
  });
  assert.equal(
    write([item], "apa").text,
    "Britannica Editors. (2026). Ada Lovelace. In Encyclopedia Britannica. https://www.britannica.com/biography/Ada-Lovelace",
  );
});

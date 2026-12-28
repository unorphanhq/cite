import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { initSync, parse } from "@retorquere/bibtex-parser";
import { FORMATS, write } from "../../src/lib/formats/index.ts";
import { PRESETS, renderTemplate, TemplateError } from "../../src/lib/formats/template.ts";
import { citeKey, uniqueKeys } from "../../src/lib/key.ts";
import { latex, latexTitle } from "../../src/lib/latex.ts";
import { spellInitials } from "../../src/lib/names.ts";
import { crossrefWork, fromCrossref } from "../../src/lib/databases/crossref.ts";
import { dataciteWork, fromDatacite } from "../../src/lib/databases/datacite.ts";
import { fromOpenLibrary, openLibraryBook } from "../../src/lib/databases/open-library.ts";
import { fromPubmed, pubmedRecord } from "../../src/lib/databases/pubmed.ts";

const records = JSON.parse(readFileSync(new URL("../fixtures/records.json", import.meta.url), "utf8"));
const lancet = fromCrossref(crossrefWork(records.lancet));
const resnet = fromCrossref(crossrefWork(records.resnet));
const plos = fromCrossref(crossrefWork(records.plos));
const unet = fromCrossref(crossrefWork(records.unet));
const arxiv = fromDatacite(dataciteWork(records.arxiv));
const pandas = fromDatacite(dataciteWork(records.pandas));
const pubmed = fromPubmed(pubmedRecord(records.pubmed));
const book = fromOpenLibrary(openLibraryBook(records.book), "9780262035613");
const text = (item, format, options) => write([item], format, options).text;

test("initials without periods are written as initials", () => {
  const cases = {
    AJ: "A. J.",
    J: "J.",
    JHM: "J. H. M.",
    "A J": "A. J.",
    "Mary J": "Mary J.",
    "J-P": "J.-P.",
    "A.J.": "A. J.",
    "J.-P.": "J.-P.",
    "Álvaro É": "Álvaro É.",
    "Aidan N.": "Aidan N.",
    "M. Domenica": "M. Domenica",
    "Yi-Shan": "Yi-Shan",
    "D'Arcy": "D'Arcy",
    "John III": "John III",
    Jo: "Jo",
    明: "明",
  };
  for (const [given, expected] of Object.entries(cases)) {
    assert.equal(spellInitials(given), expected);
    assert.equal(spellInitials(expected), expected, "a second time changes nothing");
  }
  // This record says "AJ". Every format that keeps the first name has to spell it.
  const expected = {
    mla: /^Wakefield, A\. J\., et al\./,
    chicago: /^Wakefield, A\. J\., S\. H\. Murch/,
    apa: /^Wakefield, A\. J\., Murch, S\. H\./,
    bibtex: /\{Wakefield, A\. J\. and Murch, S\. H\. and/,
    biblatex: /\{Wakefield, A\. J\. and/,
    ris: /^AU {2}- Wakefield, A\. J\.\r?$/m,
    endnote: /^%A Wakefield, A\. J\.$/m,
    word: /<b:First>A\. J\.<\/b:First>/,
    csl: /"given": "A\. J\."/,
    vancouver: /^Wakefield AJ, Murch SH,/,
  };
  for (const [format, pattern] of Object.entries(expected)) assert.match(text(lancet, format), pattern, format);
  assert.equal(lancet.author[0].given, "AJ", "the record itself is not changed");
});

test("Crossref records", () => {
  assert.equal(lancet._.retracted, true);
  assert.equal(unet["container-title"], "Medical Image Computing and Computer-Assisted Intervention – MICCAI 2015");
  assert.equal(unet["collection-title"], "Lecture Notes in Computer Science");
  assert.equal(plos.number, "e0185809");
  assert.equal(plos.editor, undefined);
  assert.deepEqual(
    fromCrossref(crossrefWork(records.unet), { dateBasis: "online" }).issued["date-parts"][0],
    [2015, 11, 18],
  );
});

test("BibTeX", () => {
  assert.equal(
    text(resnet, "bibtex"),
    `@inproceedings{he2016deep,
  author    = {He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing},
  title     = {Deep Residual Learning for Image Recognition},
  booktitle = {2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages     = {770--778},
  year      = {2016},
  month     = jun,
  publisher = {IEEE},
  doi       = {10.1109/cvpr.2016.90}
}`,
  );
  const preprint = text(arxiv, "bibtex");
  assert.match(preprint, /eprint +\s*= \{1706\.03762\}/);
  assert.match(preprint, /archiveprefix = \{arXiv\}/);
  assert.match(text(pandas, "bibtex"), /author +\s*= \{\{The pandas development team\}\}/);
  assert.match(text(plos, "biblatex"), /eid +\s*= \{e0185809\}/);
  assert.match(text(plos, "biblatex"), /date +\s*= \{2017-10-18\}/);
});

test("LaTeX text", () => {
  assert.equal(latex("Müller & Çelik, 50% of $5_x"), 'M{\\"u}ller \\& {\\c{C}}elik, 50\\% of \\$5\\_x');
  assert.equal(latex("naïve Erdős–Rényi β"), "na{\\\"\\i}ve Erd{\\H{o}}s--R{\\'e}nyi $\\beta$");
  assert.equal(latex("東京 Müller", { ascii: false }), "東京 Müller");
  assert.equal(latexTitle("Hidden Markov models for DNA in mice"), "Hidden {Markov} models for {DNA} in mice");
  assert.equal(latexTitle("Deep Learning for Image Recognition"), "Deep Learning for Image Recognition");
  assert.equal(
    latexTitle("Role of <i>E. coli</i> in H<sub>2</sub>O"),
    "Role of \\textit{{E}. coli} in {H}\\textsubscript{2}{O}",
  );
  for (const sample of [latex("a{b}c\\d"), latexTitle("a{b}c\\d {DNA}")]) {
    const bare = sample.replace(/\\[{}]/g, "");
    assert.equal(bare.split("{").length, bare.split("}").length, sample);
  }
});

test("citation keys", () => {
  assert.equal(citeKey(lancet), "wakefield1998ileallymphoidnodular");
  assert.equal(citeKey(pandas), "pandas2026pandasdev");
  assert.equal(citeKey(resnet, "{Author}{yy}-{page}"), "He16-770");
  assert.equal(citeKey({ title: "量子" }), "ref");
  assert.deepEqual(uniqueKeys([resnet, resnet, lancet], "{author}"), ["hea", "heb", "wakefield"]);
});

test("RIS keeps the year apart from the date, which some managers misread", () => {
  const ris = text(plos, "ris");
  assert.match(ris, /^TY {2}- JOUR\r\nAU {2}- Hallmann, Caspar A\.\r\n/);
  assert.match(ris, /\r\nPY {2}- 2017\r\n/);
  assert.doesNotMatch(ris, /\r\nDA {2}-/);
  assert.match(text(plos, "ris", { risFullDate: true }), /\r\nDA {2}- 2017\/10\/18\r\n/);
  assert.match(ris, /\r\nER {2}- $/);
  assert.doesNotMatch(text(arxiv, "ris"), /SP {2}-/);
});

test("Word sources are well-formed and escaped", () => {
  const xml = text({ ...lancet, title: "R&D <i>in vivo</i>" }, "word");
  assert.match(xml, /<b:Title>R&amp;D in vivo<\/b:Title>/);
  assert.equal(xml.match(/<b:\w+/g).length, xml.match(/<\/b:\w+/g).length);
});

test("CSL-JSON has no private fields", () => {
  const [item] = JSON.parse(text(lancet, "csl"));
  assert.equal(item._, undefined);
  assert.equal(item.id, "wakefield1998ileallymphoidnodular");
});

test("written styles", () => {
  const paper = {
    type: "article-journal",
    title: "Tactile sensing",
    "container-title": "Sensors",
    volume: "167",
    issue: "2",
    page: "171-187",
    issued: { "date-parts": [[2011, 6]] },
    DOI: "10.1/x",
    author: [
      { family: "Yousef", given: "Hanna" },
      { family: "Boukallel", given: "Mehdi" },
      { family: "Althoefer", given: "Kaspar" },
    ],
  };
  assert.equal(
    text(paper, "apa"),
    "Yousef, H., Boukallel, M., & Althoefer, K. (2011). Tactile sensing. Sensors, 167(2), 171–187. https://doi.org/10.1/x",
  );
  assert.equal(
    text(paper, "mla"),
    "Yousef, Hanna, et al. “Tactile sensing.” Sensors, vol. 167, no. 2, June 2011, pp. 171–87, https://doi.org/10.1/x.",
  );
  assert.equal(
    text(paper, "chicago"),
    "Yousef, Hanna, Mehdi Boukallel, and Kaspar Althoefer. 2011. “Tactile sensing.” Sensors 167 (2): 171–87. https://doi.org/10.1/x.",
  );
  assert.equal(
    text(paper, "harvard"),
    "Yousef, H., Boukallel, M. and Althoefer, K. (2011) ‘Tactile sensing’, Sensors, 167(2), pp. 171–187. Available at: https://doi.org/10.1/x.",
  );
  assert.equal(
    text(paper, "ieee"),
    "H. Yousef, M. Boukallel, and K. Althoefer, “Tactile sensing,” Sensors, vol. 167, no. 2, pp. 171–187, June 2011, doi: 10.1/x.",
  );
  assert.equal(
    text(paper, "vancouver"),
    "Yousef H, Boukallel M, Althoefer K. Tactile sensing. Sensors. 2011 Jun;167(2):171-87. doi:10.1/x",
  );
  assert.equal(write([paper], "apa").inText, "(Yousef et al., 2011)");
  assert.equal(write([{ ...paper, author: paper.author.slice(0, 2) }], "apa").inText, "(Yousef & Boukallel, 2011)");
  assert.match(text(lancet, "apa"), /^Wakefield, A\. J\., Murch, S\. H\., & Anthony, A\. \(1998\)/);
});

test("written styles cope with missing details", () => {
  const bare = [
    { type: "webpage", title: "A page?", URL: "https://example.com/a", accessed: { "date-parts": [[2026, 1, 2]] } },
    { type: "article-journal", title: "No author", "container-title": "J" },
    { type: "book", title: "Edited", editor: [{ family: "Li", given: "Na" }], edition: "2" },
    { type: "document" },
    { type: "chapter", title: "C", author: [{ literal: "World Health Organization" }] },
  ];
  for (const item of bare) {
    for (const id of Object.keys(FORMATS)) {
      const { text: out, inText } = write([item], id);
      assert.ok(out.length > 3, id);
      assert.doesNotMatch(out + (inText ?? ""), /undefined|NaN|null|\[object|\(\)|, ,|\.\.(?!\.)/, `${id}: ${out}`);
      if (FORMATS[id].style) assert.doesNotMatch(out, /\s{2}/, `${id}: ${out}`);
    }
  }
  assert.equal(text(bare[0], "apa"), "A page? (n.d.). https://example.com/a");
});

test("a list is sorted for author-date styles and numbered for the others", () => {
  assert.match(write([unet, resnet], "apa").text, /^He[^\n]+\nRonneberger/);
  assert.match(write([unet, resnet], "ieee").text, /^\[1\] O\. Ronneberger[^\n]+\n\[2\] K\. He/);
});

test("works by the same authors in the same year get letters in author-date lists", () => {
  const work = (title, over = {}) => ({
    type: "webpage",
    title,
    author: [{ family: "Doe", given: "Jane" }],
    issued: { "date-parts": [[2020, 5, 6]] },
    ...over,
  });
  const works = [
    work("The zebra"),
    work("A bee", { type: "book" }),
    work("Later", { issued: { "date-parts": [[2021]] } }),
    work("Together", { author: [...work("").author, { family: "Roe", given: "Al" }] }),
  ];
  const starts = (format, list = works) =>
    write(list, format)
      .text.split("\n")
      .map((line) => line.replace(/^(.*?(?:\(.*?\)|n\.d\.(?:-.)?|\d{4}.?))\.? .*$/, "$1"));
  assert.deepEqual(starts("apa"), [
    "Doe, J. (2020a)",
    "Doe, J. (2020b, May 6)",
    "Doe, J. (2021)",
    "Doe, J., & Roe, A. (2020, May 6)",
  ]);
  assert.match(write(works, "chicago").text, /Jane\. 2020a\. A bee[^]*Jane\. 2020b\. “The zebra/);
  assert.match(write(works, "harvard").text, /\(2020a\) A bee[^]*\(2020b\) The zebra/);
  assert.doesNotMatch(write(works, "mla").text + write(works, "ieee").text, /2020[ab]/);
  const undated = [work("B", { issued: undefined }), work("A", { issued: undefined })];
  assert.deepEqual(starts("apa", undated), ["Doe, J. (n.d.-a)", "Doe, J. (n.d.-b)"]);
  assert.match(write(undated, "chicago").text, /n\.d\.-a\. “A/);
  assert.match(write(undated, "harvard").text, /\(no date a\) A/);
  assert.match(write([work("Alone")], "apa").text, /\(2020, May 6\)/);
  const unsigned = [work("B", { author: undefined }), work("A", { author: undefined })];
  assert.doesNotMatch(write(unsigned, "apa").text, /2020[ab]/);
  // Beyond the alphabet.
  const many = Array.from({ length: 28 }, (_, n) => work(`T${String(n).padStart(2, "0")}`));
  assert.match(write(many, "apa").text, /\(2020z, May 6\)\. T25/);
  assert.match(write(many, "apa").text, /\(2020ab, May 6\)\. T27/);
});

test("custom formats", () => {
  const render = (template, item = resnet) => renderTemplate(template, item);
  assert.equal(render("{authors|name:Last|max:2|and:&} {year}"), "He et al. 2016");
  assert.equal(render("{authors|name:F. Last|and:and}"), "K. He, X. Zhang, and S. Ren");
  assert.equal(render("{title}[, vol. {volume}[({issue})]]."), "Deep Residual Learning for Image Recognition.");
  assert.equal(render("{title|short:12|bold}"), "<b>Deep…</b>");
  assert.equal(render("\\[{year}\\]\\n\\{x\\}"), "[2016]\n{x}");
  assert.equal(render("{title|upper}", { title: "R&D <i>x</i>" }), "R&amp;D <i>X</i>");
  for (const bad of ["{nope}", "{title", "[{year}", "{year|wrong}", "{authors|name:Bad}", "a]"])
    assert.throws(() => render(bad), TemplateError, bad);
  for (const preset of PRESETS)
    for (const item of [lancet, book, arxiv, pubmed, { type: "document" }])
      assert.doesNotMatch(render(preset.template, item), /undefined|\[object/);
});

test("citation keys never collide, even with a key that already ends in a letter", () => {
  const named = (family) => ({ author: [{ family, given: "A" }] });
  const keys = uniqueKeys([named("Li"), named("Li"), named("Lia")], "{author}");
  assert.equal(new Set(keys).size, 3, keys.join());
});

test("details that were once lost or wrong", () => {
  assert.match(
    text({ type: "webpage", title: "A", "container-title": "MDN", URL: "https://a.example/" }, "biblatex"),
    /organization = \{MDN\}/,
  );
  assert.equal(
    fromCrossref({ type: "journal-article", title: ["Why Momentum Really Works."] }).title,
    "Why Momentum Really Works",
  );
  assert.equal(fromCrossref({ type: "journal-article", title: ["Made in the U.S."] }).title, "Made in the U.S.");
  assert.equal(renderTemplate("{authors|each:<*>}", { author: [{ literal: "A$&B" }] }), "&lt;A$&amp;B&gt;");
});

// Compared by hand with the official CSL styles (citeproc-js) in December 2026.
test("written styles for books, chapters, theses and long author lists", () => {
  const P = (family, given) => ({ family, given });
  const issued = { "date-parts": [[2015, 6]] };
  const chapter = {
    type: "chapter",
    title: "A chapter",
    "container-title": "The book",
    page: "110-120",
    issued,
    publisher: "Springer",
    author: [P("Doe", "Jane Ann")],
    editor: [P("Roe", "Rick"), P("Poe", "Ann")],
  };
  assert.equal(
    text(chapter, "apa"),
    "Doe, J. A. (2015). A chapter. In R. Roe & A. Poe (Eds.), The book (pp. 110–120). Springer.",
  );
  assert.equal(
    text(chapter, "chicago"),
    "Doe, Jane Ann. 2015. “A chapter.” In The book, edited by Rick Roe and Ann Poe. Springer.",
  );
  assert.equal(
    text(chapter, "harvard"),
    "Doe, J.A. (2015) ‘A chapter’, in R. Roe and A. Poe (eds.) The book. Springer, pp. 110–120.",
  );
  assert.equal(
    text(chapter, "ieee"),
    "J. A. Doe, “A chapter,” in The book, R. Roe and A. Poe, Eds., Springer, 2015, pp. 110–120.",
  );
  const thesis = {
    type: "thesis",
    title: "My thesis",
    issued,
    publisher: "MIT",
    genre: "PhD thesis",
    author: [P("Doe", "Jane")],
  };
  assert.equal(text(thesis, "apa"), "Doe, J. (2015). My thesis [PhD thesis, MIT].");
  assert.equal(text(thesis, "mla"), "Doe, Jane. My thesis. 2015. MIT, PhD thesis.");
  assert.equal(text(thesis, "harvard"), "Doe, J. (2015) My thesis. PhD thesis. MIT.");
  const manual = {
    type: "book",
    title: "Deep learning",
    issued,
    publisher: "MIT Press",
    edition: "2",
    author: "Ada Bea Cai Dee".split(" ").map((g) => P(`${g}son`, g)),
  };
  assert.equal(text(manual, "harvard"), "Adason, A. et al. (2015) Deep learning. 2nd edn. MIT Press.");
  assert.equal(
    text(manual, "ieee"),
    "A. Adason, B. Beason, C. Caison, and D. Deeson, Deep learning, 2nd ed. MIT Press, 2015.",
  );
  assert.equal(
    text(
      {
        type: "software",
        title: "pandas",
        version: "v3.1",
        publisher: "Zenodo",
        issued,
        author: [{ literal: "The pandas team" }],
      },
      "mla",
    ),
    "The pandas team. pandas. Version 3.1, Zenodo, 2015.",
  );
  const pages = (page) =>
    /: (.+)\.$/.exec(
      text({ type: "article-journal", title: "T", "container-title": "J", volume: "1", issue: "1", page }, "chicago"),
    )[1];
  assert.deepEqual(["3-10", "71-72", "100-104", "101-108", "321-328", "498-532", "1087-1089", "e12-e15"].map(pages), [
    "3–10",
    "71–72",
    "100–104",
    "101–8",
    "321–28",
    "498–532",
    "1087–89",
    "e12–e15",
  ]);
});

test("a BibTeX parser reads our entries back unchanged", () => {
  initSync({
    module: readFileSync(new URL("bibtex_parser_bg.wasm", import.meta.resolve("@retorquere/bibtex-parser"))),
  });
  const hard = {
    type: "article-journal",
    title: "Über {braces}, 50% of R&D_x, $5 and H<sub>2</sub>O in the Erdős model",
    "container-title": "Zeitschrift für Physik",
    issued: { "date-parts": [[1999, 5]] },
    DOI: "10.1000/a_b%c#d",
    author: [
      { family: "van der Müller", given: "Łukasz" },
      { family: "King", given: "Martin", suffix: "Jr." },
      { literal: "Barnes and Noble" },
      { family: "Smith and Wesson", given: "X." },
    ],
  };
  const all = [hard, lancet, resnet, plos, unet, arxiv, pandas, pubmed, book];
  for (const format of ["bibtex", "biblatex"]) {
    const { entries, errors } = parse(write(all, format, { includeAbstract: true, includeKeywords: true }).text);
    assert.deepEqual(errors, [], format);
    assert.equal(entries.length, all.length);
    assert.deepEqual(JSON.parse(JSON.stringify(entries[0].fields.author).normalize("NFC")), [
      { lastName: "Müller", firstName: "Łukasz", prefix: "van der" },
      { lastName: "King", firstName: "Martin", suffix: "Jr." },
      { name: "Barnes and Noble" },
      { lastName: "Smith and Wesson", firstName: "X." },
    ]);
    assert.equal(entries[0].fields.doi, hard.DOI);
    assert.equal(
      entries[0].fields.title.normalize("NFC").replace(/<[^>]+>/g, ""),
      "Über {braces}, 50% of R&D_x, $5 and H₂O in the Erdős model",
    );
  }
});

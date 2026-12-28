import assert from "node:assert/strict";
import { test } from "node:test";
import { write } from "../../src/lib/formats/index.ts";
import { fromCrossref } from "../../src/lib/databases/crossref.ts";
import { parseDate } from "../../src/lib/dates.ts";
import { institution, parseByline, fixCapitals, parseName, parseNames } from "../../src/lib/names.ts";
import { citeKey } from "../../src/lib/key.ts";
import { cleanMarkup, plain, rich, similarity } from "../../src/lib/text.ts";

test("dates in the forms publishers use", () => {
  const parts = (text) => parseDate(text)?.["date-parts"][0];
  assert.deepEqual(parts("2011"), [2011]);
  assert.deepEqual(parts("2011-06"), [2011, 6]);
  assert.deepEqual(parts("2011/06/03"), [2011, 6, 3]);
  assert.deepEqual(parts("2017-06-12T17:57:34Z"), [2017, 6, 12]);
  assert.deepEqual(parts("2021 Jan 21"), [2021, 1, 21]);
  assert.deepEqual(parts("3 January 2017"), [2017, 1, 3]);
  assert.deepEqual(parts("June 2011"), [2011, 6]);
  assert.deepEqual(parts("25/12/2020"), [2020, 12, 25]);
  assert.deepEqual(parts("03/04/2020"), [2020], "an ambiguous day and month is not guessed");
  assert.equal(parts("soon"), undefined);
});

test("names", () => {
  assert.deepEqual(parseName("Yousef, Hanna"), { family: "Yousef", given: "Hanna" });
  assert.deepEqual(parseName("Hanna Yousef"), { family: "Yousef", given: "Hanna" });
  assert.deepEqual(parseName("Ludwig van Beethoven"), { family: "van Beethoven", given: "Ludwig" });
  assert.deepEqual(parseName("King, Martin Luther, Jr."), { family: "King", given: "Martin Luther", suffix: "Jr." });
  assert.deepEqual(parseName("UNESCO"), { literal: "UNESCO" });
  assert.deepEqual(
    parseNames("Ada Lovelace, Alan Turing and Grace Hopper").map((n) => n.family),
    ["Lovelace", "Turing", "Hopper"],
  );
  assert.deepEqual(
    parseNames("Lovelace, Ada and Turing, Alan").map((n) => n.family),
    ["Lovelace", "Turing"],
  );
  assert.deepEqual(
    parseNames("Smith, John; Doe, Jane").map((n) => n.family),
    ["Smith", "Doe"],
  );
  assert.deepEqual(
    parseNames("Ada Lovelace, Alan Turing").map((n) => n.family),
    ["Lovelace", "Turing"],
  );
});

test("an author list in capitals is repaired, a single short name is not", () => {
  assert.deepEqual(
    fixCapitals([
      { family: "PÉREZ GARCÍA", given: "ANA MARÍA" },
      { family: "LI", given: "X." },
    ]).map((n) => n.family),
    ["Pérez García", "Li"],
  );
  assert.deepEqual(fixCapitals([{ family: "NATO" }, { family: "Smith", given: "A" }])[0].family, "NATO");
});

test("markup from databases is reduced to safe inline tags", () => {
  assert.equal(
    cleanMarkup("Role of <jats:italic>E. coli</jats:italic> in H<sub>2</sub>O"),
    "Role of <i>E. coli</i> in H<sub>2</sub>O",
  );
  assert.equal(cleanMarkup("A &amp;lt;i&amp;gt;B&amp;lt;/i&amp;gt; &amp; C"), "A <i>B</i> & C");
  assert.equal(cleanMarkup("p < 0.05 and q > 3"), "p < 0.05 and q > 3");
  assert.equal(cleanMarkup("Open <i>tag"), "Open tag");
  const attack = rich("<img src=x onerror=alert(1)><i>ok</i><script>x</script>");
  assert.doesNotMatch(attack, /<(?!\/?i>)/);
  assert.equal(plain(rich("R&D <i>x</i> < 3")), "R&D x < 3");
});

test("title similarity", () => {
  assert.ok(
    similarity(
      "Tactile sensing for dexterous in-hand manipulation",
      "Tactile Sensing for Dexterous In-Hand Manipulation in Robotics—A Review - ScienceDirect",
    ) > 0.9,
  );
  assert.ok(similarity("Attention is all you need", "Deep residual learning for image recognition") < 0.3);
});

test("an institution is one author, a surname like Li is not an institution", () => {
  assert.deepEqual(parseNames("Centers for Disease Control and Prevention"), [
    { literal: "Centers for Disease Control and Prevention" },
  ]);
  assert.deepEqual(parseName("The pandas development team"), { literal: "The pandas development team" });
  assert.deepEqual(
    parseNames("By Mark Poynting and Na Li").map((n) => n.family),
    ["Poynting", "Li"],
  );
});

test("compact dates, and letters written as two characters", () => {
  assert.deepEqual(parseDate("20200115")["date-parts"][0], [2020, 1, 15]);
  assert.equal(cleanMarkup("Mu\u0308ller"), "M\u00fcller");
});

test("a name always has something to print", () => {
  for (const nothing of ["", ",", ", ,", " ; "]) assert.equal(parseName(nothing), null, JSON.stringify(nothing));
  const king = { type: "book", title: "T", author: [{ family: "King", suffix: "Jr." }] };
  assert.match(write([king], "mla").text, /^King, Jr\. T\./);
  assert.match(write([king], "bibtex").text, /author += \{\{King, Jr\.\}\}/);
});

test("words that JavaScript objects know are ordinary text", () => {
  assert.equal(cleanMarkup("a &constructor; b"), "a &constructor; b");
  assert.equal(citeKey({ type: "book", title: "Nets" }, "{constructor}{word}"), "nets");
});

test("footnote marks are not part of a name", () => {
  assert.deepEqual(parseName("Belkin†, M. A."), { family: "Belkin", given: "M. A." });
  assert.deepEqual(parseName("Shen, Y. R.‡,*"), { family: "Shen", given: "Y. R." });
  assert.deepEqual(parseName("Hanna Yousef *"), { family: "Yousef", given: "Hanna" });
  assert.deepEqual(parseName("Ada Lovelace<sup>1,2</sup>"), { family: "Lovelace", given: "Ada" });
  assert.deepEqual(parseName("Grace Hopper¹"), { family: "Hopper", given: "Grace" });
  assert.deepEqual(parseName("The Royal Society§"), { literal: "The Royal Society" });
  assert.equal(parseName("†"), null);
  const { author } = fromCrossref({ title: ["T"], author: [{ family: "Belkin†", given: "M. A." }, { name: "CERN*" }] });
  assert.deepEqual(author, [{ family: "Belkin", given: "M. A." }, { literal: "CERN" }]);
});

test("a byline without titles, degrees and stand-ins", () => {
  const cases = {
    "Sir Ken Robinson": [{ family: "Robinson", given: "Ken" }],
    "Dr. Jane Doe, MD, PhD, and Prof. John Roe": [
      { family: "Doe", given: "Jane" },
      { family: "Roe", given: "John" },
    ],
    "Dr. Seuss": [{ family: "Seuss", given: "Dr." }],
    "García, MD": [{ family: "García", given: "MD" }],
    "Drew Mrs": [{ family: "Mrs", given: "Drew" }],
    Administrator: [],
    "No Author": [],
  };
  for (const [line, names] of Object.entries(cases)) assert.deepEqual(parseByline(line), names, line);
  assert.deepEqual(institution("World Health Organization: WHO"), { literal: "World Health Organization" });
  assert.deepEqual(institution("Museum: MOMA"), { literal: "Museum: MOMA" });
});

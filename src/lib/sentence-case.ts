// Turn "The Structure of Scientific Revolutions" into "The structure of scientific revolutions".
// Nobody can tell every name from an ordinary word, so this only runs when the user asks and can check it.

import { squash, stripTags, type Textish } from "./text.ts";

const WORD = "[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N}'’]*";
/** Text in italics (often the name of a species), a tag, or a word. */
const PIECE = new RegExp(`<i>.*?</i>|</?\\w+>|${WORD}`, "gu");
/** "Bayesian", and also "U-Net" as a whole. */
const TERM = new RegExp(`${WORD}(?:-${WORD})*`, "gu");
/** A title starts, and starts again after a colon, a dash or the end of a sentence. "vs." ends nothing. */
const START = /^\P{L}*$|(?:[:?!\u2014]|\s\u2013|(?<!\b(?:etc|vol))(?<=\p{L}{3}|\d)\.)\s*["“‘'([¿¡]*$/u;

const PEOPLES =
  "African American Arab Argentine Asian Australian Austrian Belgian Brazilian British Buddhist Canadian Catholic " +
  "Chilean Christian Colombian Cuban Egyptian European Hindu Hispanic Indian Iranian Iraqi Islamic Israeli " +
  "Jewish Kenyan Latin Latino Latina Mexican Mediterranean Muslim Nigerian Pakistani Palestinian Peruvian Protestant " +
  "Scandinavian Scottish Syrian Swiss Taiwanese";
const DAYS_AND_MONTHS =
  "Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February April June July September October November December";
const MORE_NAMES =
  "World War I,World War II,First World War,Second World War,Cold War,Middle East,North America,Latin America,Saharan,New York,Los Angeles,San Francisco,Covid";
/** Symbols of chemical elements, but not those that are also short words, such as "In" and "As". */
const ELEMENTS =
  "Li Na Mg Al Si Cl Ar Ca Sc Ti Cr Mn Fe Co Ni Cu Zn Ga Ge Br Kr Rb Sr Zr Nb Mo Tc Ru Rh Pd Ag Cd Sn Sb Te Xe Cs Ba Hf Ta Re Ir Pt Au Hg Tl Pb Bi Rn Ra Ac Th Pa Pu Ce Pr Nd Pm Sm Eu Gd Tb Dy Er Tm Yb Lu";
/** Longer words that stay small in a title with capitals, and so say nothing about its style. */
const CONNECTING =
  /^(?:about|above|across|after|against|along|among|around|before|behind|below|beneath|beside|between|beyond|during|from|into|near|onto|over|than|that|through|toward|towards|under|until|upon|versus|with|within|without)$/i;

/** The names of all countries, continents and common languages, from the browser itself. */
function properNames() {
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const codes = letters.flatMap((a) => letters.map((b) => a + b));
  const regions = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  const languages = new Intl.DisplayNames("en", { type: "language", fallback: "none" });
  const found = [
    ...[...codes, "002", "142", "150", "419"].map((code) => regions.of(code)),
    ...codes.map((code) => languages.of(code.toLowerCase())),
  ];
  return [
    ...found.flatMap((name) => (name ? [name.replace(/ SAR .*| \(.*| - .*/, "")] : [])),
    ...PEOPLES.split(" "),
    ...DAYS_AND_MONTHS.split(" "),
    ...MORE_NAMES.split(","),
  ].filter((name) => !/^(?:Unknown|Pseudo)/.test(name));
}

let names: { exact: RegExp; loose: RegExp; spelled: Map<string, string> } | undefined;
function knownNames() {
  if (names) return names;
  // The longest first, so that "South Korea" is found before "Korea".
  const all = [...new Set(properNames())].sort((a, b) => b.length - a.length);
  const pattern = `(?<![\\p{L}\\p{N}])(?:${all.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`;
  return (names = {
    exact: new RegExp(pattern, "gu"),
    loose: new RegExp(pattern, "giu"),
    spelled: new Map(all.map((n) => [n.toLowerCase(), n])),
  });
}

/** Words that a text always writes with a capital, also in the middle of a sentence: "Darwin", "Bayesian". */
function namesIn(text: string) {
  const [names, ordinary] = [new Map<string, string>(), new Set<string>()];
  for (const m of text.matchAll(TERM)) {
    const word = m[0].replace(/['’]s$/, "");
    if (!/\p{Lu}/u.test(word)) ordinary.add(word);
    // Only after a word in lower case, so that headings and names of methods do not count.
    else if (/(?:^|[^\p{L}])\p{Ll}[\p{Ll}\p{N}]*,?[\s-]$/u.test(text.slice(Math.max(0, m.index - 30), m.index)))
      names.set(word.toLowerCase(), word);
  }
  for (const word of ordinary) names.delete(word);
  return names;
}

/** `abstract` helps to recognize names. A title that is in sentence case already comes back unchanged. */
export function sentenceCase(title: string, abstract?: Textish): string {
  const shown = stripTags(title);
  // A title such as "DNA" is not shouting.
  const shouting = !/\p{Ll}/u.test(shown) && shown.trim().split(/\s+/).length > 2;
  const long = (shown.match(TERM) ?? []).slice(1).filter((w) => /^\p{L}\p{Ll}{3}/u.test(w) && !CONNECTING.test(w));
  const capitals = long.filter((w) => /^\p{Lu}/u.test(w));
  if (!shouting && (!capitals.length || capitals.length < long.length * 0.7)) return title;

  const everyWord = /[\p{L}\p{N}] (?:Of|The|And|In|For|To|On|With|From|By) /u.test(shown);
  const { exact, loose, spelled } = knownNames();
  const evidence = namesIn(squash(stripTags(abstract)));
  const span = (m: RegExpExecArray, text: string) => ({ start: m.index, end: m.index + text.length, text });
  const kept = [
    ...[...title.matchAll(shouting ? loose : exact)].map((m) => span(m, spelled.get(m[0].toLowerCase()) ?? m[0])),
    ...[...title.matchAll(TERM)].flatMap((m) => {
      const name = evidence.get(m[0].replace(/['’]s$/i, "").toLowerCase());
      return name ? [span(m, name)] : [];
    }),
  ];

  return title.replace(PIECE, (word: string, at: number) => {
    if (word.startsWith("<")) return word;
    const known = kept.find((k) => at >= k.start && at < k.end);
    // The rest of the word, if any, is the "'s" after a name.
    if (known) {
      const from = at - known.start;
      return known.text.slice(from, from + word.length) + word.slice(known.end - at).toLowerCase();
    }
    const starts = START.test(stripTags(title.slice(0, at)));
    if (shouting) {
      const lower = word.toLowerCase();
      return starts || /^i(?:['’]|$)/.test(lower) ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    }
    if (starts || /^I['’]/.test(word) || ELEMENTS.split(" ").includes(word)) return word;
    // One letter is a symbol ("vitamin D"), except for the article in a title that capitalizes every word.
    if (word.length === 1) return word === "A" && everyWord ? "a" : word;
    // DNA, COVID, mRNA and McDonald have capitals for a reason.
    return /^\p{Lu}[^\p{Lu}\p{N}]*$/u.test(word) ? word.toLowerCase() : word;
  });
}

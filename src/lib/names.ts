// Read names, and write them in different ways.

import { squash, stripTags, type Textish } from "./text.ts";
import type { Institution, Name, Person } from "./types.ts";

// Pages and databases sometimes leave the mark of a footnote on a name: "Belkin†", "Hopper¹,*".
const MARKS = "[\\s,†‡§¶‖∥*∗⁎¹²³⁰⁴-⁹]+";
const AROUND = new RegExp(`^${MARKS}|${MARKS}$`, "g");
const withoutMarks = (name: Textish) =>
  squash(name)
    .replace(/<sup>.*?<\/sup>/gi, "")
    .replace(AROUND, "");

/** A person, or null without a family name. */
export function person(family: Textish, given?: Textish, suffix?: Textish): Person | null {
  const [last, first, ending] = [family, given, suffix].map(withoutMarks);
  return last ? { family: last, ...(first && { given: first }), ...(ending && { suffix: ending }) } : null;
}

export function institution(name: Textish): Institution | null {
  const whole = withoutMarks(name);
  // "World Health Organization: WHO" -> "World Health Organization"
  const [, long = "", short] = /^(.+): (\p{Lu}{2,})$/u.exec(whole) ?? [];
  const literal = short && (long.match(/\p{Lu}/gu) ?? []).join("") === short ? long : whole;
  return literal ? { literal } : null;
}

export const isPerson = (name: Name): name is Person => "family" in name;
export const lastName = (name: Name) => (isPerson(name) ? name.family : name.literal);

// ---- Read ----

const PARTICLE = /^(?:van|von|der|den|de|del|della|di|da|dos|du|la|le|ter|ten|zu|zur|af|al|el|bin|ibn|st\.?)$/i;
const SUFFIX = /^(?:jr\.?|sr\.?|ii|iii|iv)$/i;

// Pages often list a team or an institution as if it were a person.
const ORGANIZATION =
  /\b(?:team|group|consortium|collaboration|collective|universit\w+|institut\w*|organi[sz]ations?|associations?|committee|council|agency|departments?|ministry|foundation|society|centers?|centres?|network|commission|bureau|corporation|inc|ltd|llc|gmbh|contributors|authors|developers|editors|office|laborator\w+|federation|initiative|program|programme)\b/i;

/** "Yousef, Hanna", "Hanna Yousef", "Ludwig van Beethoven", "He, Kaiming, Jr." -> CSL name. */
export function parseName(value: Textish): Name | null {
  const text = withoutMarks(squash(value).replace(/;+$/, ""));
  if (!text) return null;
  if (text.includes(",")) {
    const parts = text.split(",").map(squash).filter(Boolean);
    const suffix = parts.length > 2 && SUFFIX.test(parts.at(-1)!) ? parts.pop() : undefined;
    return person(parts[0], parts.slice(1).join(" "), suffix);
  }
  const words = text.split(" ");
  if (words.length === 1 || ORGANIZATION.test(text)) return institution(text);
  const suffix = SUFFIX.test(words.at(-1)!) && words.length > 2 ? words.pop() : undefined;
  let split = words.length - 1;
  while (split > 1 && PARTICLE.test(words[split - 1]!)) split--;
  return person(words.slice(split).join(" "), words.slice(0, split).join(" "), suffix);
}

/** A name list typed or printed with ";", " and " or, for "First Last" names, commas. */
export function parseNames(value: Textish): Name[] {
  const text = squash(value).replace(/^by\s+/i, "");
  // "Centers for Disease Control and Prevention" is one author.
  if (ORGANIZATION.test(text) && !/[,;]/.test(text)) return [{ literal: text }];
  return text
    .split(/\s*;\s*|\s*,?\s+(?:and|&)\s+/)
    .flatMap((part) => {
      // "Ada Lovelace, Alan Turing" is two people. "Lovelace, Ada" is one.
      const pieces = part.split(/\s*,\s*/);
      return pieces.length > 1 && pieces.every((p) => p.includes(" ")) ? pieces : [part];
    })
    .map(parseName)
    .filter(Boolean);
}

const NOBODY =
  /^(?:(?:no|unknown) author|author|admin(?:istrator)?|root|user|unknown|anonymous|staff|editor|webmaster|guest|none|null|undefined|n\/?a)$/i;
const DEGREE =
  /,\s*(?:M\.?D|Ph\.?\s?D|D\.?O|R\.?N|M\.?P\.?H|M\.?B\.?A|M\.?Sc|B\.?Sc|R\.?D|D\.?D\.?S|J\.?D)\b\.?(?=\s*(?:[,;&]|and\s|$))/gi;

/** The line under a headline, as in "Dr. Jane Doe, MD, and Sir John Roe". Some sites fill in "admin" for nobody. */
export function parseByline(value: Textish): Name[] {
  const text = squash(value);
  // In "García, MD" the letters are initials.
  const names = /^[^,]*\s[^,]*,/.test(text) ? text.replace(DEGREE, "") : text;
  return parseNames(names)
    .filter((n) => !NOBODY.test(lastName(n)) && !/^https?:/.test(lastName(n)))
    .map((n) => {
      // One word after the title, as in "Dr. Seuss", is all there is of the name.
      const given = isPerson(n) && n.given?.replace(/^(?:(?:sir|dame|dr|prof|professor|mr|mrs|ms)\.?\s+)+/i, "");
      return given ? { ...n, given } : n;
    });
}

/** "PEREZ GARCIA" -> "Perez Garcia", but only when a whole author list is in capitals. */
export function fixCapitals(names: Name[]): Name[] {
  const people = names.filter(isPerson);
  const shouts = ({ family }: Person) => family.length > 3 && family === family.toUpperCase() && /\p{Lu}/u.test(family);
  if (!people.some(shouts) || !people.every((p) => shouts(p) || p.family.length <= 3)) return names;
  const lower = (t: string) =>
    t.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  return names.map((n) =>
    isPerson(n)
      ? { ...n, family: lower(n.family), ...(n.given && /\p{Lu}{4,}/u.test(n.given) && { given: lower(n.given) }) }
      : n,
  );
}

// ---- Write ----

/** "Jean-Pierre H." -> "J.-P. H." with periods, "JPH" without. */
export function initials(given: string | undefined, { period = ".", space = " ", hyphen = true } = {}) {
  return (
    stripTags(given)
      .replace(/\./g, ". ")
      // "AJ" is two initials written together, not a name.
      .replace(/(?<!\p{L})\p{Lu}{2,3}(?!\p{L})/gu, (pair) => [...pair].join(" "))
      .split(/\s+/)
      .filter(Boolean)
      .map((word) =>
        word
          .split(/[-\u2010\u2011]/)
          .filter(Boolean)
          .map((p) => p.charAt(0).toUpperCase() + period)
          .join(hyphen ? "-" : ""),
      )
      .join(space)
  );
}

/**
 * "AJ" -> "A. J." and "Mary J" -> "Mary J.". Databases often leave the periods out, and
 * without them BibTeX and others take "AJ" for a single name.
 */
export function spellInitials(given: string): string {
  return given
    .replace(/(?<![\p{L}\p{M}])\p{Lu}{1,3}(?![\p{L}\p{M}.'’])/gu, (run, at: number) =>
      at > 0 && /^(?:II|III|IV|JR|SR)$/.test(run) ? run : [...run].map((letter) => `${letter}.`).join(" "),
    )
    .replace(/(?<=(?<!\p{L})\p{Lu}\.)(?=\p{Lu})/gu, " ");
}

/** Write the parts a name has. An institution has only one. */
const write = (name: Name, parts: (person: Person) => (string | undefined)[], joiner: string) =>
  isPerson(name) ? parts(name).filter(Boolean).join(joiner) : name.literal;

export const NAME_STYLES = {
  "Last, First": (name) => write(name, (p) => [p.family, p.given, p.suffix], ", "),
  "Last, F.": (name) => write(name, (p) => [p.family, initials(p.given), p.suffix], ", "),
  "Last F": (name) =>
    write(name, (p) => [p.family, initials(p.given, { period: "", space: "", hyphen: false }), p.suffix], " "),
  "First Last": (name) => write(name, (p) => [p.given, p.family, p.suffix], " "),
  "F. Last": (name) => write(name, (p) => [initials(p.given), p.family, p.suffix], " "),
  Last: lastName,
} satisfies Record<string, (name: Name) => string>;

export type NameStyle = keyof typeof NAME_STYLES;

/** Join names: "A, B, and C". `lastComma` is the comma before the final word. */
export function joinNames(
  list: string[],
  {
    sep = ", ",
    and = "and",
    lastComma = "many",
  }: { sep?: string; and?: string; lastComma?: "always" | "many" | "never" } = {},
): string {
  if (list.length < 2) return list[0] ?? "";
  const comma = lastComma === "always" || (lastComma === "many" && list.length > 2);
  return `${list.slice(0, -1).join(sep)}${comma ? sep.trimEnd() : ""} ${and} ${list.at(-1)}`;
}

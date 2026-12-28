// Small text helpers. "Rich" text is escaped HTML that may contain only these inline tags.

const TAG = /<(\/?)(i|b|sub|sup)>/gi;
export type Tag = "i" | "b" | "sub" | "sup";

/** Values we can print. Missing ones print as nothing. */
export type Textish = string | number | null | undefined;

const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", "\u00a0"],
]);

export function decodeEntities(text: string) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES.get(code.toLowerCase()) ?? whole;
  });
}

/** Database text (HTML, JATS or MathML in places) to plain text with at most i, b, sub and sup tags. */
export function cleanMarkup(value: Textish): string {
  if (value == null) return "";
  let text = String(value);
  // Some records are escaped twice: "&amp;lt;i&amp;gt;".
  for (let i = 0; i < 2 && /&(?:amp;)?(?:lt|gt|amp|#)/i.test(text); i++) text = decodeEntities(text);
  text = decodeEntities(text)
    .replace(/<(\/?)(?:jats:)?(?:italic|em)\b[^>]*>/gi, "<$1i>")
    .replace(/<(\/?)(?:jats:)?(?:bold|strong)\b[^>]*>/gi, "<$1b>")
    .replace(
      /<(\/?)(?:jats:)?(i|b|sub|sup)\b[^>]*>/gi,
      (_, slash: string, tag: string) => `<${slash}${tag.toLowerCase()}>`,
    )
    .replace(/<\/?(?:jats:|mml:)?[a-z][\w:.-]*(?:\s[^<>]*)?\/?>/gi, (tag) =>
      /^<\/?(?:i|b|sub|sup)>$/.test(tag) ? tag : " ",
    )
    .replace(/<!--.*?-->/gs, "");
  return squash(balance(text)).normalize("NFC");
}

export const squash = (text: Textish) =>
  String(text ?? "")
    .replace(/[\u00ad\u200b\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Drop tags that are never opened or closed, so output is always well formed. */
function balance(text: string) {
  const open: RegExpExecArray[] = [];
  const drop = new Set<number>();
  for (const m of text.matchAll(TAG)) {
    if (!m[1]) open.push(m);
    else if (open.at(-1)?.[2] === m[2]) open.pop();
    else drop.add(m.index);
  }
  for (const m of open) drop.add(m.index);
  return drop.size ? text.replace(TAG, (tag, _s, _n, index: number) => (drop.has(index) ? "" : tag)) : text;
}

export const escapeHtml = (text: Textish) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Text that may contain inline tags, as rich text. Everything else is escaped. */
export function rich(text: Textish): string {
  const source = balance(String(text ?? ""));
  let out = "";
  let at = 0;
  for (const m of source.matchAll(TAG)) {
    out += escapeHtml(source.slice(at, m.index)) + m[0].toLowerCase();
    at = m.index + m[0].length;
  }
  return out + escapeHtml(source.slice(at));
}

/** Rich text back to plain text. */
export const plain = (html: Textish) => decodeEntities(String(html ?? "").replace(TAG, ""));

/** Inline tags removed from raw (unescaped) text. */
export const stripTags = (text: Textish) => String(text ?? "").replace(TAG, "");

/** Split raw text into runs: [{ text, tags: ["i"] }]. */
export function runs(text: Textish): { text: string; tags: Tag[] }[] {
  const source = balance(String(text ?? ""));
  const out: { text: string; tags: Tag[] }[] = [];
  const open: Tag[] = [];
  let at = 0;
  const push = (end: number) => end > at && out.push({ text: source.slice(at, end), tags: [...open] });
  for (const m of source.matchAll(TAG)) {
    push(m.index);
    if (m[1]) open.pop();
    else open.push(m[2]!.toLowerCase() as Tag);
    at = m.index + m[0].length;
  }
  push(source.length);
  return out;
}

export const foldAccents = (text: Textish) =>
  String(text ?? "")
    .replace(/ß/g, "ss")
    .replace(/[æÆ]/g, (c) => (c === "æ" ? "ae" : "Ae"))
    .replace(/[œŒ]/g, (c) => (c === "œ" ? "oe" : "Oe"))
    .replace(/[øØ]/g, (c) => (c === "ø" ? "o" : "O"))
    .replace(/[łŁ]/g, (c) => (c === "ł" ? "l" : "L"))
    .replace(/[đĐ]/g, (c) => (c === "đ" ? "d" : "D"))
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

/**
 * How alike two titles are, from 0 to 1, by shared words. A title inside a longer one counts
 * as the same ("Title" and "Title | Journal"), unless `whole` asks for both to match entirely.
 */
export function similarity(a: Textish, b: Textish, { whole = false } = {}) {
  const words = (t: Textish) =>
    new Set(
      foldAccents(stripTags(t))
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    );
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (whole ? x.size + y.size - shared : Math.min(x.size, y.size));
}

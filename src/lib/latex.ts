// Unicode to LaTeX, for classic BibTeX.

import { runs, stripTags, type Tag, type Textish } from "./text.ts";
import type { WriteOptions } from "./types.ts";

// prettier-ignore
const ACCENTS: Record<string, string> = {
  "\u0300": "`", "\u0301": "'", "\u0302": "^", "\u0303": "~", "\u0304": "=", "\u0306": "u", "\u0307": ".", "\u0308": '"',
  "\u030a": "r", "\u030b": "H", "\u030c": "v", "\u0323": "d", "\u0327": "c", "\u0328": "k", "\u0331": "b",
};

// prettier-ignore
const SYMBOLS: Record<string, string> = {
  "ß": "{\\ss}", "æ": "{\\ae}", "Æ": "{\\AE}", "œ": "{\\oe}", "Œ": "{\\OE}", "ø": "{\\o}", "Ø": "{\\O}", "å": "{\\aa}", "Å": "{\\AA}",
  "ł": "{\\l}", "Ł": "{\\L}", "ı": "{\\i}", "đ": "{\\dj}", "Đ": "{\\DJ}", "ð": "{\\dh}", "Ð": "{\\DH}", "þ": "{\\th}", "Þ": "{\\TH}",
  "\u2010": "-", "\u2011": "-", "\u2012": "--", "–": "--", "—": "---", "\u2015": "---", "‘": "`", "’": "'", "“": "``", "”": "''", "„": ",,", "…": "{\\ldots}",
  "\u00a0": "~", "\u2009": "\\,", "\u202f": "\\,", "¡": "!`", "¿": "?`", "§": "{\\S}", "©": "{\\textcopyright}", "®": "{\\textregistered}", "™": "{\\texttrademark}", "€": "{\\texteuro}", "£": "{\\pounds}",
  "°": "$^{\\circ}$", "±": "$\\pm$", "×": "$\\times$", "÷": "$\\div$", "−": "$-$", "·": "$\\cdot$", "≤": "$\\leq$", "≥": "$\\geq$", "≈": "$\\approx$", "≠": "$\\neq$", "∼": "$\\sim$", "∞": "$\\infty$", "→": "$\\rightarrow$", "←": "$\\leftarrow$", "↔": "$\\leftrightarrow$", "′": "$'$", "√": "$\\surd$", "∈": "$\\in$",
  "α": "$\\alpha$", "β": "$\\beta$", "γ": "$\\gamma$", "δ": "$\\delta$", "ε": "$\\varepsilon$", "ϵ": "$\\epsilon$", "ζ": "$\\zeta$", "η": "$\\eta$", "θ": "$\\theta$", "ι": "$\\iota$", "κ": "$\\kappa$", "λ": "$\\lambda$", "μ": "$\\mu$", "µ": "$\\mu$", "ν": "$\\nu$", "ξ": "$\\xi$", "π": "$\\pi$", "ρ": "$\\rho$", "σ": "$\\sigma$", "τ": "$\\tau$", "υ": "$\\upsilon$", "φ": "$\\varphi$", "ϕ": "$\\phi$", "χ": "$\\chi$", "ψ": "$\\psi$", "ω": "$\\omega$",
  "Γ": "$\\Gamma$", "Δ": "$\\Delta$", "Θ": "$\\Theta$", "Λ": "$\\Lambda$", "Ξ": "$\\Xi$", "Π": "$\\Pi$", "Σ": "$\\Sigma$", "Φ": "$\\Phi$", "Ψ": "$\\Psi$", "Ω": "$\\Omega$",
};

// prettier-ignore
const SPECIAL: Record<string, string> = { "\\": "{\\textbackslash}", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "%": "\\%", "#": "\\#", "_": "\\_", "~": "{\\textasciitilde}", "^": "{\\textasciicircum}" };

/** Characters LaTeX treats as commands, made literal. */
export const escapeLatex = (text: string) => text.replace(/[\\{}$&%#_~^]/g, (c) => SPECIAL[c]!);

function toAscii(text: string) {
  let out = "";
  for (const char of text.normalize("NFC")) {
    if (char <= "\u007f") {
      out += char;
      continue;
    }
    if (SYMBOLS[char]) {
      out += SYMBOLS[char];
      continue;
    }
    const [base = "", ...marks] = char.normalize("NFD");
    if (marks.length && base <= "\u007f" && marks.every((m) => ACCENTS[m])) {
      const letter = base === "i" ? "\\i" : base === "j" ? "\\j" : base;
      out += marks
        .map((mark) => ACCENTS[mark]!)
        .reduce(
          (inner, accent) => `{\\${accent}${/[a-z]/i.test(accent) || inner.length > 2 ? `{${inner}}` : inner}}`,
          letter,
        );
    } else {
      // Other scripts have no command. Modern LaTeX reads them as they are.
      out += char;
    }
  }
  return out;
}

const WRAP: Record<Tag, string> = { i: "\\textit", b: "\\textbf", sub: "\\textsubscript", sup: "\\textsuperscript" };

/** Field text for a .bib file. `ascii` replaces accents and symbols with commands. */
export function latex(text: Textish, { ascii = true } = {}): string {
  return runs(text)
    .map(({ text: part, tags }) =>
      tags.reduceRight(
        (inner, tag) => `${WRAP[tag]}{${inner}}`,
        ascii ? toAscii(escapeLatex(part)) : escapeLatex(part),
      ),
    )
    .join("");
}

/**
 * BibTeX styles change titles to lower case, which breaks "DNA" and "Markov".
 * "smart" puts braces around only the words that need them.
 */
export function latexTitle(
  title: string,
  { ascii = true, protect = "smart" }: Pick<WriteOptions, "ascii" | "protect"> = {},
): string {
  if (protect === "all") return `{${latex(title, { ascii })}}`;
  if (protect === "none") return latex(title, { ascii });
  const words = stripTags(title).match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? [];
  const long = words.slice(1).filter((w) => /^\p{L}{4,}/u.test(w));
  // In a sentence-case title, a capital in the middle marks a name.
  const sentenceCase = long.filter((w) => /^\p{Lu}/u.test(w)).length <= long.length / 2;
  let first = true;
  return runs(title)
    .map(({ text, tags }) => {
      const body = text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*|[^\p{L}\p{N}]+/gu, (token, offset: number) => {
        if (!/^[\p{L}\p{N}]/u.test(token)) return latex(token, { ascii });
        const word = token.replace(/[.'’-]+$/, "");
        const tail = latex(token.slice(word.length), { ascii });
        const starts = first || /[:.?!—–]\s*["“‘']?$/.test(text.slice(0, offset));
        first = false;
        const inner = /\p{Lu}/u.test(word.slice(1));
        const name = sentenceCase && !starts && /^\p{Lu}/u.test(word);
        return (inner || name ? `{${latex(word, { ascii })}}` : latex(word, { ascii })) + tail;
      });
      return tags.reduceRight((acc, tag) => `${WRAP[tag]}{${acc}}`, body);
    })
    .join("");
}

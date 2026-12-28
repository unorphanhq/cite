// Read, compare and name dates.

import { squash, type Textish } from "./text.ts";
import type { CslDate, DateParts, Reference } from "./types.ts";

/** "2011", "2011-06", "2011/6/3", "2021 Jan 21", "3 January 2017", "June 2011" -> CSL date. */
export function parseDate(value: Textish): CslDate | undefined {
  const text = squash(value);
  if (!text) return undefined;
  let m = /^(1[4-9]\d\d|20\d\d)([01]\d)([0-3]\d)$/.exec(text);
  if (m) return dateParts(m[1]!, m[2], m[3]);
  m = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?(?=$|[T\s])/.exec(text);
  if (m && (m[2] || text.length === 4 || !/[a-z]/i.test(text))) return dateParts(m[1]!, m[2], m[3]);
  const year = /\b(1[4-9]\d\d|20\d\d)\b/.exec(text)?.[1];
  if (!year) return undefined;
  const month = MONTHS.findIndex((name) => new RegExp(`\\b${name.slice(0, 3)}[a-z]*\\b`, "i").test(text)) + 1;
  if (!month) {
    m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(text);
    // 03/04/2020 is ambiguous, so keep only what is certain.
    return m && +m[1]! > 12
      ? dateParts(m[3]!, m[2], m[1])
      : m && +m[2]! > 12
        ? dateParts(m[3]!, m[1], m[2])
        : dateParts(year);
  }
  const day = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(text.replace(year, ""))?.[1];
  return dateParts(year, month, day);
}

type Part = string | number | null | undefined;

/** A date, down to the last part that makes sense. */
export function dateParts(year: string | number, month?: Part, day?: Part): CslDate {
  const parts: DateParts = [+year];
  const [m, d] = [Number(month), Number(day)];
  if (m >= 1 && m <= 12) {
    parts.push(m);
    if (d >= 1 && d <= 31) parts.push(d);
  }
  return { "date-parts": [parts] };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const monthName = (month: number | undefined) => (month && MONTHS[month - 1]) || "";

export function date(item: Reference, field: "issued" | "accessed" = "issued") {
  const [year, month, day]: Partial<DateParts> = item[field]?.["date-parts"][0] ?? [];
  return { year: year || undefined, month: month || undefined, day: day || undefined };
}

export function today(now = new Date()): CslDate {
  return { "date-parts": [[now.getFullYear(), now.getMonth() + 1, now.getDate()]] };
}

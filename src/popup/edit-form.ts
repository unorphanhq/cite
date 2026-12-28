// Correct the details of a work by hand.

import { date, parseDate } from "../lib/dates.ts";
import { doiUrl, typedDoi } from "../lib/ids.ts";
import { institution, isPerson, lastName, NAME_STYLES, parseName } from "../lib/names.ts";
import { clean } from "../lib/reference.ts";
import { sentenceCase } from "../lib/sentence-case.ts";
import type { Name, Reference, WorkType } from "../lib/types.ts";
import { el } from "../ui.ts";
import { say } from "./session.ts";

const TYPES: Partial<Record<WorkType, string>> = {
  "article-journal": "Journal article",
  "paper-conference": "Conference paper",
  chapter: "Book chapter",
  book: "Book",
  article: "Preprint",
  thesis: "Thesis",
  report: "Report",
  webpage: "Web page",
  "article-newspaper": "News article",
  "article-magazine": "Magazine article",
  dataset: "Dataset",
  software: "Software",
  standard: "Standard",
  "entry-encyclopedia": "Encyclopedia entry",
  document: "Other",
};

/** Fields of the form whose text goes into the reference as it is. */
type TextField = "title" | "container-title" | "volume" | "issue" | "page" | "number" | "publisher" | "URL";
type Change = (next: Reference, text: string) => void;

export function editForm(current: () => Reference, onChange: (changed: Reference) => void) {
  const start = current();
  const written = date(start);
  const names = (list: Name[] | undefined) => (list ?? []).map(NAME_STYLES["Last, First"]).join("\n");
  const fields: HTMLElement[] = [];
  const field = (
    key: string,
    label: string,
    value: string | undefined,
    set: Change,
    { wide, area, options }: { wide?: boolean; area?: number; options?: Record<string, string> } = {},
  ) => {
    const id = `edit-${key}-${Math.random().toString(36).slice(2, 7)}`;
    const input = options
      ? el("select", { id }, ...Object.entries(options).map(([v, name]) => el("option", { value: v }, name)))
      : area
        ? el("textarea", { id, rows: area })
        : el("input", { id, type: "text" });
    input.value = value ?? "";
    input.addEventListener("input", () => {
      const next = { ...current() };
      const text = input.value.trim();
      set(next, text);
      onChange(clean(next));
    });
    fields.push(el("div", { class: wide ? "wide" : "" }, el("label", { htmlFor: id }, label), input));
    return input;
  };
  const text = (key: TextField, label: string, layout: { wide?: boolean; area?: number } = {}) =>
    field(key, label, start[key], (next, value) => (next[key] = value), layout);
  // An institution stays whole when another line changes.
  const whole = new Set((start.author ?? []).filter((n) => !isPerson(n)).map(lastName));
  const setAuthors: Change = (next, value) =>
    (next.author = value
      .split("\n")
      .map((line) => (whole.has(line.trim()) ? institution(line) : parseName(line)))
      .filter(Boolean));
  // The web address is often only the link for the DOI. It then has to change with it.
  const setDoi: Change = (next, value) => {
    const follows = next.DOI && next.URL === doiUrl(next.DOI);
    next.DOI = typedDoi(value);
    if (follows && next.DOI) address.value = next.URL = doiUrl(next.DOI);
  };

  field("type", "Type", start.type in TYPES ? start.type : "document", (next, type) => (next.type = type as WorkType), {
    wide: true,
    options: TYPES,
  });
  const title = text("title", "Title", { wide: true, area: 2 });
  // German writes every noun with a capital, also in the middle of a sentence.
  if (!/^(?:de|ger)/i.test(start.language ?? "")) title.after(sentenceCaseButton(title, () => current().abstract));
  field("author", "Authors, one per line: Last, First", names(start.author), setAuthors, { wide: true, area: 3 });
  text("container-title", "Journal, book or site", { wide: true });
  field(
    "issued",
    "Date",
    [written.year, written.month, written.day]
      .filter(Boolean)
      .map((n) => String(n).padStart(2, "0"))
      .join("-"),
    (next, value) => (next.issued = parseDate(value)),
  );
  text("volume", "Volume");
  text("issue", "Issue");
  text("page", "Pages");
  text("number", "Article number");
  text("publisher", "Publisher");
  field("DOI", "DOI", start.DOI, setDoi, { wide: true });
  const address = text("URL", "Web address", { wide: true });
  return el("details", {}, el("summary", {}, "Edit details"), el("div", { class: "fields" }, ...fields));
}

/** APA and Vancouver print titles in sentence case. We cannot know every name, so the user asks for it and checks. */
function sentenceCaseButton(
  title: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  abstract: () => string | undefined,
) {
  let before: string | undefined;
  const button = el("button", { type: "button", onclick }, "Use sentence case");
  const show = (undo: string | undefined) => {
    before = undo;
    button.textContent = undo === undefined ? "Use sentence case" : "Undo sentence case";
  };
  const set = (value: string) => {
    title.value = value;
    title.dispatchEvent(new Event("input"));
  };
  function onclick() {
    const old = title.value;
    if (before !== undefined) return set(before);
    const changed = sentenceCase(old, abstract());
    if (changed === old) return say("This title already looks like sentence case.");
    set(changed);
    show(old);
    say("Check that names still have their capitals.");
  }
  // Undo is for the change we made. After typing, it would take the user's own words away.
  title.addEventListener("input", () => show(undefined));
  return button;
}

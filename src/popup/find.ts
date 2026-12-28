// Look works up by identifier or title.

import { addToList } from "../browser/store.ts";
import { searchTitle } from "../lib/databases/crossref.ts";
import { messageOf } from "../lib/errors.ts";
import { parseIdentifiers } from "../lib/ids.ts";
import { noticesFor, resolveMany } from "../lib/resolve.ts";
import { rich } from "../lib/text.ts";
import type { Identifier } from "../lib/types.ts";
import { $, el, richNodes } from "../ui.ts";
import { setCount } from "./list.ts";
import { byline, richPlain } from "./output.ts";
import { currentOptions } from "./session.ts";
import { show } from "./tabs.ts";
import { drawWork, loading, replaceWith } from "./work.ts";

$("#query").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $<HTMLFormElement>("#find").requestSubmit();
  }
});

$("#find").addEventListener("submit", async (event) => {
  event.preventDefault();
  const root = $("#find-result");
  const query = $<HTMLTextAreaElement>("#query").value.trim();
  if (!query) return;
  const button = $<HTMLButtonElement>("#find button");
  if (button.disabled) return; // Enter still submits while a search is running.
  button.disabled = true;
  try {
    const identifiers = parseIdentifiers(query);
    const [first] = identifiers;
    if (identifiers.length > 1) await findMany(root, identifiers);
    else if (first) await replaceWith(root, first);
    else if (/^(?:https?:\/\/|www\.)\S+$/i.test(query)) {
      root.replaceChildren(
        el(
          "div",
          { class: "notice warn" },
          "This link does not contain an identifier we recognise. Open the page and open this popup there.",
        ),
      );
    } else await findByTitle(root, query);
  } finally {
    button.disabled = false;
  }
});

async function findMany(root: HTMLElement, identifiers: Identifier[]) {
  const { items, failed } = await resolveMany(identifiers, currentOptions(), {
    onProgress: (n, all) => loading(root, `Looking up ${n} of ${all}…`),
    // Saved one by one, because clicking outside the popup closes it.
    onItem: async (item) => setCount((await addToList([item])).length),
  });
  const retracted = items.filter((i) => i._?.retracted);
  root.replaceChildren(
    el(
      "div",
      { class: "notice" },
      `Added ${items.length} of ${identifiers.length} to your list.`,
      items.length > 0 && el("button", { onclick: () => show($("#tab-list")) }, "Open the list"),
    ),
    ...retracted.map((i) => el("div", { class: "notice danger" }, `Retracted: ${richPlain(i.title)}`)),
    ...failed.map((f) => el("div", { class: "notice warn" }, `${f.value}: ${f.message}`)),
  );
}

async function findByTitle(root: HTMLElement, query: string) {
  loading(root, "Searching by title. This can take a while…");
  try {
    const found = await searchTitle(query, currentOptions());
    if (!found.length) throw new Error("No match. Check the spelling, or paste the DOI.");
    root.replaceChildren(
      el("div", { class: "hint" }, "Choose the right one:"),
      el(
        "ul",
        { class: "choices" },
        ...found.map((item) =>
          el(
            "li",
            {},
            el(
              "button",
              { onclick: () => drawWork(root, item, noticesFor(item)) },
              richNodes(rich(item.title)),
              el("small", {}, byline(item)),
            ),
          ),
        ),
      ),
    );
  } catch (error) {
    root.replaceChildren(el("div", { class: "notice warn" }, messageOf(error)));
  }
}

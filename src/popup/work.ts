// One work: what it is, warnings about it, its citation and a form to correct it.

import { addToList } from "../browser/store.ts";
import { lookup } from "../lib/databases/lookup.ts";
import { messageOf } from "../lib/errors.ts";
import { noticesFor } from "../lib/resolve.ts";
import { rich } from "../lib/text.ts";
import type { Identifier, Notice, Reference } from "../lib/types.ts";
import { el, richNodes } from "../ui.ts";
import { editForm } from "./edit-form.ts";
import { setCount } from "./list.ts";
import { byline, outputPanel } from "./output.ts";
import { currentOptions, store } from "./session.ts";

export const loading = (root: HTMLElement, message: string) =>
  root.replaceChildren(el("div", { class: "loading", role: "status" }, message));

export function drawWork(root: HTMLElement, start: Reference, notices: Notice[]) {
  let item = start;
  const heading = el("h1");
  const line = el("p");
  const source = el(
    "p",
    {},
    item._?.source === "this page" ? "Read from this page" : `Checked against ${item._?.source ?? "a database"}`,
  );
  const save = el(
    "button",
    {
      onclick: () => store(async () => setCount((await addToList([item])).length), "Saved to your list"),
    },
    "Save to list",
  );
  const panel = outputPanel(() => [item], [save]);

  function refresh() {
    heading.replaceChildren(richNodes(rich(item.title ?? "Untitled")));
    line.textContent = byline(item);
    panel.draw();
  }

  root.replaceChildren(
    ...notices.map(({ level, text, doi }) =>
      el(
        "div",
        { class: `notice ${level}` },
        text,
        doi &&
          el("button", { onclick: () => replaceWith(root, { kind: "doi", value: doi }) }, "Use the published version"),
      ),
    ),
    el("div", { class: "work" }, heading, line, source),
    panel.node,
    editForm(
      () => item,
      (changed) => {
        item = changed;
        source.textContent = "Edited by you";
        refresh();
      },
    ),
  );
  refresh();
}

/** Look a work up and show it in the place of what is there now. */
export async function replaceWith(root: HTMLElement, identifier: Identifier) {
  loading(root, "Looking it up…");
  try {
    const item = await lookup(identifier, currentOptions());
    drawWork(root, item, noticesFor(item));
  } catch (error) {
    root.replaceChildren(el("div", { class: "notice warn" }, messageOf(error)));
  }
}

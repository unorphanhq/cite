// The saved list.

import { loadList, removeFromList, replaceList } from "../browser/store.ts";
import { sameKey } from "../lib/reference.ts";
import { rich } from "../lib/text.ts";
import { $, el, richNodes } from "../ui.ts";
import { byline, outputPanel, richPlain } from "./output.ts";
import { store } from "./session.ts";

export const setCount = (n: number) => ($("#count").textContent = String(n || ""));

export async function drawList() {
  const root = $("#view-list");
  const list = await loadList();
  setCount(list.length);
  if (!list.length) {
    root.replaceChildren(
      el(
        "div",
        { class: "empty" },
        el("strong", {}, "Your list is empty"),
        "Save references here to copy or download them together.",
      ),
    );
    return;
  }
  const change = (action: () => Promise<unknown>) =>
    store(async () => {
      await action();
      await drawList();
    });
  const clear = el(
    "button",
    {
      class: "quiet",
      onclick: () =>
        store(async () => {
          await replaceList([]);
          await drawList();
          root.prepend(
            el(
              "div",
              { class: "notice" },
              "List cleared.",
              el("button", { onclick: () => change(() => replaceList(list)) }, "Undo"),
            ),
          );
        }),
    },
    "Clear list",
  );
  root.replaceChildren(
    el(
      "ul",
      { class: "saved" },
      ...list.map((item) =>
        el(
          "li",
          {},
          el(
            "div",
            {},
            richNodes(rich(item.title ?? "Untitled")),
            el("small", {}, [item._?.retracted && "RETRACTED", byline(item)].filter(Boolean).join(" · ")),
          ),
          el(
            "button",
            {
              class: "quiet",
              "aria-label": `Remove ${richPlain(item.title)}`,
              onclick: () => change(() => removeFromList(sameKey(item))),
            },
            "Remove",
          ),
        ),
      ),
    ),
    outputPanel(() => list, [clear]).node,
  );
}

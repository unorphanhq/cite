// The popup opens with a citation for this page.

import { api } from "./browser/api.ts";
import { readTab } from "./browser/read-page.ts";
import { loadList } from "./browser/store.ts";
import { messageOf } from "./lib/errors.ts";
import { resolvePage } from "./lib/resolve.ts";
import type { Notice } from "./lib/types.ts";
import "./popup/find.ts";
import { setCount } from "./popup/list.ts";
import { currentOptions } from "./popup/session.ts";
import { show } from "./popup/tabs.ts";
import { drawWork, loading } from "./popup/work.ts";
import { $, el } from "./ui.ts";

$("#settings").addEventListener("click", () => {
  void api.runtime.openOptionsPage();
  window.close();
});

async function citePage() {
  const root = $("#page-result");
  loading(root, "Finding the reference…");
  try {
    await citeTab(root);
  } catch (error) {
    nothingFound(root, "This page could not be cited", [
      { level: "warn", text: `Something went wrong: ${messageOf(error)}` },
    ]);
  }
}

async function citeTab(root: HTMLElement) {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const raw = tab?.id === undefined ? null : await readTab(tab.id);
  const { item, notices } = await resolvePage(raw, tab ?? {}, currentOptions());
  if (item) drawWork(root, item, notices);
  else nothingFound(root, tab?.url ? "No reference found on this page" : "This page could not be read", notices);
}

function nothingFound(root: HTMLElement, title: string, notices: Notice[]) {
  root.replaceChildren(
    ...notices.map((n) => el("div", { class: `notice ${n.level}` }, n.text)),
    el("div", { class: "empty" }, el("strong", {}, title), "You can also copy a DOI or title and look it up."),
    el(
      "div",
      { class: "row" },
      el("button", { class: "primary", onclick: () => show($("#tab-find"), false) }, "Look it up"),
    ),
  );
}

setCount((await loadList()).length);
await citePage();

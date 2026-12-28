// The keyboard shortcut and the right-click menu: copy a citation without opening the popup.

import { api } from "./browser/api.ts";
import { type CopyRequest, copyText } from "./browser/clipboard.ts";
import { readTab } from "./browser/read-page.ts";
import { loadSettings, toOptions } from "./browser/store.ts";
import { lookup } from "./lib/databases/lookup.ts";
import { date } from "./lib/dates.ts";
import { messageOf } from "./lib/errors.ts";
import { findFormat, write } from "./lib/formats/index.ts";
import { idsFromUrl, parseIdentifiers } from "./lib/ids.ts";
import { lastName } from "./lib/names.ts";
import { noticesFor, resolvePage } from "./lib/resolve.ts";
import type { Identifier, LookupOptions, Notice, Reference } from "./lib/types.ts";

/** A tab we can act on. Clicks inside other extensions' pages come without one. */
type Tab = chrome.tabs.Tab & { id: number };
const usable = (tab: chrome.tabs.Tab | undefined): tab is Tab => tab?.id !== undefined;

type Find = (options: LookupOptions) => Promise<{ item: Reference; warning?: string }>;

api.runtime.onInstalled.addListener(async () => {
  await api.contextMenus.removeAll();
  // One item for everything. Right-clicking a link on a Mac also selects its text, and
  // browsers move an extension's items into a submenu when more than one applies.
  api.contextMenus.create({ id: "cite", title: "Copy citation", contexts: ["page", "link", "selection"] });
});

api.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "copy-citation") return;
  const target = tab ?? (await api.tabs.query({ active: true, currentWindow: true }))[0];
  if (usable(target)) await copyFor(target, (options) => fromPage(target, options));
});

api.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!usable(tab)) return;
  const { linkUrl, selectionText } = info;
  if (!linkUrl && !selectionText) return copyFor(tab, (options) => fromPage(tab, options));
  const ids = idsFromUrl(linkUrl);
  const [linked] = (["doi", "arxiv", "pmid", "pmcid", "pii"] as const).flatMap((kind) =>
    ids[kind] ? { kind, value: ids[kind] } : [],
  );
  const problem = linkUrl
    ? "This link does not lead to a DOI, arXiv or PubMed page we recognise."
    : "The selected text holds no DOI, arXiv ID, PubMed ID or ISBN. To cite this page, click elsewhere first.";
  await copyFor(tab, (options) => one(linked ?? parseIdentifiers(selectionText)[0], options, problem));
});

async function fromPage(tab: Tab, options: LookupOptions) {
  const { item, notices } = await resolvePage(await readTab(tab.id), tab, options);
  if (!item) throw new Error(notices[0]?.text ?? "No reference found here. Open the popup to look it up.");
  return { item, warning: firstWarning(notices) };
}

const firstWarning = (notices: Notice[]) => notices.find((n) => n.level === "danger" || n.level === "warn")?.text;

async function one(identifier: Identifier | undefined, options: LookupOptions, problem: string) {
  if (!identifier) throw new Error(problem);
  const item = await lookup(identifier, options);
  return { item, warning: firstWarning(noticesFor(item)) };
}

async function copyFor(tab: Tab, find: Find) {
  badge(tab, "…", "#5b6472");
  try {
    const settings = await loadSettings();
    const { item, warning } = await find(toOptions(settings));
    const { text, html } = write([item], settings.format, toOptions(settings));
    await copy(text, html);
    const [first] = item.author ?? item.editor ?? [];
    const label = [first && lastName(first), date(item).year].filter(Boolean).join(" ") || "Citation";
    badge(tab, warning ? "!" : "✓", warning ? "#a5520a" : "#1d6b4f");
    await toast(tab, `Copied ${findFormat(settings.format, settings.templates).name}: ${label}`, warning);
  } catch (error) {
    badge(tab, "!", "#b3261e");
    await toast(tab, "Nothing copied", messageOf(error));
  }
}

const timers = new Map<number, ReturnType<typeof setTimeout>>();
function badge(tab: Tab, text: string, color: string) {
  const quiet = () => {}; // The tab may have closed.
  api.action.setBadgeBackgroundColor({ tabId: tab.id, color }).catch(quiet);
  api.action.setBadgeText({ tabId: tab.id, text }).catch(quiet);
  clearTimeout(timers.get(tab.id));
  if (text !== "…")
    timers.set(
      tab.id,
      setTimeout(() => api.action.setBadgeText({ tabId: tab.id, text: "" }).catch(quiet), 4000),
    );
}

async function toast(tab: Tab, message: string, detail?: string) {
  try {
    await api.scripting.executeScript({ target: { tabId: tab.id }, func: showToast, args: [message, detail ?? ""] });
  } catch {
    // The badge has already said whether it worked.
  }
}

/** Runs inside the page. */
function showToast(message: string, detail: string) {
  document.getElementById("copy-citation-toast")?.remove();
  const host = document.createElement("div");
  host.id = "copy-citation-toast";
  host.setAttribute("role", "status");
  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;z-index:2147483647;right:20px;bottom:20px;max-width:360px;padding:12px 16px;border-radius:8px;background:#16211c;color:#f4f6f3;font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgb(0 0 0/.28)";
  const strong = document.createElement("strong");
  strong.style.fontWeight = "600";
  strong.textContent = message;
  box.append(strong);
  if (detail) {
    const line = document.createElement("div");
    line.style.cssText = "margin-top:4px;color:#f3c98b";
    line.textContent = detail;
    box.append(line);
  }
  host.attachShadow({ mode: "open" }).append(box);
  document.documentElement.append(host);
  setTimeout(() => host.remove(), detail ? 7000 : 2500);
}

/** A Chrome service worker has no clipboard, so a hidden page does the copying. */
async function copyInHiddenPage(text: string, html: string | null): Promise<boolean> {
  // One can be left over when Chrome stopped this worker halfway through.
  if (!(await api.offscreen.hasDocument())) {
    await api.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [api.offscreen.Reason.CLIPBOARD],
      justification: "Copy the citation the user asked for.",
    });
  }
  try {
    return await api.runtime.sendMessage<CopyRequest, boolean>({ target: "offscreen", text, html });
  } finally {
    await api.offscreen.closeDocument();
  }
}

let hidden: Promise<unknown> = Promise.resolve();
async function copy(text: string, html: string | null) {
  if (api.offscreen) {
    // Chrome allows one hidden page at a time, so copies take turns.
    const copied = hidden.then(
      () => copyInHiddenPage(text, html),
      () => copyInHiddenPage(text, html),
    );
    hidden = copied;
    if (!(await copied)) throw new Error("The browser did not allow copying. Open the popup and use Copy.");
    return;
  }
  await copyText(text, html);
}

// Shared by the popup and the settings page.

import { allFormats } from "./lib/formats/index.ts";
import { decodeEntities } from "./lib/text.ts";
import type { CustomFormat } from "./lib/types.ts";

/** An element of our own page. The caller names its kind when it needs more than HTMLElement. */
export function $<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`This page has no ${selector}.`);
  return found;
}

type Prop = string | number | boolean | null | undefined | ((event: Event) => unknown);
type Child = Node | string | false | null | undefined;

/** Build an element: el("button", { class: "quiet", onclick }, "Remove"). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, Prop> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === "function") node.addEventListener(name.slice(2), value);
    else if (name in node && name !== "list") Object.assign(node, { [name]: value });
    else if (value != null) node.setAttribute(name, String(value));
  }
  if (typeof props.class === "string") node.className = props.class;
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

/** Show rich text without ever parsing it as HTML: only i, b, sub and sup become elements. */
export function richNodes(html: string) {
  const root = document.createDocumentFragment();
  let at: Node = root;
  for (const part of html.split(/(<\/?(?:i|b|sub|sup)>)/)) {
    const tag = /^<(\/?)(\w+)>$/.exec(part);
    if (!tag) at.appendChild(document.createTextNode(decodeEntities(part)));
    else if (tag[1]) at = at.parentNode ?? root;
    else at = at.appendChild(document.createElement(tag[2]!));
  }
  return root;
}

export function fillFormats(select: HTMLSelectElement, templates: CustomFormat[], chosen: string) {
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const [id, format] of allFormats(templates)) {
    const group = groups.get(format.group) ?? el("optgroup", { label: format.group });
    groups.set(format.group, group);
    group.append(el("option", { value: id }, format.name));
  }
  select.replaceChildren(...groups.values());
  select.value = chosen;
  if (!select.value) select.value = "bibtex";
}

export function download(text: string, name: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const link = el("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

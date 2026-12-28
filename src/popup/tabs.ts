import { $ } from "../ui.ts";
import { drawList } from "./list.ts";

const tabs = [...document.querySelectorAll<HTMLElement>("[role=tab]")];
export function show(tab: HTMLElement, focus = false) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    $(`#${t.getAttribute("aria-controls")}`).hidden = !on;
  }
  if (focus) tab.focus();
  if (tab.id === "tab-find") $("#query").focus();
  if (tab.id === "tab-list") void drawList();
}
for (const [i, tab] of tabs.entries()) {
  tab.addEventListener("click", () => show(tab));
  tab.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step) show(tabs[(i + step + tabs.length) % tabs.length]!, true);
  });
}

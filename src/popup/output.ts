// Show references in a format, for one work and for the whole list.

import { copyText } from "../browser/clipboard.ts";
import { date } from "../lib/dates.ts";
import { messageOf } from "../lib/errors.ts";
import { fileName, findFormat, write, type Written } from "../lib/formats/index.ts";
import { TemplateError } from "../lib/formats/template.ts";
import { lastName } from "../lib/names.ts";
import { rich } from "../lib/text.ts";
import type { Reference } from "../lib/types.ts";
import { download, el, fillFormats, richNodes } from "../ui.ts";
import { currentOptions, currentSettings, rememberFormat, say } from "./session.ts";

/** The citation in a format of choice, with buttons to copy and download it. */
export function outputPanel(getItems: () => Reference[], extra: Node[] = []) {
  const select = el("select", { "aria-label": "Format" });
  const settings = currentSettings();
  fillFormats(select, settings.templates, settings.format);
  const output = el("div", { class: "output", tabIndex: 0, role: "region", "aria-label": "Citation" });
  const inText = el("div", { class: "intext" });
  let result: Written | null = null;

  function draw() {
    try {
      result = write(getItems(), select.value, currentOptions());
    } catch (error) {
      result = null;
      output.replaceChildren(
        error instanceof TemplateError
          ? `This format has a mistake: ${error.message} Fix it in Settings.`
          : `This could not be written in this format. ${messageOf(error)}`,
      );
      inText.replaceChildren();
      return;
    }
    output.classList.toggle("code", findFormat(select.value, settings.templates).kind !== "style");
    output.replaceChildren(result.html ? richNodes(result.html) : result.text);
    inText.hidden = !result.inText;
    const { inText: short } = result;
    inText.replaceChildren(
      ...(short
        ? [el("span", {}, "In the text: ", short), el("button", { class: "quiet", onclick: () => copy(short) }, "Copy")]
        : []),
    );
  }

  async function copy(text: string, html?: string | null) {
    try {
      await copyText(text, html);
      say("Copied");
    } catch {
      say("The browser did not allow copying. Select the text and copy it yourself.");
    }
  }

  select.addEventListener("change", () => {
    draw();
    void rememberFormat(select.value);
  });
  draw();
  const node = el(
    "div",
    { style: "display:grid;gap:10px" },
    select,
    output,
    inText,
    el(
      "div",
      { class: "row" },
      el("button", { class: "primary", onclick: () => result && copy(result.text, result.html) }, "Copy"),
      el(
        "button",
        {
          onclick: () => result && download(result.text, fileName(getItems(), result.extension, settings), result.mime),
        },
        "Download",
      ),
      ...extra,
    ),
  );
  return { node, draw };
}

/** "Yousef, Boukallel · Sensors and Actuators · 2011" */
export const byline = (item: Reference) => {
  const names = (item.author ?? item.editor ?? []).map(lastName);
  const who = names.length > 3 ? `${names[0]} and ${names.length - 1} others` : names.join(", ");
  return [who, richPlain(item["container-title"] ?? item.publisher), date(item).year].filter(Boolean).join(" · ");
};
export const richPlain = (text: string | undefined) => richNodes(rich(text)).textContent ?? "";

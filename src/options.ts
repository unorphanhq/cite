import { api } from "./browser/api.ts";
import { loadSettings, saveSettings, toOptions } from "./browser/store.ts";
import { messageOf } from "./lib/errors.ts";
import { FIELDS, FILTERS, PRESETS, renderTemplate } from "./lib/formats/template.ts";
import { citeKey } from "./lib/key.ts";
import { NAME_STYLES } from "./lib/names.ts";
import type { CustomFormat, Reference, Settings } from "./lib/types.ts";
import { $, el, fillFormats, richNodes } from "./ui.ts";

const EXAMPLE: Reference = {
  type: "article-journal",
  title: "Tactile sensing for dexterous in-hand manipulation in robotics—A review",
  author: [
    { family: "Yousef", given: "Hanna" },
    { family: "Boukallel", given: "Mehdi" },
    { family: "Althoefer", given: "Kaspar" },
  ],
  "container-title": "Sensors and Actuators A: Physical",
  issued: { "date-parts": [[2011, 6]] },
  volume: "167",
  issue: "2",
  page: "171-187",
  DOI: "10.1016/j.sna.2011.02.038",
  URL: "https://doi.org/10.1016/j.sna.2011.02.038",
  ISSN: "0924-4247",
  publisher: "Elsevier BV",
};

let settings = await loadSettings();

let timer: ReturnType<typeof setTimeout> | undefined;
/** Whether it worked. It fails when the browser's storage is full. */
async function save(change: Partial<Settings>): Promise<boolean> {
  const note = $("#saved");
  clearTimeout(timer);
  try {
    settings = await saveSettings(change);
  } catch {
    note.textContent = "Not saved. The browser's storage may be full.";
    note.scrollIntoView({ block: "center" });
    return false;
  }
  note.textContent = "Saved.";
  timer = setTimeout(() => (note.textContent = ""), 2000);
  return true;
}

fillFormats($<HTMLSelectElement>("#format"), settings.templates, settings.format);
for (const input of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-setting]")) {
  const name = input.dataset.setting as keyof Settings;
  const box = input instanceof HTMLInputElement && input.type === "checkbox" ? input : null;
  if (box) box.checked = Boolean(settings[name]);
  else if (name !== "format") input.value = settings[name] as string;
  input.addEventListener("input", () => {
    void save({ [name]: box ? box.checked : input.value });
    if (name === "keyPattern") previewKey(input.value);
  });
}
const previewKey = (pattern: string) => ($("#key-preview").textContent = citeKey(EXAMPLE, pattern));
previewKey(settings.keyPattern);

const commands = await api.commands.getAll();
const labels: Record<string, string> = { "copy-citation": "Copy citation", _execute_action: "Open the popup" };
$("#shortcuts").replaceChildren(
  ...commands.flatMap(({ name = "", shortcut }) =>
    labels[name] ? el("span", {}, `${labels[name]} `, el("kbd", {}, shortcut || "not set")) : [],
  ),
);
$("#shortcut-help").textContent =
  "getBrowserInfo" in api.runtime // Only Firefox has it.
    ? "Change them in Add-ons and themes: open the gear menu and choose Manage Extension Shortcuts."
    : "Change them at chrome://extensions/shortcuts.";

// ---- My formats ----

let editing: CustomFormat | null = null;

function drawTemplates() {
  $("#templates").replaceChildren(
    ...settings.templates.map((t) =>
      el(
        "li",
        {},
        t.name,
        el(
          "span",
          {},
          el("button", { class: "quiet", "aria-label": `Edit ${t.name}`, onclick: () => edit(t) }, "Edit"),
          el("button", { class: "quiet", "aria-label": `Delete ${t.name}`, onclick: () => remove(t) }, "Delete"),
        ),
      ),
    ),
  );
  fillFormats($<HTMLSelectElement>("#format"), settings.templates, settings.format);
}

async function remove(template: CustomFormat) {
  if (!confirm(`Delete the format “${template.name}”?`)) return;
  const change: Partial<Settings> = { templates: settings.templates.filter((t) => t.id !== template.id) };
  if (settings.format === `custom:${template.id}`) change.format = "bibtex";
  if (!(await save(change))) return;
  if (editing?.id === template.id) $("#editor").hidden = true;
  drawTemplates();
}

function edit(template: CustomFormat) {
  editing = template;
  $<HTMLInputElement>("#t-name").value = template.name;
  $<HTMLTextAreaElement>("#t-body").value = template.template;
  $("#editor").hidden = false;
  preview();
  $("#t-name").focus();
}

function preview() {
  let error: string | null = null;
  try {
    $("#t-preview").replaceChildren(
      richNodes(renderTemplate($<HTMLTextAreaElement>("#t-body").value, EXAMPLE, { options: toOptions(settings) })),
    );
  } catch (e) {
    error = messageOf(e);
    $("#t-preview").textContent = error;
  }
  $("#editor").setAttribute("aria-invalid", String(Boolean(error)));
  $<HTMLButtonElement>("#editor button.primary").disabled = Boolean(error);
}

const blank = (): CustomFormat => ({
  id: crypto.randomUUID().slice(0, 8),
  name: "",
  extension: "txt",
  template:
    "{authors|name:Last, F.|max:3|and:&} ({year}). {title}.[ {journal|italic}][, {volume}][({issue})][, {pages|dash}].[ {doiurl}]",
});
$("#t-body").addEventListener("input", preview);
$("#new-template").addEventListener("click", () => edit(blank()));
$("#t-cancel").addEventListener("click", () => ($("#editor").hidden = true));
$("#presets").replaceChildren(
  ...PRESETS.map((p) => el("button", { onclick: () => edit({ ...blank(), ...p }) }, p.name)),
);
$("#editor").addEventListener("submit", async (event) => {
  event.preventDefault();
  const next: CustomFormat = {
    ...(editing ?? blank()),
    name: $<HTMLInputElement>("#t-name").value.trim(),
    template: $<HTMLTextAreaElement>("#t-body").value,
  };
  if (!next.name) return;
  const exists = settings.templates.some((t) => t.id === next.id);
  if (
    !(await save({
      templates: exists ? settings.templates.map((t) => (t.id === next.id ? next : t)) : [...settings.templates, next],
    }))
  )
    return;
  $("#editor").hidden = true;
  drawTemplates();
});

$("#help-names").textContent = Object.keys(NAME_STYLES).join(" · ");
$("#help-filters").textContent =
  Object.keys(FILTERS).join(" · ") + " · for names: name, max, show, sep, and, etal, each";
$("#help-fields").textContent = Object.entries(FIELDS)
  .map(([k, v]) => `${k} (${v})`)
  .join(" · ");
drawTemplates();

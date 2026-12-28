// What the views of the popup share: the settings and the line that reports what happened.

import { loadSettings, saveSettings, toOptions } from "../browser/store.ts";
import { $ } from "../ui.ts";

let settings = await loadSettings();

export const currentSettings = () => settings;
export const currentOptions = () => toOptions(settings);

/** The popup opens with the format that was used last. */
export const rememberFormat = (format: string) => store(async () => (settings = await saveSettings({ format })));

let statusTimer: ReturnType<typeof setTimeout> | undefined;
export function say(message: string) {
  $("#status").textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => ($("#status").textContent = ""), 4000);
}

/** Change what the browser stores. This fails when its storage is full, so say so. */
export async function store(change: () => Promise<unknown>, done?: string) {
  try {
    await change();
    if (done) say(done);
  } catch {
    say("Could not save this. The browser's storage may be full.");
  }
}

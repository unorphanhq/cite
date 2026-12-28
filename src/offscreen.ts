// Chrome only. Copies text for the background worker, which has no clipboard of its own.

import { type CopyRequest, withBreaks } from "./browser/clipboard.ts";

chrome.runtime.onMessage.addListener((message: CopyRequest | undefined, _sender, reply) => {
  if (message?.target !== "offscreen") return;
  const fill = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/plain", message.text);
    if (message.html) event.clipboardData.setData("text/html", withBreaks(message.html));
    event.preventDefault();
  };
  document.addEventListener("copy", fill, { once: true });
  const done = document.execCommand("copy");
  document.removeEventListener("copy", fill);
  reply(done);
});

// Copy text, with its formatting for programs that keep it.

/** What the background worker asks its hidden page to copy. */
export interface CopyRequest {
  target: "offscreen";
  text: string;
  html: string | null;
}

/** Word processors need a tag for a line break. */
export const withBreaks = (html: string) => html.replaceAll("\n", "<br>");

export async function copyText(text: string, html?: string | null) {
  const parts: Record<string, Blob> = { "text/plain": new Blob([text], { type: "text/plain" }) };
  if (html) parts["text/html"] = new Blob([withBreaks(html)], { type: "text/html" });
  await navigator.clipboard.write([new ClipboardItem(parts)]);
}

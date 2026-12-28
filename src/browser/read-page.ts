import type { PageData } from "../lib/types.ts";
import { api } from "./api.ts";

/** What a tab shows, or null when it cannot be read: a PDF, or one of the browser's own pages. */
export async function readTab(tabId: number): Promise<PageData | null> {
  try {
    const [frame] = await api.scripting.executeScript({ target: { tabId }, func: readPage });
    return frame?.result ?? null;
  } catch {
    return null;
  }
}

/**
 * Runs inside the page, so it must not use anything from outside its own body.
 * It only reads: metadata tags, structured data, links that contain a DOI, IEEE's own data,
 * Wikipedia's permanent link and YouTube's channel.
 */
function readPage(): PageData {
  const cut = (text: string | null | undefined, max: number) => String(text ?? "").slice(0, max);
  const metas: PageData["metas"] = [];
  for (const el of document.querySelectorAll("meta[name][content], meta[property][content], meta[itemprop][content]")) {
    const name = el.getAttribute("name") || el.getAttribute("property") || el.getAttribute("itemprop") || "";
    if (
      /^(citation_|bepress_|dc\.|dcterms\.|prism\.|eprints\.|og:|article:|book:|wkhealth_|author|date|description|keywords|twitter:title|evt-doipage|publication_doi|doi)/i.test(
        name,
      )
    ) {
      if (!/^citation_(reference|abstract_html_url)/i.test(name))
        metas.push([name.toLowerCase(), cut(el.getAttribute("content"), 5000)]);
    }
    if (metas.length >= 1500) break;
  }
  const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((el) => el.textContent)
    .filter((text) => text.length < 300000)
    .slice(0, 10);
  const doiLinks: string[] = [];
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href*="doi.org/10."]')) {
    if (!doiLinks.includes(a.href)) doiLinks.push(a.href);
    if (doiLinks.length > 5) break;
  }
  const ieee = [...document.querySelectorAll("script:not([src])")]
    .map((el) => /xplGlobal\.document\.metadata=(\{.*\});?\s*$/m.exec(el.textContent)?.[1])
    .find(Boolean);
  const permalink = document.querySelector<HTMLAnchorElement>("#t-permalink a")?.href;
  const channel =
    document.querySelector("ytd-watch-metadata #owner #channel-name a")?.textContent.trim() ||
    document.querySelector('[itemprop="author"] link[itemprop="name"]')?.getAttribute("content");
  return {
    url: location.href,
    canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? "",
    title: cut(document.title, 1000),
    heading: cut(document.querySelector("h1")?.textContent, 1000),
    lang: document.documentElement.lang,
    metas,
    jsonld,
    doiLinks,
    ...(ieee && { ieee }),
    ...(permalink && { permalink }),
    ...(channel && { channel: cut(channel, 200) }),
  };
}

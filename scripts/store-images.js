// Makes the store images from the built extension: node scripts/store-images.js
// The popup, the settings page and the message are real. Only the words around them are added.
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import puppeteer from "puppeteer";
import { startDatabases } from "../test/e2e/databases.js";
import { serve } from "../test/e2e/pages.js";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "store/images");
mkdirSync(out, { recursive: true });
const icon = readFileSync(resolve(root, "src/icons/icon.svg"), "utf8");

const READING = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Reading list</title>
<style>body{margin:0;padding:44px 48px;font:19px/1.6 ui-serif,Georgia,serif;color:#1b1f1d;background:#fff}h1{font-size:34px;margin:0 0 20px}p{max-width:34em;margin:0 0 18px}a{color:#1a56b0}</style>
<h1>Reading list, week 3</h1>
<p>Start with <a id="link" href="https://arxiv.org/abs/1706.03762">Attention Is All You Need</a>, which introduced the Transformer.</p>
<p>Then read <a href="https://doi.org/10.1109/CVPR.2016.90">Deep Residual Learning for Image Recognition</a> and compare what each one changed in its field.</p>
<p>Bring one question about each paper to the seminar.</p>`;

const reading = createServer((_, response) =>
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(READING),
);
await new Promise((done) => reading.listen(0, "127.0.0.1", done));
const site = await serve();
const databases = await startDatabases();
const browser = await puppeteer.launch({
  enableExtensions: [resolve(root, "dist/chrome")],
  pipe: true,
  args: [
    `--proxy-server=${databases.proxy.host}:${databases.proxy.port}`,
    "--ignore-certificate-errors",
    "--window-size=1200,900",
  ],
});

try {
  const target = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"));
  const worker = await target.worker();
  const extension = [...(await browser.extensions()).values()].find((e) => target.url().includes(e.id));
  const page = await browser.newPage();

  const openPopup = async (url) => {
    await page.goto(url);
    await page.bringToFront();
    const opened = browser.waitForTarget((t) => t.url().endsWith("/popup.html"), { timeout: 10000 });
    await page.triggerExtensionAction(extension);
    const popup = await (await opened).asPage();
    await popup.waitForSelector("#page-result .output, #page-result .empty", { timeout: 25000 });
    return popup;
  };
  const picture = async (view, selector) =>
    `data:image/png;base64,${await (await view.$(selector)).screenshot({ encoding: "base64" })}`;
  const light = (view) => view.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  // Chrome cannot enlarge a popup, so its content is drawn again in a tab, with the same styles.
  const css = ["base.css", "popup.css"].map((f) => readFileSync(resolve(root, "src", f), "utf8")).join("");
  const capture = async (popup) => {
    const body = await popup.evaluate(() => {
      for (const option of document.querySelectorAll("option")) option.toggleAttribute("selected", option.selected);
      return document.body.innerHTML.replace(/<script[^]*?<\/script>/g, "");
    });
    await popup.close();
    const copy = await browser.newPage();
    await light(copy);
    await copy.setViewport({ width: 440, height: 600, deviceScaleFactor: 2 });
    await copy.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${body}`);
    const image = await picture(copy, "body");
    await copy.close();
    return image;
  };

  let popup = await openPopup(`${site.url}/paper`);
  await popup.select("#page-result select", "apa");
  const paper = await capture(popup);

  popup = await openPopup(`${site.url}/retracted`);
  await popup.select("#page-result select", "harvard");
  const retracted = await capture(popup);

  popup = await openPopup(`${site.url}/links`);
  await popup.click("#tab-find");
  await popup.type(
    "#query",
    "10.1016/j.sna.2011.02.038 10.1109/CVPR.2016.90 10.1371/journal.pone.0185809 arXiv:1706.03762",
  );
  await popup.click("#find button");
  await popup.waitForFunction(() => document.querySelector("#count").textContent === "4", { timeout: 25000 });
  await popup.click("#tab-list");
  await popup.waitForFunction(() => document.querySelectorAll(".saved li").length === 4);
  await popup.select("#view-list select", "bibtex");
  await popup.waitForFunction(() => document.querySelector("#status").textContent === "", { timeout: 15000 });
  const list = await capture(popup);

  const options = await browser.newPage();
  await light(options);
  await options.setViewport({ width: 600, height: 900, deviceScaleFactor: 2 });
  await options.goto(`chrome-extension://${extension.id}/options.html`);
  await options.click("#new-template");
  await options.type("#t-name", "Reading notes");
  await options.$eval("#t-body", (n) => {
    n.value = "{authors|name:Last|max:2} ({year}). {title|italic}[, {journal}]. {doi}";
    n.dispatchEvent(new Event("input"));
  });
  await options.evaluate(() => document.activeElement.blur());
  const format = await picture(options, "#editor");
  await options.close();

  await (await openPopup(`http://127.0.0.1:${reading.address().port}/`)).close();
  await page.setViewport({ width: 660, height: 440, deviceScaleFactor: 2 });
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    chrome.contextMenus.onClicked.dispatch({ menuItemId: "cite", linkUrl: "https://arxiv.org/abs/1706.03762" }, tab);
  });
  await page.waitForSelector("#copy-citation-toast", { timeout: 25000 });
  const link = `data:image/png;base64,${await page.screenshot({ encoding: "base64" })}`;

  const style = `*{box-sizing:border-box;margin:0}body{width:100vw;height:100vh;overflow:hidden;background:#e4ece5;color:#16211c;font-family:system-ui,sans-serif}
    h1{font:600 54px/1.08 ui-serif,Georgia,serif;letter-spacing:-.015em;text-wrap:balance}p{font-size:23px;line-height:1.42;color:#42514a;text-wrap:pretty}
    .shot{display:block;border-radius:12px;box-shadow:0 0 0 1px rgb(22 33 28/.1),0 24px 60px rgb(22 33 28/.2)}svg{display:block}`;
  const draw = async (name, width, height, body, transparent = false) => {
    const canvas = await browser.newPage();
    await canvas.setViewport({ width, height, deviceScaleFactor: 1 });
    await canvas.setContent(`<!doctype html><meta charset="utf-8"><style>${style}</style>${body}`);
    await canvas.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    await canvas.screenshot({ path: resolve(out, name), omitBackground: transparent });
    await canvas.close();
  };
  const scene = (heading, text, shot, width) =>
    `<style>body{display:grid;grid-template-columns:1fr auto;align-items:center;gap:56px;padding:0 64px}h1{margin-bottom:22px}</style>
     <div><h1>${heading}</h1><p>${text}</p></div><div class="shot" style="background:#fbfcfa;overflow:hidden"><img src="${shot}" style="display:block;width:${width}px"></div>`;

  await draw(
    "1-cite.png",
    1280,
    800,
    scene(
      "The right citation, in one click",
      "It finds the paper’s DOI and checks it against a public database, not just the page.",
      paper,
      590,
    ),
  );
  await draw(
    "2-link.png",
    1280,
    800,
    scene(
      "Cite a link without opening it",
      "Right-click any DOI, arXiv or PubMed link and choose Copy citation.",
      link,
      700,
    ),
  );
  await draw(
    "3-retracted.png",
    1280,
    800,
    scene(
      "Know when a paper was retracted",
      "Copy Citation warns you when the publisher has recorded a retraction.",
      retracted,
      590,
    ),
  );
  await draw(
    "4-list.png",
    1280,
    800,
    scene(
      "Build your bibliography as you read",
      "Save papers or paste a list of DOIs, then copy or download them all together.",
      list,
      520,
    ),
  );
  await draw(
    "5-format.png",
    1280,
    800,
    scene("Write your own format", "Start from a short template and check it in the live preview.", format, 640),
  );
  await draw(
    "promo-440x280.png",
    440,
    280,
    `<style>body{background:#1d6b4f;color:#fff;display:grid;align-content:center;justify-items:start;gap:18px;padding:0 40px}svg{width:64px;height:64px;margin-left:-4px}h1{font-size:44px}rect{fill:#fff}path{fill:#1d6b4f}</style>${icon}<h1>Copy Citation</h1>`,
  );
  // The store asks for a 96-pixel drawing with an empty border around it.
  await draw(
    "icon-128.png",
    128,
    128,
    `<style>body{background:none}svg{width:102.4px;height:102.4px;margin:12.8px}</style>${icon}`,
    true,
  );
} finally {
  await browser.close();
  databases.close();
  site.close();
  reading.close();
}

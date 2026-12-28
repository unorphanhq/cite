// Clicks the real toolbar button in Chrome, on the same build the store gets.
// SHOTS=folder saves screenshots.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, afterEach, before, test } from "node:test";
import puppeteer from "puppeteer";
import { startDatabases } from "./databases.js";
import { serve } from "./pages.js";

const path = resolve(import.meta.dirname, "../../dist/chrome");
let browser, databases, site, extension, page, worker;

before(async () => {
  site = await serve();
  databases = await startDatabases();
  const args = databases.proxy
    ? [`--proxy-server=${databases.proxy.host}:${databases.proxy.port}`, "--ignore-certificate-errors"]
    : [];
  browser = await puppeteer.launch({
    enableExtensions: [path],
    pipe: true,
    args: [...args, "--screen-info={1440x900}", "--window-size=1200,860"],
  });
  const target = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"));
  worker = await target.worker();
  extension = [...(await browser.extensions()).values()].find((e) => target.url().includes(e.id));
  page = await browser.newPage();
});
after(async () => {
  await browser?.close();
  databases?.close();
  site?.close();
});

// A test that fails with the popup open must not break the next one.
afterEach(async () => {
  for (const target of browser.targets().filter((t) => t.url().endsWith("/popup.html"))) {
    await (await target.asPage()).close().catch(() => {});
  }
});

async function openPopup(path) {
  await page.goto(site.url + path);
  await page.bringToFront();
  const opened = browser.waitForTarget((t) => t.url().endsWith("/popup.html"), { timeout: 10000 });
  await page.triggerExtensionAction(extension);
  const popup = await (await opened).asPage();
  popup.on("pageerror", (e) => assert.fail(e));
  await popup.waitForSelector("#page-result .output, #page-result .empty", { timeout: 25000 });
  return popup;
}
const textOf = (popup, selector) => popup.$eval(selector, (n) => n.textContent);
const shot = async (popup, name) => {
  if (process.env.SHOTS)
    await (await popup.$("body")).screenshot({ path: resolve(process.env.SHOTS, `chrome-${name}.png`) });
};
const wait = (popup, text) =>
  popup.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 25000 }, text);

test("cites a paper, switches format, edits, and keeps a list", async () => {
  const popup = await openPopup("/paper");
  assert.match(
    await textOf(popup, "#page-result .output"),
    /@article\{yousef2011tactile,[^]*journal +\s*= \{Sensors and Actuators A: Physical\}/,
  );
  assert.equal(await popup.evaluate(() => innerWidth), 440);
  await shot(popup, "bibtex");
  await popup.select("#page-result select", "apa");
  assert.match(await textOf(popup, "#page-result .output"), /^Yousef, H\., Boukallel, M\., & Althoefer, K\. \(2011\)/);
  assert.equal(await popup.$eval("#page-result .output i", (n) => n.textContent), "Sensors and Actuators A: Physical");
  await shot(popup, "apa");
  await popup.click("summary");
  await popup.$eval("[id^=edit-volume]", (n) => {
    n.value = "999";
    n.dispatchEvent(new Event("input"));
  });
  assert.match(await textOf(popup, "#page-result .output"), /999\(2\)/);
  await shot(popup, "edit");
  await popup.evaluate(() =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Save to list").click(),
  );
  await wait(popup, "Saved to your list");

  await popup.click("#tab-find");
  await popup.type("#query", "arXiv:1706.03762 10.1109/CVPR.2016.90 10.5555/not-a-real-one");
  await popup.click("#find button");
  await wait(popup, "Added 2 of 3");
  await shot(popup, "batch");
  await popup.click("#tab-list");
  await popup.waitForFunction(() => document.querySelectorAll(".saved li").length === 3);
  assert.match(await textOf(popup, "#view-list .output"), /He, K\.[^]*Vaswani, A\.[^]*Yousef, H\./);
  await shot(popup, "list");
  await popup.close();
});

test("copies formatted text and plain text", async () => {
  const popup = await openPopup("/paper");
  await popup.click("#page-result button.primary");
  await wait(popup, "Copied");
  await browser
    .defaultBrowserContext()
    .setPermission(site.url, { permission: { name: "clipboard-read" }, state: "granted" });
  await popup.close();
  const [plain, html] = await readClipboard();
  assert.match(plain, /^Yousef, H\./);
  assert.match(html, /<i>Sensors and Actuators A: Physical<\/i>/);
});

const readClipboard = async () => {
  await page.bringToFront();
  return page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return Promise.all(
      ["text/plain", "text/html"].map(async (t) => (item.types.includes(t) ? (await item.getType(t)).text() : "")),
    );
  });
};

test("cites an IEEE paper, which has no metadata tags", async () => {
  const popup = await openPopup("/document/7780459");
  assert.match(
    await textOf(popup, "#page-result"),
    /He and 3 others · 2016 IEEE Conference[^]*Checked against Crossref[^]*He, K., Zhang, X., Ren, S., & Sun, J\. \(2016\)/,
  );
  await popup.close();
});

test("warns about a retracted paper", async () => {
  const popup = await openPopup("/retracted");
  assert.match(await textOf(popup, ".notice.danger"), /has been retracted/);
  await shot(popup, "retracted");
  await popup.close();
});

test("cites an ordinary page, and page text cannot inject markup", async () => {
  const popup = await openPopup("/blog");
  assert.match(await textOf(popup, "#page-result .output"), /^Hopper, G\. \(2024, May 6\)\. How to cite/);
  assert.equal(await popup.$("#page-result img"), null);
  await popup.close();
});

test("searches by title, with the exact match first", async () => {
  const popup = await openPopup("/nothing");
  await popup.click("#tab-find");
  await popup.type("#query", "Deep residual learning for image recognition");
  await popup.keyboard.press("Enter");
  await popup.waitForSelector(".choices button", { timeout: 35000 });
  await shot(popup, "search");
  assert.match(await textOf(popup, ".choices button"), /^Deep Residual Learning for Image RecognitionHe/);
  await popup.click(".choices button");
  await popup.waitForSelector("#find-result .output");
  await popup.close();
});

test("the shortcut copies without opening the popup", async () => {
  await (await openPopup("/paper")).close(); // The click grants access to this tab, as pressing the shortcut does.
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    chrome.commands.onCommand.dispatch("copy-citation", tab);
  });
  await page.waitForSelector("#copy-citation-toast", { timeout: 25000 });
  assert.match(await page.$eval("#copy-citation-toast", (n) => n.shadowRoot.textContent), /^Copied APA 7: Yousef 2011/);
  assert.match((await readClipboard())[0], /^Yousef, H\./);
  if (process.env.SHOTS) await page.screenshot({ path: resolve(process.env.SHOTS, "chrome-toast.png") });
});

test("downloads a file named after its citation key", async () => {
  const folder = mkdtempSync(join(tmpdir(), "copy-citation-"));
  await browser.defaultBrowserContext().setDownloadBehavior({ policy: "allow", downloadPath: folder });
  const popup = await openPopup("/paper");
  await popup.select("#page-result select", "ris");
  await popup.evaluate(() =>
    [...document.querySelectorAll("#page-result button")].find((b) => b.textContent === "Download").click(),
  );
  const file = join(folder, "yousef2011tactile.ris");
  for (let i = 0; i < 50 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(readdirSync(folder), ["yousef2011tactile.ris"]);
  assert.match(readFileSync(file, "utf8"), /^TY {2}- JOUR[^]*ER {2}- /);
  await popup.close();
});

test("the right-click menu copies the work a link or selection points to", async () => {
  await (await openPopup("/links")).close();
  const choose = async (info) => {
    await worker.evaluate(async (info) => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      chrome.contextMenus.onClicked.dispatch({ menuItemId: "cite", ...info }, tab);
    }, info);
    await page.waitForSelector("#copy-citation-toast", { timeout: 25000 });
    const text = await page.$eval("#copy-citation-toast", (n) => {
      const text = n.shadowRoot.textContent;
      n.remove();
      return text;
    });
    return text;
  };
  assert.match(await choose({ linkUrl: "https://arxiv.org/abs/1706.03762v5" }), /^Copied .*: Vaswani 2017/);
  assert.match(await choose({ selectionText: "doi: 10.1016/j.sna.2011.02.038." }), /^Copied .*: Yousef 2011/);
  // A Mac selects the text of the link you right-click. The link counts first, then its text.
  assert.match(
    await choose({ linkUrl: "https://arxiv.org/abs/1706.03762v5", selectionText: "Attention" }),
    /^Copied .*: Vaswani 2017/,
  );
  assert.match(
    await choose({ linkUrl: site.url + "/blog", selectionText: "10.1016/j.sna.2011.02.038" }),
    /^Copied .*: Yousef 2011/,
  );
  assert.match(
    await choose({ linkUrl: site.url + "/blog", selectionText: "Blog" }),
    /^Nothing copied.*This link does not lead/,
  );
  assert.match(await choose({ selectionText: "some words" }), /^Nothing copied.*selected text holds no DOI/);
  assert.match(await choose({}), /^Copied .*: .*/);
});

test("the right-click menu has one item, so it never becomes a submenu", async () => {
  // Creating an item again under the same id fails, which shows the ids in use.
  const taken = await worker.evaluate(async () => {
    const out = [];
    for (const id of ["cite", "page", "link", "selection"]) {
      const free = await new Promise((resolve) =>
        chrome.contextMenus.create({ id, title: id }, () => resolve(!chrome.runtime.lastError)),
      );
      if (free) await chrome.contextMenus.remove(id);
      else out.push(id);
    }
    return out;
  });
  assert.deepEqual(taken, ["cite"]);
});

test("the message names the editor when a work has no author", async () => {
  await (await openPopup("/standard")).close();
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    chrome.commands.onCommand.dispatch("copy-citation", tab);
  });
  await page.waitForSelector("#copy-citation-toast", { timeout: 25000 });
  assert.match(await page.$eval("#copy-citation-toast", (n) => n.shadowRoot.textContent), /^Copied .*: Fielding 2022/);
});

test("with a full list, Copy stays in view, also while a message shows", async () => {
  const popup = await openPopup("/nothing");
  await popup.evaluate(() =>
    chrome.storage.local.set({
      list: Array.from({ length: 12 }, (_, i) => ({
        type: "book",
        title: `A book with quite a long title, volume ${i}`,
        author: [{ family: "Lovelace", given: "Ada" }],
        issued: { "date-parts": [[2000 + i]] },
        DOI: `10.1000/${i}`,
      })),
    }),
  );
  await popup.click("#tab-list");
  await popup.waitForFunction(() => document.querySelectorAll(".saved li").length === 12);
  for (const format of ["bibtex", "apa"]) {
    await popup.select("#view-list select", format);
    await popup.click("#view-list button.primary");
    await wait(popup, "Copied");
    const seen = await popup.$eval("#view-list button.primary", (b) => {
      const { left, right, top, bottom } = b.getBoundingClientRect();
      return {
        height: document.documentElement.scrollHeight,
        whole: [top + 1, bottom - 1].every((y) => document.elementFromPoint((left + right) / 2, y) === b),
      };
    });
    assert.ok(seen.whole, `${format}: Copy is covered or out of view`);
    assert.ok(seen.height <= 600, `${format}: ${seen.height}px does not fit in a popup`);
  }
  await shot(popup, "list-full");
  await popup.evaluate(() => chrome.storage.local.remove("list"));
  await popup.close();
});

test("copies pressed in quick succession all succeed", async () => {
  await (await openPopup("/paper")).close();
  const results = await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const texts = [];
    const setBadgeText = chrome.action.setBadgeText;
    chrome.action.setBadgeText = (d) => {
      texts.push(d.text);
      return setBadgeText.call(chrome.action, d);
    };
    for (let i = 0; i < 3; i++) chrome.commands.onCommand.dispatch("copy-citation", tab);
    for (let i = 0; i < 100 && texts.filter((t) => t === "✓" || t === "!").length < 3; i++)
      await new Promise((r) => setTimeout(r, 100));
    chrome.action.setBadgeText = setBadgeText;
    return { texts, leftOpen: await chrome.offscreen.hasDocument() };
  });
  assert.deepEqual(
    results.texts.filter((t) => t === "✓" || t === "!"),
    ["✓", "✓", "✓"],
  );
  assert.equal(results.leftOpen, false);
});

test("closing the popup halfway through a batch keeps what was found", async () => {
  databases.delay = 300;
  const first = await openPopup("/nothing");
  await first.evaluate(() => Promise.all([chrome.storage.local.remove("list"), chrome.storage.session.clear()]));
  await first.click("#tab-find");
  await first.type("#query", "10.1016/j.sna.2011.02.038 10.1109/CVPR.2016.90 10.1371/journal.pone.0185809");
  await first.click("#find button");
  await first.waitForFunction(() => document.querySelector("#count").textContent === "1", {
    timeout: 25000,
    polling: 20,
  });
  await first.close();
  databases.delay = 0;
  const second = await openPopup("/nothing");
  assert.equal(await textOf(second, "#count"), "1");
  await second.close();
});

test("a pasted link without an identifier is explained, not searched for", async () => {
  const popup = await openPopup("/nothing");
  await popup.click("#tab-find");
  await popup.type("#query", "https://example.com/some/article");
  await popup.click("#find button");
  await wait(popup, "does not contain an identifier");
  await popup.close();
});

test("editing one author leaves an institution whole", async () => {
  const popup = await openPopup("/team");
  await popup.click("summary");
  await popup.$eval("[id^=edit-author]", (n) => {
    n.value = n.value.replace("Hopper", "Hoper");
    n.dispatchEvent(new Event("input"));
  });
  await popup.select("#page-result select", "bibtex");
  assert.match(
    await textOf(popup, "#page-result .output"),
    /author +\s*= \{Hoper, Grace and \{Quantum Friends of Oslo\}\}/,
  );
  await popup.close();
});

test("a title changes to sentence case and back", async () => {
  const popup = await openPopup("/titled");
  await popup.click("summary");
  const press = () => popup.$eval("textarea[id^=edit-title] + button", (n) => n.click());
  const heading = () => textOf(popup, ".work h1");
  await press();
  assert.equal(await heading(), "Notes on birds in South Korea");
  assert.match(await textOf(popup, "#status"), /Check that names/);
  assert.match(await textOf(popup, "#page-result .output"), /Notes on (?:birds|\{)/);
  await shot(popup, "sentence-case");
  await press();
  assert.equal(await heading(), "Notes on Birds in South Korea");
  await press();
  // After typing there is nothing of ours to undo.
  await popup.type("[id^=edit-title]", "!");
  await press();
  assert.equal(await heading(), "Notes on birds in South Korea!");
  assert.match(await textOf(popup, "#status"), /already looks like/);
  await popup.close();
});

test("a DOI pasted as a link is stored as a DOI, and the web address follows it", async () => {
  const popup = await openPopup("/paper");
  await popup.click("summary");
  await popup.select("#page-result select", "ris");
  await popup.$eval("[id^=edit-DOI]", (n) => {
    n.value = "https://doi.org/10.1109/CVPR.2016.90";
    n.dispatchEvent(new Event("input"));
  });
  const output = await textOf(popup, "#page-result .output");
  assert.match(output, /^DO {2}- 10\.1109\/cvpr\.2016\.90\r?$/m);
  assert.match(output, /^UR {2}- https:\/\/doi\.org\/10\.1109\/cvpr\.2016\.90\r?$/m);
  assert.equal(await popup.$eval("[id^=edit-URL]", (n) => n.value), "https://doi.org/10.1109/cvpr.2016.90");
  await popup.close();
});

/** Open one of our own pages in a tab, with something in the browser broken before it starts. */
async function openBroken(name, breakIt) {
  const view = await browser.newPage();
  view.on("pageerror", (e) => assert.fail(e));
  await view.evaluateOnNewDocument(breakIt);
  await view.goto(`chrome-extension://${extension.id}/${name}`);
  return view;
}

test("a failure while reading the page is shown, not left loading", async () => {
  const popup = await openBroken("popup.html", () => {
    chrome.tabs.query = () => Promise.reject(new Error("No tabs today"));
  });
  await popup.waitForSelector("#page-result .empty");
  assert.match(await textOf(popup, "#page-result"), /Something went wrong: No tabs today[^]*Look it up/);
  await popup.close();
});

test("full storage is reported in the popup and in the settings", async () => {
  const fill = () => {
    chrome.storage.local.set = () => Promise.reject(new Error("QUOTA_BYTES quota exceeded"));
  };
  await worker.evaluate(() => chrome.storage.local.set({ list: [{ type: "book", title: "One" }] }));
  const popup = await openBroken("popup.html", fill);
  await popup.click("#tab-list");
  await popup.waitForSelector(".saved li");
  for (const label of ["Remove", "Clear list"]) {
    await popup.$eval("#status", (n) => {
      n.textContent = "";
    });
    await popup.evaluate(
      (label) => [...document.querySelectorAll("#view-list button")].find((b) => b.textContent === label).click(),
      label,
    );
    await wait(popup, "Could not save this");
  }
  assert.equal(await popup.$$eval(".saved li", (all) => all.length), 1);
  await popup.close();

  const options = await openBroken("options.html", fill);
  await options.click("#new-template");
  await options.type("#t-name", "Lost style");
  await options.click("#editor button.primary");
  await wait(options, "Not saved");
  assert.equal(await options.$eval("#editor", (n) => n.hidden), false, "what was typed is still there");
  await options.close();
  await worker.evaluate(() => chrome.storage.local.remove("list"));
});

test("settings: a custom format with a live preview", async () => {
  const options = await browser.newPage();
  options.on("pageerror", (e) => assert.fail(e));
  await options.goto(`chrome-extension://${extension.id}/options.html`);
  await options.click("#new-template");
  await options.type("#t-name", "Lab style");
  await options.$eval("#t-body", (n) => {
    n.value = "{nope}";
    n.dispatchEvent(new Event("input"));
  });
  assert.match(await textOf(options, "#t-preview"), /“nope” is not a field/);
  await options.$eval("#t-body", (n) => {
    n.value = "{authors|name:Last|max:1} — {title|italic}";
    n.dispatchEvent(new Event("input"));
  });
  assert.match(await textOf(options, "#t-preview"), /^Yousef et al\. — Tactile/);
  if (process.env.SHOTS)
    await options.screenshot({ path: resolve(process.env.SHOTS, "chrome-options.png"), fullPage: true });
  await options.click("#editor button.primary");
  await options.waitForFunction(() => document.querySelector("#templates li")?.textContent.includes("Lab style"));
  await options.close();
  const popup = await openPopup("/paper");
  const id = await popup.$$eval("#page-result option", (all) => all.find((o) => o.textContent === "Lab style").value);
  await popup.select("#page-result select", id);
  assert.match(await textOf(popup, "#page-result .output"), /^Yousef et al\. — Tactile/);
  await popup.close();
});

test("opened while a page is still arriving, it says so and works the next time", async () => {
  const popups = [];
  const arriving = page.goto(site.url.replace("127.0.0.1", "localhost") + "/arriving");
  await page.waitForFunction(() => document.location.pathname === "/arriving" && document.title);
  for (let i = 0; i < 2; i++) {
    const opened = browser.waitForTarget((t) => t.url().endsWith("/popup.html"), { timeout: 10000 });
    await page.triggerExtensionAction(extension);
    const popup = await (await opened).asPage();
    await popup.waitForSelector("#page-result .output, #page-result .empty", { timeout: 25000 });
    popups.push(await textOf(popup, "#page-result"));
    await popup.close();
    await arriving;
  }
  assert.match(popups[0], /still loading|Yousef/); // Chrome decides whether we may read a page this early.
  assert.doesNotMatch(popups[0], /No reference found/);
  assert.match(popups[1], /Yousef/);
});

test(
  "the databases learn the identifier and nothing about the page or the reader",
  { skip: Boolean(process.env.LIVE) },
  async () => {
    databases.requests.length = 0;
    await worker.evaluate(() => chrome.storage.session.clear());
    await (await openPopup("/paper")).close();
    assert.deepEqual(
      databases.requests.map((r) => r.url),
      ["https://api.crossref.org/works/10.1016%2Fj.sna.2011.02.038"],
    );
    const [{ headers }] = databases.requests;
    assert.equal(headers.cookie, undefined);
    assert.equal(headers.referer, undefined);
    assert.doesNotMatch(JSON.stringify(headers), new RegExp(new URL(site.url).host));
  },
);

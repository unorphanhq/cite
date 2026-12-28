// Runs the store build in Firefox: the popup and copying, through the real keyboard shortcuts.
// FIREFOX and GECKODRIVER can point at the programs to use. SHOTS=folder saves screenshots.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { Builder } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";
import { startDatabases } from "./databases.js";
import { serve } from "./pages.js";

const ID = "{6f0c1f3e-4b57-4a86-9d0e-2f6a1c7b93d5}";
const UUID = "0d0f3c4e-7a55-4c0e-9d54-1f1a5b8f2c11";
let driver, databases, site, downloads;

before(async () => {
  site = await serve();
  databases = await startDatabases();
  // Firefox gets a home folder of its own, so it never touches the one you use.
  const home = mkdtempSync(join(tmpdir(), "copy-citation-"));
  mkdirSync(join(home, "Library", "Application Support"), { recursive: true });
  mkdirSync((downloads = join(home, "saved")));
  const addon = join(home, "copy-citation.xpi");
  execFileSync("zip", ["-qrX", addon, "."], { cwd: resolve(import.meta.dirname, "../../dist/firefox") });
  const options = new firefox.Options()
    .addArguments("-headless")
    .setPreference("extensions.webextensions.uuids", JSON.stringify({ [ID]: UUID }))
    .setPreference("browser.download.folderList", 2)
    .setPreference("browser.download.dir", downloads);
  if (databases.proxy) {
    options
      .setAcceptInsecureCerts(true)
      .setPreference("network.proxy.type", 1)
      .setPreference("network.proxy.ssl", databases.proxy.host)
      .setPreference("network.proxy.ssl_port", databases.proxy.port);
  }
  if (process.env.FIREFOX) options.setBinary(process.env.FIREFOX);
  driver = await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    // This argument lets the test act on Firefox's own toolbar.
    .setFirefoxService(
      new firefox.ServiceBuilder(process.env.GECKODRIVER)
        .addArguments("--allow-system-access")
        .setEnvironment({ ...process.env, HOME: home, CFFIXED_USER_HOME: home }),
    )
    .build();
  await driver.manage().setTimeouts({ script: 30000 });
  await driver.installAddon(addon, true);
});
after(async () => {
  await driver?.quit();
  databases?.close();
  site?.close();
});

/** Run code with the browser's own rights, outside any page. */
async function inBrowser(code, ...args) {
  await driver.setContext(firefox.Context.CHROME);
  try {
    return await driver.executeAsyncScript(
      `const done = arguments[arguments.length - 1]; const args = arguments; (async () => { ${code} })().then(done, (e) => done("ERROR " + e));`,
      ...args,
    );
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}
const clipboard = (type) =>
  inBrowser(
    `
  const item = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
  item.init(null); item.addDataFlavor(args[0]);
  Services.clipboard.getData(item, Ci.nsIClipboard.kGlobalClipboard);
  const out = {}; item.getTransferData(args[0], out);
  return out.value.QueryInterface(Ci.nsISupportsString).data;`,
    type,
  );
const shortcut = (letter = "C") =>
  inBrowser(
    `
  const keys = [...document.querySelectorAll("keyset[id^=ext-keyset] key")];
  const key = keys.find((k) => (k.getAttribute("key") ?? "").toUpperCase() === args[0]);
  if (!key) throw new Error("no shortcut among " + keys.map((k) => k.outerHTML));
  key.doCommand(); return key.getAttribute("modifiers");`,
    letter,
  );

async function waitFor(read, what) {
  for (let i = 0; i < 150; i++) {
    let value;
    try {
      value = await read();
    } catch {
      // Not ready yet.
    }
    if (value) return value;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail(
    `Timed out waiting for ${what}. The page says: ${await driver.executeScript("return document.body.innerText")}`,
  );
}
const toast = () =>
  waitFor(
    () => driver.executeScript(`return document.querySelector("#copy-citation-toast")?.shadowRoot.textContent`),
    "the message",
  );

test("the keyboard shortcut copies a citation", async () => {
  await driver.get(site.url + "/paper");
  assert.equal(await shortcut(), "alt,shift");
  assert.match(await toast(), /^Copied BibTeX: Yousef 2011/);
  assert.match(await clipboard("text/plain"), /@article\{yousef2011tactile,/);
});

test("the shortcut warns about a retracted paper", async () => {
  await driver.get(site.url + "/retracted");
  await shortcut();
  assert.match(await toast(), /Wakefield 1998This work has been retracted/);
});

test("the right-click menu copies the work a link or selection points to", async () => {
  await driver.get(site.url + "/links");
  const choose = async (element, label) => {
    await driver.actions().contextClick(element).perform();
    const chosen = await inBrowser(
      `
      const menu = document.getElementById("contentAreaContextMenu");
      for (let i = 0; i < 50 && menu.state !== "open"; i++) await new Promise((r) => setTimeout(r, 100));
      const item = [...menu.querySelectorAll("menuitem")].find((i) => i.label.startsWith(args[0]));
      if (!item) { menu.hidePopup(); throw new Error("not in the menu"); }
      if (item.closest("menu")) { menu.hidePopup(); throw new Error("hidden in a submenu"); }
      menu.activateItem(item); return item.label;`,
      label,
    );
    assert.doesNotMatch(chosen, /^ERROR/);
    const text = await toast();
    await driver.executeScript(`document.querySelector("#copy-citation-toast").remove()`);
    return text;
  };
  assert.match(await choose(await driver.findElement({ css: "a" }), "Copy citation"), /^Copied BibTeX: Vaswani 2017/);
  assert.match(await choose(await driver.findElement({ css: "#other" }), "Copy citation"), /^Nothing copied/);
  await driver.executeScript(`getSelection().selectAllChildren(document.querySelector("#doi"))`);
  // Right-click on the text itself: the middle of the paragraph is empty space.
  const text = await driver.executeScript(
    `const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { x: Math.round(r.x + 40), y: Math.round(r.y + r.height / 2) }`,
  );
  await driver.actions().move(text).perform();
  assert.match(await choose(undefined, "Copy citation"), /^Copied BibTeX: Yousef 2011/);
});

test("the popup opens with this page's citation", async () => {
  await driver.get(site.url + "/paper");
  await shortcut("B");
  const image = await inBrowser(`
    // Firefox loads a popup out of sight and then swaps it into the panel, so look it up afresh each time.
    const find = () => [...document.querySelectorAll("browser[webextension-view-type=popup]")]
      .find((b) => b.browsingContext && b.currentURI?.spec.endsWith("/popup.html"));
    let view;
    for (let i = 0; i < 100; i++) {
      view = find();
      if (view?.getBoundingClientRect().height > 350) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!view) throw new Error("no popup");
    await new Promise((r) => setTimeout(r, 500));
    view = find();
    const { width, height } = view.getBoundingClientRect();
    const bitmap = await view.browsingContext.currentWindowGlobal.drawSnapshot(new DOMRect(0, 0, width, height), 2, "white");
    const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    return JSON.stringify({ width, height, title: view.contentTitle, png: canvas.toDataURL().split(",")[1] });`);
  assert.doesNotMatch(image, /^ERROR/);
  const { width, height, png } = JSON.parse(image);
  if (process.env.SHOTS) writeFileSync(resolve(process.env.SHOTS, "firefox-popup.png"), png, "base64");
  assert.ok(width >= 440, `the popup is ${width}px wide`);
  // The waiting message is about 130px high. A finished citation needs far more.
  assert.ok(height > 350, `the popup is ${height}px high`);
});

test("look up, list, copy and settings work", async () => {
  await driver.get(`moz-extension://${UUID}/popup.html`);
  const run = (code, ...args) => driver.executeScript(code, ...args);
  const bodyHas = (text) => waitFor(() => run(`return document.body.innerText.includes(arguments[0])`, text), text);
  await waitFor(() => run(`return document.querySelector("#page-result .empty") !== null`), "the popup to be ready");
  await run(
    `document.querySelector("#tab-find").click(); document.querySelector("#query").value = "arXiv:1706.03762 10.1109/CVPR.2016.90"; document.querySelector("#find").requestSubmit()`,
  );
  await bodyHas("Added 2 of 2");
  await run(`document.querySelector("#tab-list").click()`);
  await waitFor(() => run(`return document.querySelectorAll(".saved li").length === 2`), "the list");
  await run(
    `const s = document.querySelector("#view-list select"); s.value = "apa"; s.dispatchEvent(new Event("change"))`,
  );
  await driver.findElement({ css: "#view-list button.primary" }).click();
  await bodyHas("Copied");
  assert.match(await clipboard("text/plain"), /^He, K\.[^]*\nVaswani, A\./);
  assert.match(await clipboard("text/html"), /<i>Attention Is All You Need<\/i>/);

  await run(`[...document.querySelectorAll("#view-list button")].find((b) => b.textContent === "Download").click()`);
  const saved = () =>
    readdirSync(downloads)
      .filter((name) => !name.endsWith(".part"))
      .map((name) => readFileSync(join(downloads, name), "utf8"))[0];
  assert.match(await waitFor(async () => saved(), "the download"), /^He, K\.[^]*Vaswani, A\./);

  await driver.get(`moz-extension://${UUID}/options.html`);
  await waitFor(
    () => run(`return document.querySelector("#key-preview").textContent === "yousef2011tactile"`),
    "the settings page",
  );
  assert.match(await run(`return document.querySelector("#shortcuts").innerText`), /Copy citation/);
  if (process.env.SHOTS)
    writeFileSync(resolve(process.env.SHOTS, "firefox-options.png"), await driver.takeScreenshot(), "base64");
});

// Draws the PNG icons from icon.svg. Run it after changing the drawing: node scripts/icons.js
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import puppeteer from "puppeteer";

const dir = resolve(import.meta.dirname, "../src/icons");
const svg = readFileSync(resolve(dir, "icon.svg"), "utf8");
const browser = await puppeteer.launch();
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewport({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: resolve(dir, `${size}.png`), omitBackground: true });
}
await browser.close();

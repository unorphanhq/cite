// Compiles src/ into dist/chrome and dist/firefox and writes each manifest. Stops when the types are wrong.
//   --zip   also make the files the stores ask for

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const { version, description } = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

export const NAME = "Copy Citation by Unorphan";
export const FIREFOX_ID = "{6f0c1f3e-4b57-4a86-9d0e-2f6a1c7b93d5}";

const shared = {
  manifest_version: 3,
  name: NAME,
  homepage_url: "https://unorphan.com/",
  version,
  description,
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  action: {
    default_popup: "popup.html",
    default_title: "Cite this page",
    default_icon: { 16: "icons/16.png", 32: "icons/32.png" },
  },
  options_ui: { page: "options.html", open_in_tab: true },
  commands: {
    _execute_action: { suggested_key: { default: "Alt+Shift+B" } },
    "copy-citation": { suggested_key: { default: "Alt+Shift+C" }, description: "Copy a citation for this page" },
  },
};
// activeTab gives access to one page, and only when the user asks. There is no access to other sites.
const permissions = ["activeTab", "scripting", "storage", "contextMenus", "clipboardWrite"];

const manifests = {
  chrome: {
    ...shared,
    minimum_chrome_version: "120",
    permissions: [...permissions, "offscreen"],
    background: { service_worker: "background.js", type: "module" },
  },
  firefox: {
    ...shared,
    permissions,
    background: { scripts: ["background.js"], type: "module" },
    browser_specific_settings: {
      gecko: {
        id: FIREFOX_ID,
        strict_min_version: "140.0",
        data_collection_permissions: { required: ["websiteContent", "searchTerms"] },
      },
    },
  },
};

const compiled = resolve(root, "dist/js");
rmSync(compiled, { recursive: true, force: true });
if (spawnSync(resolve(root, "node_modules/.bin/tsc"), { cwd: root, stdio: "inherit" }).status !== 0) process.exit(1);

for (const [browser, manifest] of Object.entries(manifests)) {
  const out = resolve(root, "dist", browser);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Files that hold only types compile to an empty module.
  const empty = (path) => path.endsWith(".js") && /^(?:\/\/.*\n)*export \{\};\s*$/.test(readFileSync(path, "utf8"));
  const wanted = (path) =>
    !/\.(?:svg|ts)$/.test(path) && !empty(path) && !(browser === "firefox" && /offscreen\.(?:html|js)$/.test(path));
  cpSync(resolve(root, "src"), out, { recursive: true, filter: wanted });
  cpSync(compiled, out, { recursive: true, filter: wanted });
  writeFileSync(resolve(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  if (process.argv.includes("--zip")) {
    const zip = resolve(root, "dist", `copy-citation-${browser}-${version}.zip`);
    rmSync(zip, { force: true });
    execFileSync("zip", ["-qrX", zip, "."], { cwd: out });
    console.log(zip);
  }
}
rmSync(compiled, { recursive: true });

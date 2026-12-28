# Copy Citation

Copy an accurate citation for the paper, book or page you are reading. For Chrome and Firefox.

<img src="docs/popup.png" width="440" alt="The Copy Citation popup showing an APA citation for a journal article">

Many citation tools copy whatever the page says. Copy Citation finds the work's DOI, arXiv ID, PubMed ID or ISBN and looks it up in a public database. It uses the page itself only when there is no record, and tells you when it does.

- **One shortcut.** `Alt+Shift+C` copies a citation without opening anything. You can also right-click a page, a link or a selected DOI and choose **Copy citation**.
- **Formats.** BibTeX, BibLaTeX, RIS, EndNote, CSL-JSON, Word, APA, MLA, Chicago, Harvard, IEEE and Vancouver.
- **Your own formats.** Write a short template with a live preview. There are starting points for Markdown, Obsidian, Wikipedia and slides.
- **Warnings.** It tells you when a paper has been retracted, when a preprint has since been published, and when the page and the database disagree.
- **Batches.** Paste a list of identifiers, or save works as you read, and copy or download them together.
- **Private.** It can read a page only when you ask it to. See [PRIVACY.md](PRIVACY.md).

## Try it

You need [Node](https://nodejs.org) 22 or later. Run `node scripts/build.js`, then:

- **Chrome 120+:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `dist/chrome`.
- **Firefox 140+:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `dist/firefox/manifest.json`. Firefox removes it when it closes.

`Alt+Shift+B` opens the popup. Both shortcuts can be changed in the browser.

## Limits

- Titles are printed as published. APA and Vancouver ask for sentence case: **Edit details** has a button for it, but it cannot know every name, so check the capitals. MLA and Chicago ask for title case, which is up to you.
- Works by the same authors in the same year become 2020a and 2020b in a copied list. A work copied on its own has no letter.
- It has six written styles and cannot import CSL style files. For others, write a template.
- It cannot read inside a PDF. If the address holds no identifier, paste the DOI or title into Look up.
- DOIs from registries other than Crossref and DataCite are cited from the page.

## Development

The extension is strict TypeScript with no runtime dependencies and no bundler. `src/lib` knows about works and formats, not browsers. `src/browser` is the part that talks to one. Start with `src/lib/types.ts`, which describes what the modules pass to each other. Each file in `src/lib/databases` describes what one database sends and turns it into a reference. `scripts/build.js` compiles `src` for each browser, one file to one file, and writes its manifest.

Tests are JavaScript and import the TypeScript files directly, so you need Node 22.18 or later.

```sh
pnpm install
pnpm test            # quick, no network
pnpm test:live       # checks the real databases
pnpm test:chrome     # drives the built extension in Chrome
pnpm test:firefox    # the same in Firefox
pnpm types           # type errors only
pnpm format          # lays out the code with Prettier
pnpm lint            # layout, ESLint, types, then Mozilla's checks
pnpm run package     # zip files for the stores
```

Only `test:live` needs a connection. The browser tests answer for the databases from `test/fixtures/answers.json` (`node test/e2e/record.js` saves them again, `LIVE=1` uses the real ones) and need `openssl`. `test/fixtures/pages.json` holds what real sites publish about themselves; when a site gives a wrong citation, add it there first.

For Firefox, set `FIREFOX` or `GECKODRIVER` if they are not where Selenium looks.

## Problems and ideas

Write to [hello@unorphan.com](mailto:hello@unorphan.com). For a wrong citation, include the link or DOI.

## License

[MIT](LICENSE)

Made by Unorphan, because good tools should never die.

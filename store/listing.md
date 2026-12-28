# Store listing

Everything to paste or upload when Copy Citation is submitted to the Chrome Web Store and Firefox Add-ons. Nothing here has been submitted.

The images are made from the working extension. To make them again: `node scripts/build.js && node scripts/store-images.js`.

## Before submitting

- [x] The website and privacy policy are online. The policy is at https://unorphan.com/copy-citation/privacy/. Keep its text the same as [PRIVACY.md](../PRIVACY.md).
- [x] The extension's website link goes to https://unorphan.com/.
- [x] The version is 1.0.0.
- [ ] Open a Chrome Web Store developer account and a Firefox Add-ons account.
- [ ] Run every test, then `pnpm run package` for the two zip files.

## Name

```text
Copy Citation by Unorphan
```

## Summary

Chrome takes this from the manifest and allows 132 characters. Firefox allows 250.

```text
Copy an accurate citation for the paper, book or page you're reading. BibTeX, RIS, APA, MLA and more.
```

## Description

```text
Get an accurate reference for the paper, book or web page you are reading, ready to paste.

Many tools copy whatever the page says, mistakes included. Copy Citation finds the work's DOI, arXiv ID, PubMed ID or ISBN and looks it up in a public database. If there is no record, it uses the page itself and tells you so.

HOW TO USE IT
• Click the button to see the reference, change the format and copy it.
• Press Alt+Shift+C (Option+Shift+C on a Mac) to copy without opening anything.
• Right-click a link to a paper and choose "Copy citation". You don't have to open the paper first.

WHAT IT DOES
• Writes BibTeX, BibLaTeX, RIS, EndNote, CSL-JSON, Microsoft Word sources, APA 7, MLA 9, Chicago author-date, Harvard, IEEE and Vancouver.
• Warns you when a paper is recorded as retracted, when a preprint has since been published, and when the page and the database disagree.
• Keeps a list as you read, or takes a pasted list of DOIs, and copies or downloads everything together.
• Finds a paper from its title.
• Lets you write your own format, with a live preview.

PRIVATE
No account, no ads, no tracking. It reads a page only when you ask. To look a work up, it sends the identifier, or the title you typed, to Crossref, DataCite, PubMed or Open Library. It never sends the page's address. Your list and settings stay in your browser.

GOOD TO KNOW
• Titles keep the capital letters they were published with. If your style needs sentence case, press the button under Edit details and check the names.
• It can't read the text inside a PDF. If the PDF's address has no DOI or arXiv ID, paste the title into Look up.

Copy Citation is free. It is made by Unorphan, because good tools should never die.

Found a wrong citation? Send the link to hello@unorphan.com.
```

## Images

| File | Use |
| --- | --- |
| `images/1-cite.png` to `images/5-format.png` | Screenshots for both stores, in this order (1280×800) |
| `images/icon-128.png` | Chrome store icon, with the empty border Chrome asks for |
| `images/promo-440x280.png` | Chrome small promo tile |

Descriptions, for stores that ask for them:

1. The popup shows an APA reference for a journal article, checked against Crossref.
2. A message on a reading list confirms that a linked paper's citation was copied.
3. The popup warns that a paper has been retracted.
4. A saved list of four papers, ready to copy as BibTeX.
5. The editor for a custom format, with a live preview.

## Chrome: category and language

Education. English.

## Chrome: privacy practices

**Single purpose**

```text
Create a citation for the work the user is reading or has chosen, and copy it or save it.
```

**Why each permission is needed**

activeTab

```text
Reads the current page's citation details (title, authors, DOI) when the user clicks the button, presses the shortcut or uses the right-click menu. It gives no access to other tabs or at any other time, so the extension asks for no site permissions.
```

scripting

```text
Runs the extension's own function in the current page, after the user asks for a citation, to read the citation details. It also shows a short message there to say whether the citation was copied.
```

storage

```text
Keeps the user's settings, custom formats and saved list in the browser. Recent lookups are kept until the browser closes, so the same work is not requested twice.
```

contextMenus

```text
Adds one item, "Copy citation", to the right-click menu for pages, links and selected text.
```

clipboardWrite

```text
Copies the finished citation when the user asks for it. The extension never reads the clipboard.
```

offscreen

```text
A service worker cannot use the clipboard. When the user copies with the shortcut or the right-click menu, a hidden extension page does the copying and is then closed.
```

**Remote code:** No, I am not using remote code. (All code is in the package. The databases return data only.)

**Data usage**

- Tick **Website content**. The identifier sent to a database can come from the page.
- Leave the others empty. The extension has no accounts, and does not send or keep page addresses or browsing history. The title a person types into Look up is sent too, which the privacy policy says.
- Tick all the statements at the end: data is not sold, not used for anything unrelated, and not used for credit or lending.

Check the names against the form, because Chrome's documentation does not list them.

## Firefox

**Categories:** up to two. Pick the closest to research or search on the form.

**License:** MIT.

**Data collection:** already in the manifest as `websiteContent` and `searchTerms`.

**Source code:** answer yes, the package is compiled from TypeScript. Make the source file with `git archive --format=zip -o dist/source.zip HEAD` and paste these notes:

```text
The package is TypeScript compiled by tsc, one file to one file. Nothing is bundled or minified, and there are no runtime dependencies.

To build it (made on macOS with Node 26 and pnpm; Node 22.18 or later works):
  pnpm install --frozen-lockfile
  node scripts/build.js
The result is in dist/firefox.

To test it, with no account needed:
1. Open https://arxiv.org/abs/1706.03762 and click the toolbar button. The popup shows the reference.
2. Press Alt+Shift+C (Option+Shift+C on a Mac). A message on the page says what was copied.
3. Right-click any link to a DOI or arXiv page and choose "Copy citation".

Requests go only to api.crossref.org, api.datacite.org, eutils.ncbi.nlm.nih.gov and openlibrary.org, and only after the user asks for a citation.
```

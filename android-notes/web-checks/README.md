# Full-editor checks (run in Chromium, the engine behind Android's WebView)

Needs the website's `node_modules` installed (`npm ci` at the repo root) and Playwright.

    node android-notes/web-checks/rich-editor.check.js          # edits a rich note: bold, table cell, checklist, headings, links, lists
    node android-notes/web-checks/website-reads-edits.check.js  # the website's editor library reads that edited note back correctly

Run them in this order: the second reads the note the first one saved.

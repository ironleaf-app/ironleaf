# Ironleaf Clipper (Chrome, Edge, and Firefox)

Clip the open page into your Ironleaf notes: the whole page as a clean article, a `==highlight==` straight into your Highlights Library, a selection, a bookmark, a Read Later item (`#read-later`), or a screenshot of the visible page. Pick where it lands, add tags and a note.

The extension talks only to your own PC (Ironleaf listening on `127.0.0.1`), paired once with the code in Ironleaf, under **Settings › Capture › Web clipper**. When Ironleaf is closed, clips wait locally and send automatically the next time Ironleaf runs.

## Features

- **Article, Selection, Bookmark, Screenshot**: full article extraction with local images, selected fragment, quick link card, or visible tab capture.
- **Clip Highlight** (popup button + right-click **"Clip highlight to Ironleaf"**): wraps selected text on any web page as clean `==selected text==` Markdown with its source title and URL so it lands straight in Ironleaf's **Highlights Library**.
- **Read-Later mode** (popup toggle + right-click **"Save to Ironleaf Read Later"**): tags the clip `#read-later`, includes `read_later: true` metadata, and files cleanly into your **Reading List** (or **Inbox**) folder.

## Install on Chrome or Edge (unpacked)

1. In Ironleaf, open **Settings › Capture › Web clipper**, and choose **Show the folder**. This folder opens.
2. In Chrome, open `chrome://extensions`. In Edge, open `edge://extensions`.
3. Switch on **Developer mode** (top right in Chrome, left side in Edge).
4. Choose **Load unpacked** and pick this folder (`manifest.json` is used automatically).
5. Pin Ironleaf Clipper to the toolbar, open it on any page, and enter the pairing code from Ironleaf Settings. Once only.

## Install on Firefox (Manifest V3)

Firefox uses `manifest.firefox.json` (which sets `browser_specific_settings.gecko.id` to `clipper@ironleaf.kaitiaki-it.com`, `strict_min_version: "109.0"`, and `background.scripts` compatibility).

1. Copy this folder to a scratch directory and replace `manifest.json` with `manifest.firefox.json` (`cp manifest.firefox.json manifest.json`).
2. In Firefox, open `about:debugging#/runtime/this-firefox`.
3. Choose **Load Temporary Add-on…** and select the copied `manifest.json` (or zip that folder as an `.xpi` for signed installation).
4. Pin Ironleaf Clipper to the toolbar, open it on any page, and enter the pairing code from Ironleaf Settings. Once only.

## Files

- `manifest.json`: Manifest V3 for Chrome and Edge.
- `manifest.firefox.json`: Manifest V3 for Firefox (`clipper@ironleaf.kaitiaki-it.com`, Firefox 109+).
- `popup.html`, `popup.css`, `popup.js`: the popup. `popup.html?demo=ready` (or `highlight`, `readlater`, `pair`, `offline`) shows it without a browser extension.
- `fonts/`: Besley, Source Serif and iA Writer Quattro, the same files the app uses, with their licence.
- `background.js`: the background worker (reads the tab, handles context menus, fetches pictures, sends to Ironleaf, queues offline clips).
- `content.js`: reads the open page and current text selection on demand only while clipping.
- `format.js`: pure Markdown highlight (`==text==`) and Read-Later (`#read-later` / Reading List) payload helpers.
- `api.js`: talks to Ironleaf on this PC (ports, pairing token, plain words on failure).
- `queue.js`: clips waiting for Ironleaf.
- `icons/`: the clipper's icon, made from Ironleaf's own (`resources/icon.png`).

// SPDX-License-Identifier: AGPL-3.0-or-later
// The page a shared link opens (ironleaf.kaitiaki-it.com/s/…) draws a note with this, so it reads there as it does in
// the app and on a phone. tools/build-share-page.mjs makes one small file of it for the website.
import { renderMarkdown } from './markdown';

(globalThis as unknown as { IronleafPage: unknown }).IronleafPage = {
  /** The note's words, drawn into a page that already says its title. */
  draw(into: HTMLElement, markdown: string, title = ''): void {
    const text = String(markdown ?? '');
    const first = /^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(text);
    const body = first && first[1]!.trim().toLowerCase() === String(title).trim().toLowerCase() ? text.slice(first[0].length) : text;
    into.replaceChildren(renderMarkdown(body, { doc: into.ownerDocument, readOnly: true, alone: true }));
  },
};

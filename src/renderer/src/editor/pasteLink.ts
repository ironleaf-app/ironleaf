// A web address pasted on its own becomes a link named by its page (3.1, 9 Dec 2026; "paste a web address as a titled
// link"). The address lands at once, as typed; the page's title is fetched by Ironleaf's main process (no cookies, a
// short wait) and, when it comes and the address is still there untouched, the address becomes [Title](address).
// Ctrl+Shift+V, a selection, code, a link being written, or Settings › Writing › "Name pasted links" off keep the plain
// paste. Pure helpers are exported for tests (tests/paste-link.test.mjs).

import { syntaxTree } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';

/** A bare web address, and nothing else. */
export function bareUrl(text: string): string | null {
  const t = text.trim();
  return /^https?:\/\/[^\s<>"'`]+$/i.test(t) && t.length <= 2000 ? t : null;
}

/** A title made safe inside [ ]: brackets escaped, one line, whole (3.1, 10 Dec 2026: never cut with …, t207). */
export function linkTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim().replace(/([[\]\\])/g, '\\$1');
}

/** The Markdown written: [Title](address), with the address in < > when it has brackets or spaces. */
export function titledLink(title: string, url: string): string {
  const target = /[()\s]/.test(url) ? `<${url}>` : url;
  return `[${linkTitle(title)}](${target})`;
}

/** Whether the text just before the cursor is a link being written (`](`, `<`, `[[`), where a plain address belongs. */
export function inLinkSyntax(before: string): boolean {
  return /\]\(\s*$|<\s*$|\[\[[^\]]*$|\]:\s*$/.test(before);
}

let plainUntil = 0;
/** Ctrl+Shift+V (Cmd+Shift+V) was just pressed: the next paste stays plain. */
export function notePlainPasteKey(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'V' || e.key === 'v')) plainUntil = Date.now() + 800;
}

/** Pastes a bare address and names it from its page; false when this paste isn't one to name. */
export function pasteTitledLink(view: EditorView, text: string, on: boolean, fetchTitle: (url: string) => Promise<string>): boolean {
  const url = bareUrl(text);
  if (!url || !on || Date.now() < plainUntil) return false;
  const sel = view.state.selection.main;
  if (!sel.empty) return false;
  const line = view.state.doc.lineAt(sel.from);
  if (inLinkSyntax(line.text.slice(0, sel.from - line.from))) return false;
  // Inside code (a fenced block or `inline`), the address stays as written.
  for (let n: { name: string; parent: unknown } | null = syntaxTree(view.state).resolveInner(sel.from, -1); n; n = n.parent as { name: string; parent: unknown } | null) {
    if (/Code|URL|Link|Autolink/.test(n.name)) return false;
  }
  const at = sel.from;
  view.dispatch({ changes: { from: at, insert: url }, selection: { anchor: at + url.length }, userEvent: 'input.paste' });
  void fetchTitle(url).then(
    (title) => {
      if (!title || !view.dom.isConnected) return;
      const doc = view.state.doc;
      // The address where it was pasted, or (typing moved it) the one copy of it nearby that isn't a link yet.
      let from = doc.sliceString(at, at + url.length) === url ? at : -1;
      if (from < 0) {
        const near = doc.sliceString(Math.max(0, at - 4000), Math.min(doc.length, at + 4000));
        const i = near.indexOf(url);
        if (i >= 0 && near.indexOf(url, i + 1) < 0) from = Math.max(0, at - 4000) + i;
      }
      if (from < 0) return;
      const ahead = doc.sliceString(Math.max(0, from - 2), from);
      if (ahead.endsWith('(') || ahead.endsWith('<')) return;
      const link = titledLink(title, url);
      const head = view.state.selection.main.head;
      const after = from + url.length;
      view.dispatch({ changes: { from, to: after, insert: link }, ...(head === after ? { selection: { anchor: from + link.length } } : {}), userEvent: 'input.paste' });
    },
    () => undefined,
  );
  return true;
}

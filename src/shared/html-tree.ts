// SPDX-License-Identifier: AGPL-3.0-or-later
// A page's HTML as a plain tree of its parts (9.0), for turning what is copied elsewhere into a note. Only names,
// attributes and words: nothing in it is ever run, drawn or fetched. It reads the untidy HTML that Word, Google Docs
// and web pages put on the clipboard: tags left open, tags shut out of order, and Word's own conditional marks.
//
// Pure: no DOM, so the tests read the very same code the app does.

import { decodeEntities } from './vault-merge';

export interface HtmlPart {
  /** Lower case. '' for the whole page. */
  tag: string;
  attrs: Record<string, string>;
  kids: (HtmlPart | string)[];
}

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'area', 'base', 'embed', 'source', 'track', 'wbr']);
/** Their insides are not words. */
const RAW = new Set(['script', 'style', 'title', 'textarea', 'noscript', 'template', 'iframe', 'xml', 'svg']);
/** What opening one of these shuts, when it was left open, and the part it looks no further out than. */
const SHUTS: Record<string, [RegExp, RegExp]> = {
  li: [/^li$/, /^(?:ul|ol)$/],
  dt: [/^d[td]$/, /^dl$/],
  dd: [/^d[td]$/, /^dl$/],
  tr: [/^tr$/, /^table$/],
  td: [/^t[dh]$/, /^(?:tr|table)$/],
  th: [/^t[dh]$/, /^(?:tr|table)$/],
  option: [/^option$/, /^select$/],
};
const BLOCK = /^(?:p|div|h[1-6]|ul|ol|table|blockquote|pre|hr|section|article|header|footer|main|aside|figure|dl)$/;
const DEEPEST = 400;

const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;

export function htmlTree(html: string): HtmlPart {
  const top: HtmlPart = { tag: '', attrs: {}, kids: [] };
  const open: HtmlPart[] = [top];
  const s = String(html ?? '');
  const say = (words: string) => {
    if (words) open.at(-1)!.kids.push(decodeEntities(words));
  };
  /** Shuts the nearest one that `is`, and all left open inside it, looking no further out than `within`. */
  const shut = (is: RegExp, within?: RegExp) => {
    for (let i = open.length - 1; i > 0; i--) {
      if (is.test(open[i].tag)) {
        open.length = i;
        return;
      }
      if (within?.test(open[i].tag)) return;
    }
  };
  for (let i = 0; i < s.length; ) {
    const lt = s.indexOf('<', i);
    if (lt < 0) {
      say(s.slice(i));
      break;
    }
    say(s.slice(i, lt));
    const next = s[lt + 1] ?? '';
    if (s.startsWith('<!--', lt)) {
      // Word on the web and Chrome write <![if !supportLists]> as a comment: only the mark goes, never the words in it.
      const end = s.indexOf('-->', lt + 4);
      i = end < 0 ? s.length : end + 3;
      continue;
    }
    if (next === '!' || next === '?') {
      const end = s.indexOf('>', lt);
      i = end < 0 ? s.length : end + 1;
      continue;
    }
    const name = /^<\/?([a-z][^\s/>]*)/i.exec(s.slice(lt, lt + 80));
    if (!name) {
      say('<');
      i = lt + 1;
      continue;
    }
    // The tag's end is the first bracket outside its quotes.
    let end = lt + name[0].length;
    for (let quote = ''; end < s.length; end++) {
      const c = s[end];
      if (quote) quote = c === quote ? '' : quote;
      else if ((c === '"' || c === "'") && s[end - 1] === '=') quote = c;
      else if (c === '>') break;
    }
    const tag = name[1].toLowerCase();
    if (next === '/') {
      shut(new RegExp(`^${tag.replace(/[^a-z0-9]/g, '\\$&')}$`), /^t[dh]$/.test(tag) ? /^table$/ : /^(?:table|td|th)$/.test(tag) ? undefined : /^t[dh]$/);
      i = end + 1;
      continue;
    }
    const attrs: Record<string, string> = {};
    const inside = s.slice(lt + name[0].length, end);
    for (const m of inside.matchAll(ATTR)) attrs[m[1].toLowerCase()] ??= decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
    i = end + 1;
    const rule = SHUTS[tag];
    if (rule) shut(...rule);
    else if (BLOCK.test(tag)) shut(/^p$/, /^(?:td|th|li|div|table|blockquote)$/);
    const part: HtmlPart = { tag, attrs, kids: [] };
    open.at(-1)!.kids.push(part);
    if (VOID.has(tag) || /\/\s*$/.test(inside)) continue;
    if (RAW.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, 'i').exec(s.slice(i));
      const to = close ? i + close.index : s.length;
      part.kids.push(s.slice(i, to));
      i = close ? to + close[0].length : s.length;
      continue;
    }
    if (open.length < DEEPEST) open.push(part);
  }
  return top;
}

/** Every word in a part, as one string. */
export const wordsIn = (p: HtmlPart | string): string => (typeof p === 'string' ? p : RAW.has(p.tag) ? '' : p.kids.map(wordsIn).join(''));

/** A style attribute's parts, by name. */
export function cssOf(p: HtmlPart): Record<string, string> {
  const out: Record<string, string> = {};
  for (const bit of (p.attrs.style ?? '').split(';')) {
    const at = bit.indexOf(':');
    if (at > 0) out[bit.slice(0, at).trim().toLowerCase()] = bit.slice(at + 1).trim().replace(/\s*!important$/i, '');
  }
  return out;
}

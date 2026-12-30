// SPDX-License-Identifier: AGPL-3.0-or-later
// A web page as a tree of its parts, for the pages OneNote writes: lists stand inside lists with no item between them and
// a page's layout is a table round everything, so what a part means depends on what it is in. Only what those need.

import { decodeEntities } from '../../../shared/vault-merge';

export interface Part {
  /** 'p', 'span' …; '' for words. */
  tag: string;
  attrs: Record<string, string>;
  /** What its style says, by name, the last word winning as a browser has it. */
  style: Record<string, string>;
  text: string;
  of: Part[];
}

const ALONE = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'col', 'wbr', 'area', 'base', 'source', 'track', 'embed', 'param']);
/** A part some pages leave open: the next of its kind ends it. */
const ENDS: Record<string, string[]> = { li: ['li'], p: ['p'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'] };
const HOLDS: Record<string, string[]> = { li: ['ul', 'ol'], p: ['div', 'td', 'th', 'li', 'blockquote', 'ul', 'ol'], tr: ['table'], td: ['tr', 'table'], th: ['tr', 'table'] };
const TOKEN = /<!--[\s\S]*?-->|<![^>]*>|<\?[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

export function styleOf(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const bit of css.split(';')) {
    const at = bit.indexOf(':');
    if (at > 0) out[bit.slice(0, at).trim().toLowerCase()] = bit.slice(at + 1).replace(/\s+/g, ' ').trim();
  }
  return out;
}

export function readTree(html: string): Part {
  const top: Part = { tag: 'top', attrs: {}, style: {}, text: '', of: [] };
  const open = [top];
  const shut = (tag: string, within: string[] = []) => {
    for (let i = open.length - 1; i > 0; i--) {
      if (open[i].tag === tag) return void (open.length = i);
      if (within.includes(open[i].tag)) return;
    }
  };
  let raw = '';
  for (const m of html.matchAll(TOKEN)) {
    const tag = m[2]?.toLowerCase();
    if (raw) {
      if (m[1] && tag === raw) raw = '';
      continue;
    }
    if (!tag) {
      if (!/^<[!?]/.test(m[0])) open[open.length - 1].of.push({ tag: '', attrs: {}, style: {}, text: decodeEntities(m[0]), of: [] });
      continue;
    }
    if (m[1]) {
      shut(tag, tag === 'li' || tag === 'p' ? ['table'] : []);
      continue;
    }
    if (tag === 'script' || tag === 'style') {
      raw = tag;
      continue;
    }
    for (const t of ENDS[tag] ?? []) shut(t, HOLDS[tag]);
    const attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(ATTR)) attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
    const part: Part = { tag, attrs, style: attrs.style ? styleOf(attrs.style) : {}, text: '', of: [] };
    open[open.length - 1].of.push(part);
    if (!ALONE.has(tag) && !m[3].endsWith('/')) open.push(part);
  }
  return top;
}

/** The first part that is one of these, itself or inside it. */
export function find(part: Part, is: (p: Part) => boolean): Part | null {
  if (is(part)) return part;
  for (const p of part.of) {
    const found = find(p, is);
    if (found) return found;
  }
  return null;
}

/** Its words, as one line. */
export const textOf = (p: Part): string => (p.tag === '' ? p.text : p.tag === 'br' ? ' ' : p.of.map(textOf).join(''));
export const lineOf = (p: Part): string => textOf(p).replace(/[\s\u00a0]+/g, ' ').trim();

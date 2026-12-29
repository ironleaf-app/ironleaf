// Outliners: what Logseq's folder (./logseq.ts) and Roam's JSON export share, and Roam's reader. Both keep a page as a
// tree of blocks; both let a block be referred to by its id — ((id)) — and drawn in another page — {{embed ((id))}};
// both mark tasks with words (TODO, DONE) and give a page properties as "key:: value". In the vault: a page becomes a
// note whose blocks are a nested list, a block someone refers to carries " ^id" (src/shared/blocks.ts) so the reference
// becomes [[Note#^id]] and the embed ![[Note#^id]], tasks become tick boxes, page properties go to the top of the note,
// and journal pages become the vault's daily notes. Read from the open file formats alone.

import type { PropValue } from '../../shared/frontmatter';
import { roamAssetLink, type RoamSiblings } from './roam-assets';
import { fileSafe, firstWords, isoDay, linkToken, tagSafe, type SourceFile, type SourceItem, type SourceRead } from './source';

const PROP_LINE = /^([A-Za-z][\w-]*)::[ \t]*(.*)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An id as a line's name can be written (letters, digits, dashes); a long one by its end, the part made at random. */
export const blockId = (id: string) => (UUID.test(id) ? id.slice(-8) : id).replace(/[^A-Za-z0-9-]/g, '-').replace(/^-+/, '');

/** A property's words as a value: "a, b" lists for tags and aliases, [[links]] unwrapped there. */
export function propValue(key: string, raw: string): PropValue {
  const t = raw.trim();
  if (/^(tags|alias|aliases)$/i.test(key)) return t.split(',').map((s) => s.trim().replace(/^\[\[|\]\]$/g, '').replace(/^#/, '')).filter(Boolean).map((s) => (/^tags$/i.test(key) ? tagSafe(s) : s));
  if (/^-?\d+(\.\d+)?$/.test(t) && t.length < 16) return Number(t);
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  return t;
}

export interface Pages {
  /** A page's name (lower case, aliases too) → its id. */
  byName: Map<string, string>;
  /** A block's id → its page's id and its words (for a reference's label). */
  blocks: Map<string, { page: string; text: string }>;
  /** Block ids something refers to (only those carry ^id). */
  referred: Set<string>;
  /** A page name that is a day, as YYYY-MM-DD: a link to it goes to that day's note, there yet or not. */
  day?(name: string): string | null;
}

/** A block's words in vault Markdown: references, embeds, page links, tags, tasks and the outliner's own marks. */
export function inline(text: string, pages: Pages, o: { roam: boolean }): string {
  let s = text;
  const ref = (id: string, embed: boolean, label = '') => {
    const b = pages.blocks.get(id);
    if (!b) return embed ? '' : label || `((${id}))`;
    return linkToken(embed ? 'embed-note' : 'note', `${b.page}#^${blockId(id)}`, embed ? '' : label || firstWords(cleanLabel(marker(b.text)), 160));
  };
  const page = (name: string, embed: boolean, label = '') => {
    const key = name.trim().toLowerCase();
    const day = pages.day?.(name) ?? null;
    const id = pages.byName.get(key) ?? (day ? pages.byName.get(day) : undefined);
    if (!id && day) return linkToken('day', day, label || name.trim());
    if (!id) return embed ? `![[${name}]]` : label ? `[[${name}|${label}]]` : `[[${name}]]`;
    // A link written to an alias keeps the words written ("[[Veggie patch]]" to the page Garden).
    return linkToken(embed ? 'embed-note' : 'note', id, label || (id !== `page:${key}` ? name.trim() : ''));
  };
  // Embeds first (they hold a reference or a link inside).
  s = s.replace(/\{\{(?:\[\[)?embed(?:\]\])?:?\s*\(\(([^()\s]+)\)\)\s*\}\}/gi, (_, id: string) => ref(id, true));
  s = s.replace(/\{\{(?:\[\[)?embed(?:\]\])?:?\s*\[\[([^\]]+)\]\]\s*\}\}/gi, (_, name: string) => page(name, true));
  // Tasks written as Roam's buttons.
  s = s.replace(/^\{\{\[\[TODO\]\]\}\}\s*|^\{\{TODO\}\}\s*/, '[ ] ').replace(/^\{\{\[\[DONE\]\]\}\}\s*|^\{\{DONE\}\}\s*/, '[x] ');
  // [label]([[Page]]) and [label](((id))): a page or a block, under other words.
  s = s.replace(/\[([^\]\n]+)\]\(\(\(([^()\s]+)\)\)\)/g, (_, label: string, id: string) => ref(id, false, label));
  s = s.replace(/\[([^\]\n]+)\]\(\[\[([^\]]+)\]\]\)/g, (_, label: string, name: string) => page(name, false, label));
  s = s.replace(/\(\(([^()\s]+)\)\)/g, (_, id: string) => ref(id, false));
  // Tags: #[[two words]] → #two-words; a page link stays a link to the page.
  s = s.replace(/#\[\[([^\]]+)\]\]/g, (_, t: string) => `#${tagSafe(t)}`);
  s = s.replace(/(^|[^!\w])\[\[([^\]\n]+)\]\]/g, (_, before: string, name: string) => `${before}${page(name, false)}`);
  if (o.roam) s = s.replace(/__([^_\n]+)__/g, '*$1*').replace(/\^\^([^^\n]+)\^\^/g, '==$1==');
  return s;
}

export const cleanLabel = (t: string) => t.replace(/\(\([^)]*\)\)/g, '').replace(/\[\[([^\]]*)\]\]/g, '$1').replace(/\{\{[^}]*\}\}/g, '').replace(/[*_=~`#]/g, '').replace(/^\[[ x/-]\]\s*/, '');

/** A task marker at a block's start as a tick box. */
function marker(text: string): string {
  const m = /^(TODO|DOING|NOW|LATER|WAIT|WAITING|DONE|CANCELED|CANCELLED)\s+/.exec(text);
  if (!m) return text;
  const rest = text.slice(m[0].length);
  if (m[1] === 'DONE') return `[x] ${rest}`;
  if (m[1].startsWith('CANCEL')) return `[x] ~~${rest}~~`;
  return `[ ] ${rest}`;
}

// ── Roam ────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface RoamBlock {
  string?: string;
  uid?: string;
  heading?: number;
  children?: RoamBlock[];
  'create-time'?: number;
  'edit-time'?: number;
}
interface RoamPage {
  title?: string;
  uid?: string;
  children?: RoamBlock[];
  'create-time'?: number;
  'edit-time'?: number;
}

/** Whether a parsed JSON is a Roam graph export. */
export const isRoamExport = (j: unknown): j is RoamPage[] => Array.isArray(j) && j.length > 0 && j.slice(0, 5).every((p) => p && typeof p === 'object' && typeof (p as RoamPage).title === 'string' && (!('children' in p) || Array.isArray((p as RoamPage).children)));

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Roam's daily page title ("October 28th, 2026") as its day. */
export function roamDay(title: string): string | null {
  const m = /^([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th), (\d{4})$/.exec(title.trim());
  const mo = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (!m || mo < 0) return null;
  const d = new Date(Number(m[3]), mo, Number(m[2]));
  return d.getMonth() === mo ? isoDay(d) : null;
}

export function readRoam(json: RoamPage[], name: string, siblings?: RoamSiblings): SourceRead {
  const pages: Pages = { byName: new Map(), blocks: new Map(), referred: new Set() };
  const idOf = (p: RoamPage) => `page:${(p.title ?? '').toLowerCase()}`;
  const walk = (bs: RoamBlock[] | undefined, page: string) => {
    for (const b of bs ?? []) {
      if (b.uid) pages.blocks.set(b.uid, { page, text: b.string ?? '' });
      for (const m of (b.string ?? '').matchAll(/\(\(([^()\s]+)\)\)/g)) pages.referred.add(m[1]);
      walk(b.children, page);
    }
  };
  for (const p of json) {
    if (!p.title) continue;
    pages.byName.set(p.title.toLowerCase(), idOf(p));
    walk(p.children, idOf(p));
  }
  const items: SourceItem[] = [];
  const skipped: { what: string; why: string }[] = [];
  for (const p of json) {
    if (!p.title) continue;
    const props: Record<string, PropValue> = {};
    const top = [...(p.children ?? [])];
    // Attributes at the top of a page ("Type:: Book") are its properties.
    while (top.length && !top[0].children?.length && PROP_LINE.test((top[0].string ?? '').trim())) {
      const m = PROP_LINE.exec(top.shift()!.string!.trim())!;
      props[m[1]] = propValue(m[1], m[2]);
    }
    const lines: string[] = [];
    const put = (bs: RoamBlock[], depth: number) => {
      for (const b of bs) {
        const [first, ...rest] = (b.string ?? '').replace(/\r\n?/g, '\n').split('\n');
        const keepId = b.uid && pages.referred.has(b.uid) ? ` ^${blockId(b.uid)}` : '';
        const text = inline(marker(first), pages, { roam: true });
        const indent = '  '.repeat(depth);
        if (depth === 0 && b.heading && b.heading >= 1 && b.heading <= 3) {
          lines.push('', `${'#'.repeat(b.heading + 1)} ${text}${keepId}`, '');
          put(b.children ?? [], 0);
          continue;
        }
        const cont = rest.map((l) => `${indent}  ${inline(l, pages, { roam: true })}`);
        if (cont.length) lines.push(`${indent}- ${text}`, ...cont.slice(0, -1), `${cont[cont.length - 1]}${keepId}`);
        else lines.push(`${indent}- ${text}${keepId}`);
        put(b.children ?? [], depth + 1);
      }
    };
    put(top, 0);
    // A file link with no web address (F23, 10.0 item 16): beside the export it comes with the page, else words, said.
    const own: SourceFile[] = [];
    const missing: string[] = [];
    const miss = (href: string) => {
      if (!missing.includes(href)) missing.push(href);
    };
    for (let i = 0; i < lines.length; i++) {
      lines[i] = lines[i].replace(/(!?)\[([^\]\n]*)\]\(([^)\s]+)\)/g, (all: string, bang: string, label: string, href: string) => {
        if (siblings) return roamAssetLink(all, bang, label, href, siblings, own, miss);
        if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#')) return all;
        if (!/\.[a-z0-9]{1,5}(?:[?#]|$)/i.test(href)) return all;
        miss(href);
        return label || (bang ? '(a picture not in the export)' : href);
      });
    }
    if (missing.length) skipped.push({ what: p.title, why: `${missing.length === 1 ? 'a file it links to' : `${missing.length} files it links to`} isn’t in the export (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? `, and ${missing.length - 3} more` : ''})` });
    const day = roamDay(p.title);
    if (p['create-time']) props.created = isoDay(new Date(p['create-time']));
    const parts = p.title.split('/').map((x) => fileSafe(x));
    items.push({ id: idOf(p), title: day ?? parts[parts.length - 1], folder: day ? '' : parts.slice(0, -1).join('/'), props, body: lines.length ? `${lines.join('\n').replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n')}\n` : '', files: own, ...(day ? { day } : {}) });
  }
  if (siblings?.capped) skipped.push({ what: 'Some files beside the export', why: 'only the first levels were looked at' });
  return { kind: 'roam', name, items, views: [], skipped };
}

export { UUID };

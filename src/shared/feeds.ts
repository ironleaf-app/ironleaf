// SPDX-License-Identifier: AGPL-3.0-or-later
// The Reading list (3.1 wave D, 9 Dec 2026, item #14): links saved to read later, clipped pages and the new posts of the
// feeds the person follows, in one list. This is the pure half: reading a feed (RSS 2.0, RSS 1.0 and Atom), finding a
// page's own feed, and keeping the list (what is new, what was read, at most so many). The main side fetches through
// the safe web reader (src/main/reading.ts); the window shows it (views/ReadingList.tsx).

export interface FeedItem {
  /** The feed's own id for the post, else its link. */
  id: string;
  url: string;
  title: string;
  /** A few lines about it, as plain words. */
  summary: string;
  author: string;
  /** When it was posted (ms), 0 when the feed doesn't say. */
  published: number;
}

export interface ParsedFeed {
  title: string;
  site: string;
  items: FeedItem[];
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…' };
const entities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENT[e.toLowerCase()] ?? whole;
  });

/** An element's words: CDATA opened, tags taken out, entities read, spaces tidied. */
export function plainWords(raw: string): string {
  const cdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Escaped HTML inside (a description holding &lt;p&gt;) is read twice: once to HTML, once to words.
  const once = /&lt;[a-z/!]/i.test(cdata) ? entities(cdata) : cdata;
  return entities(once.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const tagText = (xml: string, names: string[]): string => {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(xml);
    if (m) return m[1];
  }
  return '';
};

const attr = (tag: string, name: string): string => entities(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(2).find((x) => x !== undefined) ?? '');

/** A web address made whole against the feed's own, only http(s); '' otherwise. */
export function feedLink(raw: string, base: string): string {
  try {
    const u = new URL(raw.trim(), base || undefined);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

const when = (raw: string): number => {
  const t = Date.parse(plainWords(raw));
  return Number.isFinite(t) ? t : 0;
};

/** Whether a body is a feed (and not a web page). */
export function looksLikeFeed(text: string): boolean {
  const head = text.slice(0, 2000).toLowerCase();
  return /<rss\b|<feed\b|<rdf:rdf\b/.test(head);
}

/** A feed's title, its site and its posts (newest first; at most `max`). */
export function parseFeed(xml: string, feedUrl: string, max = 60): ParsedFeed {
  const text = String(xml ?? '');
  if (!looksLikeFeed(text)) throw new Error('That address isn’t a feed. Try the site’s own address, and Ironleaf looks for its feed.');
  const atom = /<feed\b/i.test(text.slice(0, 2000));
  const items: FeedItem[] = [];
  const head = text.split(/<(?:item|entry)\b/i)[0];
  const title = plainWords(tagText(head, ['title'])) || new URL(feedUrl).hostname;
  let site = '';
  if (atom) {
    for (const m of head.matchAll(/<link\b[^>]*>/gi)) if (!/rel\s*=\s*["']self/i.test(m[0])) site = site || feedLink(attr(m[0], 'href'), feedUrl);
  } else site = feedLink(plainWords(tagText(head, ['link'])), feedUrl);
  const parts = text.split(atom ? /<entry\b/i : /<item\b/i).slice(1);
  for (const raw of parts) {
    const body = raw.split(atom ? /<\/entry>/i : /<\/item>/i)[0];
    let url = '';
    if (atom) {
      const links = [...body.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
      const alt = links.find((l) => !/rel\s*=/i.test(l) || /rel\s*=\s*["']alternate/i.test(l)) ?? links[0] ?? '';
      url = feedLink(attr(alt, 'href'), feedUrl);
    } else {
      url = feedLink(plainWords(tagText(body, ['link'])), feedUrl);
      if (!url) {
        const guid = plainWords(tagText(body, ['guid']));
        if (/^https?:/i.test(guid)) url = feedLink(guid, feedUrl);
      }
    }
    if (!url) continue;
    const id = plainWords(tagText(body, atom ? ['id'] : ['guid'])) || url;
    const summary = plainWords(tagText(body, atom ? ['summary', 'content'] : ['description', 'content:encoded', 'summary'])).slice(0, 400);
    const author = plainWords(atom ? tagText(tagText(body, ['author']), ['name']) : tagText(body, ['dc:creator', 'author'])).slice(0, 120);
    const published = when(tagText(body, atom ? ['published', 'updated'] : ['pubDate', 'dc:date', 'published']));
    items.push({ id: id.slice(0, 500), url, title: (plainWords(tagText(body, ['title'])) || url).slice(0, 300), summary, author, published });
  }
  items.sort((a, b) => b.published - a.published);
  return { title: title.slice(0, 200), site, items: items.slice(0, max) };
}

/** A web page's own feeds, from its <link rel="alternate"> tags (RSS or Atom), made whole. */
export function findFeedLinks(html: string, page: string): string[] {
  const out: string[] = [];
  for (const m of String(html ?? '').matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/rel\s*=\s*["'][^"']*alternate/i.test(tag)) continue;
    if (!/type\s*=\s*["']application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = feedLink(attr(tag, 'href'), page);
    if (href && !out.includes(href)) out.push(href);
  }
  return out;
}

// ── The list ────────────────────────────────────────────────────────────────────────────────────────────────────

export type ReadingFrom = 'feed' | 'link' | 'clip';

export interface ReadingItem {
  id: string;
  url: string;
  title: string;
  site: string;
  summary: string;
  author: string;
  published: number;
  /** When it came into the list (ms). */
  added: number;
  from: ReadingFrom;
  /** The feed it came from (its address). */
  feed?: string;
  read: boolean;
  /** Kept as a note (read later): its path. */
  saved?: string;
  /** Kept on purpose, so it is never cleared away. */
  starred?: boolean;
  /** How many words it has, once they have been here: its note's, or the page's when it was opened. */
  words?: number;
  /** How far down it the reading has got, 0 to 1. */
  far?: number;
  /** When it was read to the end or marked read (ms). Nothing for one marked with all the others. */
  done?: number;
}

export interface FeedEntry {
  url: string;
  title: string;
  site: string;
  added: number;
  checked: number;
  /** What went wrong the last time it was read ('' when it was fine). */
  problem: string;
}

export interface ReadingStore {
  feeds: FeedEntry[];
  items: ReadingItem[];
}

export const READING_MAX = 600;
export const FEEDS_MAX = 100;

export const emptyReading = (): ReadingStore => ({ feeds: [], items: [] });

/** A store read back from disk, made safe (anything odd left out). */
export function cleanReading(raw: unknown): ReadingStore {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, n = 500) => (typeof v === 'string' ? v.slice(0, n) : '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  // Rows that aren't objects (a null, a number) are left out, never read (3.1 review: one null broke the whole list).
  const rowsOf = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x));
  const feeds = rowsOf(r.feeds)
    .filter((f) => feedLink(s(f.url, 2000), '') !== '')
    .slice(0, FEEDS_MAX)
    .map((f) => ({ url: s(f.url, 2000), title: s(f.title, 200), site: s(f.site, 2000), added: num(f.added), checked: num(f.checked), problem: s(f.problem, 300) }));
  const items = rowsOf(r.items)
    .filter((i) => s(i.id) && feedLink(s(i.url, 2000), '') !== '')
    .slice(0, READING_MAX)
    .map((i) => ({
      id: s(i.id),
      url: s(i.url, 2000),
      title: s(i.title, 300),
      site: s(i.site, 200),
      summary: s(i.summary, 400),
      author: s(i.author, 120),
      published: num(i.published),
      added: num(i.added),
      from: (['feed', 'link', 'clip'].includes(String(i.from)) ? i.from : 'link') as ReadingFrom,
      ...(s(i.feed, 2000) ? { feed: s(i.feed, 2000) } : {}),
      read: i.read === true,
      ...(s(i.saved, 1000) ? { saved: s(i.saved, 1000) } : {}),
      ...(i.starred === true ? { starred: true } : {}),
      ...(num(i.words) > 0 ? { words: num(i.words) } : {}),
      ...(num(i.far) > 0 && num(i.far) <= 1 ? { far: num(i.far) } : {}),
      ...(num(i.done) > 0 ? { done: num(i.done) } : {}),
    }));
  return { feeds, items };
}

/** An item's id: its feed's id for it, else its address without the bits that change. */
export function readingId(url: string, feedId?: string): string {
  const base = feedId || url.replace(/#.*$/, '').replace(/[?&]utm_[^&]*/g, '');
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) h = Math.imul(h ^ base.charCodeAt(i), 16777619);
  return `r${(h >>> 0).toString(36)}`;
}

/** New posts from a feed into the list: only ones not there yet (and never ones already read and cleared). The list is
 *  kept to READING_MAX, dropping the oldest read ones first, never a starred or kept one. Returns how many were new. */
export function addFeedItems(store: ReadingStore, feed: { url: string; title: string }, items: FeedItem[], now: number, gone: ReadonlySet<string> = new Set()): number {
  const have = new Set(store.items.map((i) => i.id));
  let added = 0;
  // A feed seen for the first time brings its newest ten, not its whole history.
  const first = !store.items.some((i) => i.feed === feed.url);
  for (const it of first ? items.slice(0, 10) : items) {
    const id = readingId(it.url, `${feed.url}\u0000${it.id}`);
    if (have.has(id) || gone.has(id)) continue;
    store.items.push({ id, url: it.url, title: it.title, site: feed.title, summary: it.summary, author: it.author, published: it.published, added: now, from: 'feed', feed: feed.url, read: false });
    have.add(id);
    added++;
  }
  trimReading(store);
  return added;
}

/** The list kept to READING_MAX: the oldest read posts go first, then the oldest unread feed posts; kept and starred
 *  ones stay. */
export function trimReading(store: ReadingStore): void {
  if (store.items.length <= READING_MAX) return;
  const keep = (i: ReadingItem) => i.starred || i.saved || i.from !== 'feed';
  const order = [...store.items].filter((i) => !keep(i)).sort((a, b) => Number(b.read) - Number(a.read) || a.added - b.added);
  const drop = new Set(order.slice(0, store.items.length - READING_MAX).map((i) => i.id));
  store.items = store.items.filter((i) => !drop.has(i.id));
}

/** The list in the order to read: unread first, newest first. */
export function readingOrder(items: readonly ReadingItem[]): ReadingItem[] {
  return [...items].sort((a, b) => Number(a.read) - Number(b.read) || (b.published || b.added) - (a.published || a.added));
}

/** "3 hours ago", "2 days ago", "12 Mar". */
export function readingAgo(t: number, now: number): string {
  if (!t) return '';
  const m = Math.round((now - t) / 60_000);
  if (m < 60) return m <= 1 ? 'just now' : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'an hour ago' : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d < 14) return d === 1 ? 'yesterday' : `${d} days ago`;
  return new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

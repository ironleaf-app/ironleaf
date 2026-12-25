// SPDX-License-Identifier: AGPL-3.0-or-later
// Reading, wave D of 3.1 (9 Dec 2026): the main side of three things that belong together.
//   - Book highlights in (#13): a Kindle's "My Clippings.txt" or a Kobo reader's exported annotations (text or web page)
//     become one note per book; bringing the file in again adds only new highlights (src/shared/book-highlights.ts).
//     A Kobo reader's own database file is not read: no database reader ships with Ironleaf.
//   - The Highlights library (#16): every highlight in the vault, gathered here (src/shared/highlights-index.ts).
//   - The Reading list (#14): links to read later, clipped pages and the posts of followed feeds, in one list kept in
//     .neuralvault/reading.json (it travels with the vault). Feeds and pages are fetched only through the safe web
//     reader (src/main/web-read.ts webGet and readCapped: open web only, redirects checked, bodies capped).
// Private notes are never read, listed or written here.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { OpenDialogOptions, OpenDialogReturnValue } from 'electron';
import { bookFileName, bookNote, mergeBookNote, readBookFile, type BookRead } from '../shared/book-highlights';
import { clipFrontMatter, clipStamp, extractArticle } from '../shared/clipper';
import { addFeedItems, cleanReading, emptyReading, feedLink, findFeedLinks, looksLikeFeed, parseFeed, readingId, trimReading, type ReadingItem, type ReadingStore } from '../shared/feeds';
import { noteLibrary, pdfLibrary, type LibraryHighlight } from '../shared/highlights-index';
import { isSidecarPath, parseSidecar } from '../shared/pdf-highlights';
import { isPrivatePath } from '../shared/private';
import { reach, setRead, wordsIn } from '../shared/reading-sums';
import type { NoteMeta } from '../shared/types';
import { readCapped, webGet } from './web-read';

export interface ReadingDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  requireCreate(): Promise<void>;
  /** The open vault's folder on disk (null when none is open). */
  root(): string | null;
  index: { allMeta(): NoteMeta[]; content(rel: string): string | undefined; get(rel: string): NoteMeta | undefined };
  /** Writes a note as the person's own change. */
  writeNote(rel: string, text: string): Promise<void>;
  /** A free name for a new note in a folder. */
  freeName(folder: string, base: string, ext: string): Promise<string>;
  /** Files left out (templates, excluded folders). */
  skip(rel: string): boolean;
  showOpen(options: OpenDialogOptions): Promise<OpenDialogReturnValue>;
  today(): string;
  log(message: string): void;
  /** Tests: a stand-in for the network. */
  fetchImpl?: typeof fetch;
}

export const BOOKS_FOLDER = 'Reading/Books';
export const SAVED_FOLDER = 'Reading/Saved';
const STORE = '.neuralvault/reading.json';
const BOOK_FILE_MAX = 30 * 1024 * 1024;
const FEED_MAX = 3 * 1024 * 1024;
const PAGE_MAX = 4 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Ironleaf';

export interface BookPreview {
  token: string;
  source: 'kindle' | 'kobo';
  file: string;
  books: { title: string; author: string; highlights: number; fresh: number; exists: boolean }[];
  skipped: number;
}

export interface ReadingArticle {
  id: string;
  url: string;
  title: string;
  site: string;
  author: string;
  published: string;
  markdown: string;
  saved?: string;
}

export function registerReading(d: ReadingDeps): { refreshFeeds(): Promise<number> } {
  let pending: { token: string; read: BookRead; file: string } | null = null;
  const articles = new Map<string, ReadingArticle>();
  let store: ReadingStore | null = null;
  let storeRoot = '';
  let writing: Promise<void> = Promise.resolve();
  /** Items removed by hand, so a feed never brings them back. */
  const gone = new Set<string>();
  /** The same items as they were, while this window may still ask for one back. */
  const takenOff = new Map<string, ReadingItem>();
  /** How long each kept page's note is, until it changes. */
  const counted = new Map<string, { at: number; words: number }>();

  const rootNow = (): string => {
    const r = d.root();
    if (!r) throw new Error('Open your notes first.');
    return r;
  };

  async function load(): Promise<ReadingStore> {
    const root = rootNow();
    if (store && storeRoot === root) return store;
    const text = await fsp.readFile(path.join(root, STORE), 'utf8').catch(() => '');
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    store = parsed ? cleanReading(parsed) : emptyReading();
    gone.clear();
    takenOff.clear();
    for (const g of Array.isArray((parsed as { gone?: unknown })?.gone) ? ((parsed as { gone: unknown[] }).gone as unknown[]) : []) if (typeof g === 'string') gone.add(g);
    storeRoot = root;
    return store;
  }

  function save(): Promise<void> {
    const root = storeRoot;
    const s = store;
    if (!root || !s) return Promise.resolve();
    // After the last write however it went (a failed one once made every later write skip).
    writing = writing
      .catch(() => undefined)
      .then(async () => {
        const abs = path.join(root, STORE);
        await fsp.mkdir(path.dirname(abs), { recursive: true });
        const tmp = `${abs}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, `${JSON.stringify({ ...s, gone: [...gone].slice(-2000) }, null, 1)}\n`, 'utf8');
        await fsp.rename(tmp, abs);
      });
    return writing;
  }

  const visible = (rel: string) => !isPrivatePath(rel) && !d.skip(rel);

  // ── Book highlights ──────────────────────────────────────────────────────────────────────────────────────────

  /** The book notes already in the vault, by their file name for the book (lower case): the book they say they are
   *  (their `book:`, kept when the note is renamed; 3.1 review), else their title. */
  const bookNotes = (): Map<string, string> => {
    const out = new Map<string, string>();
    const named: [string, string][] = [];
    for (const m of d.index.allMeta()) {
      if (!visible(m.path) || m.props?.['highlights-from'] === undefined) continue;
      out.set(m.title.toLowerCase(), m.path);
      // A title written plain (book: 1984) reads back as a number: still the book's name.
      const said = m.props?.book;
      const book = typeof said === 'number' || typeof said === 'boolean' ? String(said) : said;
      if (typeof book === 'string' && book.trim()) named.push([bookFileName(book).toLowerCase(), m.path]);
    }
    for (const [k, p] of named) out.set(k, p);
    return out;
  };

  function preview(read: BookRead, file: string): BookPreview {
    const token = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    pending = { token, read, file };
    const have = bookNotes();
    return {
      token,
      source: read.source,
      file,
      skipped: read.skipped,
      books: read.books.map((b) => {
        const rel = have.get(bookFileName(b.title).toLowerCase());
        const fresh = rel ? mergeBookNote(d.index.content(rel) ?? '', b).added : b.highlights.length;
        return { title: b.title, author: b.author, highlights: b.highlights.length, fresh, exists: !!rel };
      }),
    };
  }

  d.handle('reading:books-pick', async () => {
    const r = await d.showOpen({ title: 'Bring in book highlights', buttonLabel: 'Read it', properties: ['openFile'], filters: [{ name: 'Highlights files', extensions: ['txt', 'html', 'htm'] }, { name: 'All files', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const abs = r.filePaths[0];
    if (/\.sqlite$/i.test(abs)) throw new Error('Ironleaf can’t read the reader’s own database file. Export the annotations from the reader as a text or web page file and pick that.');
    const st = await fsp.stat(abs);
    if (st.size > BOOK_FILE_MAX) throw new Error('That file is too large to be a highlights file.');
    const text = await fsp.readFile(abs, 'utf8');
    const read = readBookFile(path.basename(abs), text);
    if (!read.books.length) throw new Error('No highlights were found in that file. Pick “My Clippings.txt” from a Kindle, or a Kobo reader’s exported annotations.');
    return preview(read, path.basename(abs));
  });

  /** For the tests and the import screen's own sample: read words given directly. */
  d.handle('reading:books-read', (name: unknown, text: unknown) => {
    if (typeof name !== 'string' || typeof text !== 'string' || text.length > BOOK_FILE_MAX) throw new Error('That file can’t be read.');
    const read = readBookFile(name, text);
    if (!read.books.length) throw new Error('No highlights were found in that file.');
    return preview(read, path.basename(name));
  });

  d.handle('reading:books-import', async (token: unknown) => {
    if (!pending || token !== pending.token) throw new Error('Pick the file again.');
    // Taken at once, so the same file brought in twice at once makes each book once (3.1 review).
    const taken = pending;
    pending = null;
    try {
      await d.requireCreate();
    } catch (err) {
      pending ??= taken;
      throw err;
    }
    const { read } = taken;
    const have = bookNotes();
    let made = 0;
    let added = 0;
    let updated = 0;
    const paths: string[] = [];
    for (const b of read.books) {
      const name = bookFileName(b.title);
      const rel = have.get(name.toLowerCase());
      if (rel) {
        const before = d.index.content(rel) ?? '';
        const m = mergeBookNote(before, b);
        if (m.added) {
          await d.writeNote(rel, m.text);
          updated++;
          added += m.added;
          paths.push(rel);
        }
        continue;
      }
      const fresh = await d.freeName(BOOKS_FOLDER, name, 'md');
      await d.writeNote(fresh, bookNote(b, read.source, d.today()));
      made++;
      added += b.highlights.length;
      paths.push(fresh);
    }
    const words = !made && !updated ? 'Nothing new: every highlight was already in.' : `${added} ${added === 1 ? 'highlight' : 'highlights'} in: ${made ? `${made} new ${made === 1 ? 'book' : 'books'}` : ''}${made && updated ? ', ' : ''}${updated ? `${updated} ${updated === 1 ? 'book' : 'books'} brought up to date` : ''}.`;
    return { made, updated, added, paths, words, folder: BOOKS_FOLDER };
  });

  // ── The Highlights library ───────────────────────────────────────────────────────────────────────────────────

  d.handle('reading:highlights', (): LibraryHighlight[] => {
    const all: LibraryHighlight[] = [];
    for (const m of d.index.allMeta()) {
      if (!visible(m.path) || !m.path.endsWith('.md')) continue;
      const text = d.index.content(m.path) ?? '';
      if (isSidecarPath(m.path)) {
        try {
          const doc = parseSidecar(text);
          all.push(...pdfLibrary({ path: m.path, pdf: m.path.replace(/ \(highlights\)\.md$/i, '.pdf'), title: m.title.replace(/ \(highlights\)$/i, ''), mtime: m.mtime, highlights: doc.highlights }));
        } catch {
          // A highlights note that can't be read lists nothing.
        }
        continue;
      }
      const book = m.props?.['highlights-from'] !== undefined;
      const clip = m.props?.clipped !== undefined;
      if (!book && !clip && !text.includes('==') && !text.includes('<mark class="nv-')) continue;
      all.push(...noteLibrary({ path: m.path, title: m.title, text, mtime: m.mtime, props: m.props }));
      if (all.length > 20_000) break;
    }
    return all;
  });

  // ── The Reading list ─────────────────────────────────────────────────────────────────────────────────────────

  /** Pages clipped in the last 90 days come into the list once, as already-kept items. */
  function takeClips(s: ReadingStore): boolean {
    const known = new Set(s.items.map((i) => i.saved).filter(Boolean));
    const since = Date.now() - 90 * 86_400_000;
    let changed = false;
    for (const m of d.index.allMeta()) {
      if (m.props?.clipped === undefined || known.has(m.path) || !visible(m.path) || m.mtime < since) continue;
      const url = feedLink(String(m.props?.source ?? ''), '');
      if (!url) continue;
      const id = readingId(url);
      if (gone.has(id) || s.items.some((i) => i.id === id)) continue;
      s.items.push({ id, url, title: m.title, site: String(m.props?.site ?? new URL(url).hostname), summary: '', author: String(m.props?.author ?? ''), published: 0, added: m.mtime, from: 'clip', read: false, saved: m.path });
      changed = true;
    }
    if (changed) trimReading(s);
    return changed;
  }

  async function list(): Promise<ReadingStore> {
    const s = await load();
    // A kept note that was deleted or made private since is no longer kept.
    for (const i of s.items) if (i.saved && (!d.index.get(i.saved) || !visible(i.saved))) delete i.saved;
    const more = takeClips(s);
    for (const i of s.items) if (i.saved) i.words = lengthOf(i.saved);
    if (more) await save();
    return s;
  }

  function lengthOf(rel: string): number | undefined {
    const at = d.index.get(rel)?.mtime ?? 0;
    if (counted.get(rel)?.at !== at) counted.set(rel, { at, words: wordsIn(d.index.content(rel) ?? '') });
    return counted.get(rel)!.words || undefined;
  }

  d.handle('reading:list', () => list());

  const get = async (id: unknown): Promise<ReadingItem> => {
    const s = await load();
    const it = s.items.find((i) => i.id === id);
    if (!it) throw new Error('That isn’t in your reading list any more.');
    return it;
  };

  /** Fetches an address through the safe web reader, at most `max` bytes, as words and its content type. */
  async function fetchText(url: string, max: number, accept: string): Promise<{ text: string; type: string; url: string; cut: boolean }> {
    const r = await webGet(url, { fetchImpl: d.fetchImpl, timeoutMs: 20_000, headers: { accept, 'user-agent': UA } }).catch((err: unknown) => {
      throw new Error(err instanceof Error && /open web|somewhere else|doesn’t read|reached|address/.test(err.message) ? err.message : `${new URL(url).hostname} couldn’t be reached just now.`);
    });
    if (!r.ok) {
      await r.body?.cancel().catch(() => {});
      throw new Error(`${new URL(url).hostname} answered ${r.status}.`);
    }
    const { text, cut } = await readCapped(r, max);
    return { text, type: r.headers.get('content-type') ?? '', url: r.url || url, cut };
  }

  d.handle('reading:add-link', async (raw: unknown, title: unknown) => {
    const url = feedLink(String(raw ?? ''), '');
    if (!url) throw new Error('That isn’t a web address. Paste the whole address, starting https://.');
    const s = await load();
    const id = readingId(url);
    gone.delete(id);
    const was = s.items.find((i) => i.id === id);
    if (was) {
      setRead(was, false, Date.now());
      await save();
      return was;
    }
    const item: ReadingItem = { id, url, title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 300) : url, site: new URL(url).hostname.replace(/^www\./, ''), summary: '', author: '', published: 0, added: Date.now(), from: 'link', read: false };
    s.items.push(item);
    trimReading(s);
    await save();
    // Its real title, a moment later (never holding the list up).
    void fetchText(url, 512 * 1024, 'text/html')
      .then(async (p) => {
        const a = extractArticle(p.text, p.url);
        if (a.title) item.title = a.title.slice(0, 300);
        if (a.site) item.site = a.site.slice(0, 200);
        if (a.description) item.summary = a.description.slice(0, 400);
        if (a.author) item.author = a.author.slice(0, 120);
        // Half a page read in has half its words: no length rather than a wrong one.
        if (!p.cut) item.words = wordsIn(a.markdown) || undefined;
        await save();
      })
      .catch(() => undefined);
    return item;
  });

  async function readFeed(url: string): Promise<{ feedUrl: string; parsed: ReturnType<typeof parseFeed> }> {
    const first = await fetchText(url, FEED_MAX, 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.5');
    if (looksLikeFeed(first.text)) return { feedUrl: first.url, parsed: parseFeed(first.text, first.url) };
    const found = findFeedLinks(first.text, first.url);
    if (!found.length) throw new Error('No feed was found at that address. Paste the feed’s own address if the site has one.');
    const second = await fetchText(found[0], FEED_MAX, 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9');
    return { feedUrl: found[0], parsed: parseFeed(second.text, found[0]) };
  }

  d.handle('reading:follow', async (raw: unknown) => {
    const url = feedLink(String(raw ?? ''), '');
    if (!url) throw new Error('That isn’t a web address. Paste the whole address, starting https://.');
    const s = await load();
    if (s.feeds.length >= 100) throw new Error('You follow 100 feeds already. Stop following one first.');
    const { feedUrl, parsed } = await readFeed(url);
    if (s.feeds.some((f) => f.url === feedUrl)) throw new Error(`You already follow ${parsed.title}.`);
    const now = Date.now();
    s.feeds.push({ url: feedUrl, title: parsed.title, site: parsed.site, added: now, checked: now, problem: '' });
    const added = addFeedItems(s, { url: feedUrl, title: parsed.title }, parsed.items, now, gone);
    await save();
    return { title: parsed.title, added };
  });

  d.handle('reading:unfollow', async (raw: unknown) => {
    const s = await load();
    s.feeds = s.feeds.filter((f) => f.url !== raw);
    // Its unread, unkept posts go with it.
    s.items = s.items.filter((i) => i.feed !== raw || i.saved || i.starred);
    await save();
    return true;
  });

  let refreshing: Promise<number> | null = null;
  async function refreshFeeds(): Promise<number> {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      if (!d.root()) return 0;
      const s = await load();
      let added = 0;
      for (const f of [...s.feeds]) {
        try {
          const first = await fetchText(f.url, FEED_MAX, 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9');
          const parsed = parseFeed(first.text, f.url);
          added += addFeedItems(s, { url: f.url, title: f.title || parsed.title }, parsed.items, Date.now(), gone);
          f.problem = '';
        } catch (err) {
          f.problem = err instanceof Error ? err.message.slice(0, 200) : 'It couldn’t be read.';
        }
        f.checked = Date.now();
      }
      await save();
      return added;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  d.handle('reading:refresh', () => refreshFeeds());

  d.handle('reading:mark', async (id: unknown, patch: unknown) => {
    const it = await get(id);
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>;
    if (typeof p.far === 'number' && Number.isFinite(p.far)) reach(it, p.far, Date.now());
    if (typeof p.read === 'boolean') setRead(it, p.read, Date.now());
    if (typeof p.starred === 'boolean') it.starred = p.starred || undefined;
    await save();
    return it;
  });

  /** Cleared, not read: none of them gets a day. Answers with the ones that changed, for `mark-unread` to undo. */
  d.handle('reading:mark-all-read', async (feed: unknown) => {
    const s = await load();
    const these = s.items.filter((i) => !i.read && (!feed || i.feed === feed));
    for (const i of these) i.read = true;
    await save();
    return these.map((i) => i.id);
  });

  d.handle('reading:mark-unread', async (ids: unknown) => {
    const s = await load();
    const these = new Set(Array.isArray(ids) ? ids : []);
    for (const i of s.items) if (these.has(i.id)) setRead(i, false, Date.now());
    await save();
    return true;
  });

  d.handle('reading:remove', async (id: unknown) => {
    const s = await load();
    const it = s.items.find((i) => i.id === id);
    if (it) takenOff.set(it.id, it);
    s.items = s.items.filter((i) => i.id !== id);
    if (typeof id === 'string') gone.add(id);
    await save();
    return true;
  });

  /** One just taken off the list, back on it as it was. */
  d.handle('reading:put-back', async (id: unknown) => {
    const s = await load();
    const it = takenOff.get(String(id));
    if (!it) return false;
    takenOff.delete(it.id);
    gone.delete(it.id);
    if (!s.items.some((i) => i.id === it.id)) s.items.push(it);
    await save();
    return true;
  });

  async function article(id: unknown): Promise<ReadingArticle> {
    const it = await get(id);
    // A kept page reads from its note (no network), as it is now: before any page read earlier (3.1 review: an edit to
    // the note showed only after a restart).
    if (it.saved && d.index.content(it.saved) !== undefined) {
      const body = (d.index.content(it.saved) ?? '').replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
      return { id: it.id, url: it.url, title: it.title, site: it.site, author: it.author, published: '', markdown: body, saved: it.saved };
    }
    const cached = articles.get(it.id);
    if (cached) return cached;
    const page = await fetchText(it.url, PAGE_MAX, 'text/html,application/xhtml+xml;q=0.9,text/plain;q=0.5');
    const a = /text\/plain/i.test(page.type) ? { title: it.title, site: it.site, author: '', published: '', markdown: page.text.trim().slice(0, 200_000) } : extractArticle(page.text, page.url);
    const out: ReadingArticle = { id: it.id, url: page.url, title: a.title || it.title, site: a.site || it.site, author: a.author || it.author, published: a.published, markdown: a.markdown || it.summary || 'This page had no words Ironleaf could read. Open it in the browser instead.' };
    if (articles.size > 30) articles.delete(articles.keys().next().value as string);
    articles.set(it.id, out);
    const words = page.cut || !a.markdown ? 0 : wordsIn(a.markdown);
    if (words && words !== it.words) {
      it.words = words;
      await save();
    }
    return out;
  }

  d.handle('reading:article', (id: unknown) => article(id));

  /** Keeps a page as a note in Reading/Saved (read later, for good): its words, where it came from, and when. */
  async function keep(id: unknown): Promise<string> {
    const it = await get(id);
    if (it.saved && d.index.get(it.saved)) return it.saved;
    await d.requireCreate();
    const a = await article(id);
    const title = (a.title || it.title || 'Saved page').replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Saved page';
    const rel = await d.freeName(SAVED_FOLDER, title, 'md');
    const front = clipFrontMatter({ source: a.url, site: a.site, author: a.author, published: a.published, clipped: clipStamp(new Date()), tags: ['reading'] });
    const text = `${front}\n\n${a.markdown.trim()}\n\nSaved from [${a.site || new URL(a.url).hostname}](${a.url}) on ${d.today()}.\n`;
    await d.writeNote(rel, text);
    it.saved = rel;
    await save();
    return rel;
  }

  d.handle('reading:keep', (id: unknown) => keep(id));

  /** A passage marked while reading: the page is kept first if it wasn't, then the words are marked ==like this== in
   *  its note (where they sit on one line), or listed under "## Highlights" at the end. Either way it is in the
   *  Highlights library at once. */
  d.handle('reading:highlight', async (id: unknown, raw: unknown) => {
    const words = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 1200) : '';
    if (words.length < 3) throw new Error('Mark a few words first.');
    const rel = await keep(id);
    const text = d.index.content(rel) ?? (await fsp.readFile(path.join(rootNow(), rel), 'utf8'));
    const lines = text.split('\n');
    let done = false;
    // Past the note's properties: a passage is never marked inside them (3.1 review).
    let first = 0;
    if (lines[0]?.trim() === '---') {
      const close = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
      if (close > 0) first = close + 1;
    }
    for (let i = first; i < lines.length && !done; i++) {
      const at = lines[i].indexOf(words);
      if (at < 0 || lines[i].slice(Math.max(0, at - 2), at) === '==') continue;
      lines[i] = `${lines[i].slice(0, at)}==${words}==${lines[i].slice(at + words.length)}`;
      done = true;
    }
    let next = lines.join('\n');
    if (!done) {
      const item = `- ==${words}==`;
      next = /\n## Highlights\n/.test(next) ? next.replace(/(\n## Highlights\n(?:\n?- .*\n)*)/, (m) => `${m.replace(/\n*$/, '\n')}${item}\n`) : `${next.replace(/\n*$/, '\n')}\n## Highlights\n\n${item}\n`;
    }
    await d.writeNote(rel, next);
    articles.delete(String(id));
    return { path: rel, inLine: done };
  });

  return { refreshFeeds };
}

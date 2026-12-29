// How you write: what it is learnt from, the lines it comes to, and a draft said again that way. The pages go to the AI
// that was chosen, once, when somebody presses for it; what is kept is the few lines, in Ironleaf's own folder on this PC.

import path from 'node:path';
import { readPage } from '../../shared/before/read';
import { splitAddresses } from '../../shared/email-file';
import { isEmailProps, mailOf } from '../../shared/email-note';
import { isoOf } from '../../shared/hub';
import { isPrivatePath } from '../../shared/private';
import { knownPeople } from '../../shared/tasks';
import { saysAgain } from '../../shared/readers/own';
import type { NoteMeta } from '../../shared/types';
import type { Voiced } from '../../shared/again';
import { FEWEST, learnAsk, learnSystem, MOST_PAGES, putAsk, putSystem, readPut, readWay, type Way } from '../../shared/voice/way';
import { recordDay } from './carry';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

/** The longest page put your way at once, in characters. */
const LONGEST = 24_000;
/** The pages remembered as put your way, the latest of them. */
const MOST_PUT = 500;

export interface WayShown extends Way {
  /** The pages it would learn from now, with their names; one that is closed to the AI is named as that. */
  now: { path: string; title: string; closed?: true }[];
}

export const wayFile = (host: Pick<PartHost, 'dataDir' | 'libraryKey'>): KeptFile<Way> =>
  new KeptFile<Way>(() => path.join(host.dataDir, 'voice', `${host.libraryKey()}.json`), (v) => {
    const o = (v && typeof v === 'object' ? v : {}) as Partial<Way>;
    return { from: o.from === 'pages' ? 'pages' : 'letters', pages: Array.isArray(o.pages) ? o.pages.filter((p) => typeof p === 'string').slice(0, MOST_PAGES) : [], words: typeof o.words === 'string' ? o.words.slice(0, 6000) : '', at: typeof o.at === 'number' ? o.at : null, ...(Array.isArray(o.put) && { put: o.put.filter((p) => typeof p === 'string').slice(-MOST_PUT) }) };
  });

export function registerVoice(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const kept = wayFile(host);
  const readable = (m: NoteMeta | undefined): m is NoteMeta => !!m && /\.md$/i.test(m.path) && !isPrivatePath(m.path) && !index.isExcluded(m.path) && !host.isTemplate(m.path);
  const nameOf = (m: NoteMeta): string => m.label || m.title;

  // A page you chose, or one put your way, is still that page under another name.
  const before = host.recovery.onRenamed;
  host.recovery.onRenamed = (from, to) => {
    before?.(from, to);
    void (async () => {
      const w = await kept.read();
      if (w.pages.includes(from) || w.put?.includes(from)) await kept.change((x) => ({ ...x, pages: x.pages.map((p) => (p === from ? to : p)), ...(x.put && { put: x.put.map((p) => (p === from ? to : p)) }) }));
    })().catch(() => host.log('A page it learns how you write from lost its place when it was renamed.'));
  };

  /** What you wrote to people, the latest first: mail you sent, and pages that open as a letter does. */
  function letters(put: ReadonlySet<string>, but = ''): NoteMeta[] {
    const mine = host.me()?.toLowerCase() ?? '';
    return index.allMeta().filter((m) => {
      if (!readable(m) || m.path === but || put.has(m.path)) return false;
      const text = index.content(m.path) ?? '';
      // Begun by Ironleaf, so not the way you put it.
      if (saysAgain(m.props) || m.props.message_to) return false;
      const from = isEmailProps(m.props) || typeof m.props.from === 'string' ? splitAddresses(mailOf(m.props).from).map((a) => a.name.toLowerCase()).join(' ') : null;
      if (from !== null) return !!mine && from.includes(mine);
      const page = readPage(text);
      // One that greets you was written to you.
      return !!page.greets && !(mine && mine.split(/\s+/)[0] === page.greets.toLowerCase().split(/\s+/)[0]) && page.words >= 30 && page.words <= 1500;
    }).toSorted((a, b) => (recordDay(b) ?? isoOf(b.mtime)).localeCompare(recordDay(a) ?? isoOf(a.mtime)) || (a.path < b.path ? -1 : 1));
  }
  /** `but`: the page about to be put your way, which is what isn't yet. */
  const pagesOf = (w: Way, but?: string): NoteMeta[] => (w.from === 'letters' ? letters(new Set(w.put), but) : w.pages.map((p) => index.get(p)).filter(readable)).slice(0, MOST_PAGES);
  const shown = async (but?: string): Promise<WayShown> => {
    const w = await kept.read();
    const pages = pagesOf(w, but);
    const may = new Set(host.aiMayRead(pages.map((m) => m.path)));
    return { ...w, now: pages.map((m) => ({ path: m.path, title: nameOf(m), ...(!may.has(m.path) && { closed: true as const }) })) };
  };
  const names = (): string[] => knownPeople(index.allMeta(), (p) => index.content(p)).flatMap((n) => [n, n.split(' ')[0]]);

  const rel = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
  handle('voice:get', (but) => shown(rel(but)));
  handle('voice:set', async (raw, but) => {
    const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Way>;
    await kept.change((w) => ({
      ...w,
      from: o.from === 'pages' || o.from === 'letters' ? o.from : w.from,
      pages: Array.isArray(o.pages) ? [...new Set(o.pages.filter((p) => typeof p === 'string' && readable(index.get(p))))].slice(0, MOST_PAGES) : w.pages,
      words: typeof o.words === 'string' ? o.words.slice(0, 6000) : w.words,
      at: typeof o.words === 'string' ? (typeof o.at === 'number' ? o.at : null) : w.at,
    }));
    return shown(rel(but));
  });

  let asking: AbortController | null = null;
  const start = (): AbortSignal => (asking?.abort(), (asking = new AbortController()).signal);
  /** Reads the pages, once, and keeps the few lines it comes to. */
  handle('voice:learn', async (but) => {
    const pages = pagesOf(await kept.read(), rel(but));
    const may = new Set(host.aiMayRead(pages.map((m) => m.path)));
    const read = pages.filter((m) => may.has(m.path)).map((m) => ({ path: m.path, text: readPage(index.content(m.path) ?? '').text.replace(/^---\r?\n[\s\S]*?\n---\r?\n/, '') }));
    const words = read.reduce((n, p) => n + (p.text.match(/\p{L}+/gu)?.length ?? 0), 0);
    if (words < FEWEST) throw new Error(pages.length ? 'There is too little in those pages to hear how you write. Choose longer ones.' : 'There are no letters of yours in your notes yet. Choose a few pages you wrote.');
    const signal = start();
    for (let tries = 0; tries < 2; tries++) {
      const got = readWay(await host.askAi({ system: learnSystem, words: learnAsk(read.map((p) => p.text)), signal, maxTokens: 700, of: read.map((p) => p.path) }), names());
      if (!got) continue;
      await kept.change((w) => ({ ...w, words: got, at: Date.now() }));
      return shown(rel(but));
    }
    throw new Error('The AI didn’t say how you write. Try again, or write the lines yourself.');
  });
  /** A draft said again your way. Nothing is written here: the words come in and go back. */
  handle('voice:put', async (raw, of): Promise<Voiced> => {
    const text = typeof raw === 'string' ? raw : '';
    if (text.length > LONGEST) throw new Error('This page is too long to put your way in one go.');
    const at = rel(of);
    if (at && (isPrivatePath(at) || !host.aiMayRead([at]).length)) throw new Error('This note is kept from the AI you chose, so it can’t read it.');
    const { words } = await kept.read();
    if (!words.trim()) throw new Error('It hasn’t learnt how you write yet. That is in Settings, Writing.');
    const ask = putAsk(text, words);
    if (!ask) return { text, put: 0, kept: 0 };
    const known = names();
    const signal = start();
    const done = async (v: Voiced): Promise<Voiced> => {
      if (at && v.put) await kept.change((w) => ({ ...w, put: [...(w.put ?? []).filter((p) => p !== at), at].slice(-MOST_PUT) }));
      return v;
    };
    let best: Voiced | null = null;
    for (let tries = 0; tries < 2 && !best?.put; tries++) {
      const got = readPut(await host.askAi({ system: putSystem, words: ask, signal, maxTokens: Math.min(6000, 400 + Math.round(text.length / 2)), ...(at && { of: [at] }) }), text, known);
      if (got && !got.kept) return done(got);
      best = got ?? best;
    }
    if (best?.put) return done(best);
    throw new Error('The AI changed more than the way it is put, so your words were left as they are.');
  });
  handle('voice:stop', () => asking?.abort());
}

// One page made for one reader, as a note beside it, and what that note is told when the page changes. Which line of theirs
// came from which is kept in Ironleaf's own folder on this PC. A private page, and the back of any page, never comes here.

import path from 'node:path';
import { whatIs } from '../../shared/before/people';
import { isoOf } from '../../shared/hub';
import { frontOf } from '../../shared/page-back';
import { isPrivatePath } from '../../shared/private';
import { asNow, changesOf, linesAsWas, markOf, settled, type PageChange, type Sister } from '../../shared/readers/changed';
import { isOurs, itemsOf, makeFor, readChosen, unread, wordAsk, wordSystem, type Chosen, type Item } from '../../shared/readers/one-for';
import { isPersonNote, knownPeople } from '../../shared/tasks';
import { keptLikes } from '../../shared/theirs/likes';
import type { NoteMeta } from '../../shared/types';
import type { PageMoved, ReaderKnown, ReaderMade } from '../../shared/readers/types';

import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

/** Pages remembered for one library, and the longest page an AI is given at once. */
const KEPT = 300;
const MOST = 60_000;
/** Times it is asked to go on, at most. */
const ROUNDS = 4;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const isSister = (v: unknown): v is Sister => obj(v) && typeof v.path === 'string' && typeof v.from === 'string' && Array.isArray(v.page) && Array.isArray(v.left) && Array.isArray(v.lines) && v.lines.every((l) => obj(l) && typeof l.of === 'string' && typeof l.mine === 'string');

export function registerReaders(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const kept = new KeptFile<Sister[]>(() => path.join(host.dataDir, 'readers', `${host.libraryKey()}.json`), (v) => (Array.isArray(v) ? v.filter(isSister) : []));
  const today = (): string => isoOf(Date.now());
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const nameOf = (m: NoteMeta): string => m.label || m.title;
  const open = (raw: unknown): { m: NoteMeta; text: string } => {
    const m = typeof raw === 'string' && !isPrivatePath(raw) ? index.get(raw) : undefined;
    const text = m && index.content(m.path);
    if (!m || text === undefined) throw new Error('That note isn’t there any more.');
    return { m, text };
  };
  const people = (): NoteMeta[] => index.allMeta().filter((m) => isPersonNote(m.path, m.props) && !isPrivatePath(m.path) && !index.isExcluded(m.path) && !host.isTemplate(m.path));
  const sister = async (p: string): Promise<Sister | undefined> => (await kept.read()).find((s) => same(s.path, p));

  // Both ends of it can be renamed or moved.
  const before = host.recovery.onRenamed;
  host.recovery.onRenamed = (from, to) => {
    before?.(from, to);
    void (async () => {
      if ((await kept.read()).some((s) => same(s.path, from) || same(s.from, from))) await kept.change((all) => all.map((s) => ({ ...s, path: same(s.path, from) ? to : s.path, from: same(s.from, from) ? to : s.from })));
    })().catch(() => host.log('A page made for a reader lost its place when a note was renamed.'));
  };

  /** Whom it could be made for: people named on it first, then the rest, and those it was made for already. */
  handle('readers:who', async (raw): Promise<ReaderKnown[]> => {
    const { m, text } = open(raw);
    const front = frontOf(text);
    const made = (await kept.read()).filter((s) => same(s.from, m.path) && index.get(s.path));
    const forOf = (p: string): string => String(index.get(p)?.props.for ?? '').replace(/^\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]$/, '$1').trim();
    const me = host.me()?.toLowerCase();
    const known = people().filter((p) => nameOf(p).toLowerCase() !== me)
      .map((p) => ({ name: nameOf(p), is: whatIs(p.props), here: front.includes(nameOf(p)) ? 0 : front.includes(nameOf(p).split(' ')[0]) ? 1 : 2, at: p.mtime }))
      .toSorted((a, b) => a.here - b.here || b.at - a.at || (a.name < b.name ? -1 : 1));
    const out = new Map<string, ReaderKnown>();
    for (const s of made) { const name = forOf(s.path); if (name) out.set(name.toLowerCase(), { name, made: s.path }); }
    for (const { name, is } of known) out.set(name.toLowerCase(), { ...(out.get(name.toLowerCase()) ?? { name }), ...(is && { is }) });
    return [...out.values()].slice(0, 400);
  });

  let asking: AbortController | null = null;
  handle('readers:stop', () => asking?.abort());
  /** `ai`: whether one chooses and words the lines. Without, every line goes over as it stands. */
  handle('readers:make', async (raw, rawWho, ai): Promise<ReaderMade> => {
    const { m, text } = open(raw);
    const who = (typeof rawWho === 'string' ? rawWho : '').replace(/[\r\n[\]]+/g, ' ').trim().slice(0, 80);
    if (!who) throw new Error('Say who it is for.');
    await host.mayWrite();
    const items = itemsOf(text, today());
    const says = items.filter((i) => i.is !== 'heading');
    const ours = says.filter((i) => isOurs(i.words)).length;
    if (says.length === ours) throw new Error('There is nothing on this page to put in one for them yet.');
    let chosen: Chosen[] | null = null;
    let missed = 0;
    if (ai === true) {
      if (!host.aiMayRead([m.path]).length) throw new Error('This note is kept from the AI you chose, so it wasn’t read.');
      const them = people().find((p) => same(nameOf(p), who));
      const mayRead = them && host.aiMayRead([them.path]).length > 0;
      const asked = (of: readonly Item[]): string => wordAsk(of, { name: who, is: them && mayRead ? whatIs(them.props) : undefined, likes: them && mayRead ? keptLikes(frontOf(index.content(them.path) ?? '')).map((l) => l.words) : [] }, nameOf(m));
      const words = asked(items);
      if (words.length > MOST) throw new Error('This page is too long to make one of in one go. Choose a shorter one, or make it in two.');
      asking?.abort();
      const own = (asking = new AbortController());
      const known = knownPeople(index.allMeta(), (p) => index.content(p));
      // A long page is answered a stretch at a time: what the AI stopped short of is asked again.
      let said = '';
      let rest: Item[] = items;
      for (let i = 0; i < ROUNDS && rest.some((x) => x.is !== 'heading'); i++) {
        const ask = i ? asked(rest) : words;
        said += `\n${await host.askAi({ system: wordSystem, words: ask, signal: own.signal, maxTokens: Math.min(6000, 700 + Math.round(ask.length / 2)), of: [m.path, ...(them && mayRead ? [them.path] : [])] })}`;
        rest = unread(said, items);
      }
      missed = rest.length;
      chosen = readChosen(said, items, who, known);
      if (!chosen) throw new Error(`The AI found nothing on this page that ${who} needs, so nothing was made.`);
    }
    // Changed while the AI was reading: what is made is of the page as it is.
    if (index.content(m.path) !== text) throw new Error('The page changed while it was being read. Try it again.');
    const link = `[[${m.path.replace(/\.md$/i, '')}|${nameOf(m).replace(/[[\]|]/g, ' ')}]]`;
    const use = chosen ?? items.filter((i) => !isOurs(i.words)).map((i) => ({ n: i.n }));
    const made = makeFor(text, nameOf(m), link, who, use, today());
    const to = await host.freePath(m.path.includes('/') ? m.path.slice(0, m.path.lastIndexOf('/')) : '', made.name);
    await host.write(to, made.text, chosen ? 'assistant' : undefined);
    const of = made.lines.map((l) => ({ of: markOf(l.of), mine: l.mine }));
    await kept.change((all) => [...all.filter((s) => !same(s.path, to)), { path: to, from: m.path, page: linesAsWas(text, today()), lines: of, left: [] }].slice(-KEPT));
    const put = use.filter((c) => items.find((i) => i.n === c.n)?.is !== 'heading').length;
    return { path: to, text: made.text, put, left: says.length - put, ours, ...(missed && { missed }), ...(!chosen && { whole: true as const }) };
  });

  /** What has changed on the page this came from, since; null when it came from none, or nothing has. */
  handle('readers:moved', async (raw, words): Promise<PageMoved | null> => {
    if (typeof raw !== 'string' || typeof words !== 'string' || isPrivatePath(raw)) return null;
    const s = await sister(raw);
    const page = s && !isPrivatePath(s.from) && !index.isExcluded(s.from) ? index.content(s.from) : undefined;
    if (!s || page === undefined) return null;
    const changes = changesOf(s, page, words, today());
    const m = index.get(s.from)!;
    return changes.length ? { path: s.from, title: nameOf(m), changes } : null;
  });
  /** One of them taken or left. Gives back what was kept before, for Undo. */
  handle('readers:settle', async (raw, change, did, words): Promise<Sister | null> => {
    const c = change as PageChange;
    if (typeof raw !== 'string' || !obj(change) || typeof c.was !== 'string' || typeof c.now !== 'string' || (did !== 'taken' && did !== 'left') || typeof words !== 'string') return null;
    let was: Sister | null = null;
    await kept.change((all) => all.map((s) => {
      if (!same(s.path, raw)) return s;
      was = s;
      // What you reworded by hand since is kept as it reads, before this one goes in.
      return settled({ ...s, lines: asNow(s, words, today()) }, c, did);
    }));
    return was;
  });
  handle('readers:put-back', async (raw) => {
    if (isSister(raw)) await kept.change((all) => all.map((s) => (same(s.path, raw.path) ? raw : s)));
  });
}

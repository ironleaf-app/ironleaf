// What the notes already say that somebody would want told: a promise not kept yet, a fact with two answers, a thing settled
// before. Each note is read once and again only when it changes. Nothing is written into a note from here, and no AI is asked.

import path from 'node:path';
import { dayInTitle } from '../../shared/again/runs';
import { isEmailProps, mailOf, namesIn } from '../../shared/email-note';
import type { WeekFacts } from '../../shared/again';
import { addDays, dateOf, isIsoDay, isoOf } from '../../shared/hub';
import { firstName } from '../../shared/letters';
import { isMeetingNote, notePeople } from '../../shared/meetings';
import { isPrivatePath } from '../../shared/private';
import { isProjectProps } from '../../shared/project-file';
import { raiseIn, toRaise, type RaiseItem } from '../../shared/raise';
import { namedIn } from '../../shared/named';
import { appendUnder } from '../../shared/capture';
import { greeted, promisesIn, promisesLeft, type Promised, type PromiseNote } from '../../shared/promised';
import { isPersonNote, knownPeople, parseTaskLine } from '../../shared/tasks';
import { plainText } from '../../shared/plain-text';
import { decidedOn, decisionsIn, type Decided } from '../../shared/decided';
import { factsIn, fairly, latestFirst, saidTwoWays, type Fact, type FactNote, type Side, type TwoAnswers } from '../../shared/two-answers';
import { isFinished } from '../../shared/finished';
import { cameSince, stoppedAt, type Half, type LineSince, type Stopped } from '../../shared/half';
import { rootsOf } from '../../shared/usual';
import { thenAndNow, type MovedSince, type ThenNow } from '../../shared/then-now';
import type { NoteMeta } from '../../shared/types';
import { projectOfNote } from '../one-task';
import { planDays } from './plans';
import { LineStories } from './story-lines';
import { recordDay } from './carry';
import { DECIDES, nameOf, settledOf, writtenOn } from './settled';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

/** Any word that a promise has in it: a note with none is not read further. */
const MAY = /\b(?:I['’](?:ll|d|m going to)|I (?:will|shall|can|would|am going to)|let me)\b/i;

export function registerSaid(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const gone = new KeptFile<string[]>(() => path.join(host.dataDir, 'said', `${host.libraryKey()}.json`), (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-2000) : []));
  const settled = settledOf(host);
  const readable = (m: NoteMeta): boolean => settled.readable(m);

  /** A note of one's own words, or null: a letter one wrote, minutes, a day's page. */
  function ownNote(m: NoteMeta, text: string, me: string | null): PromiseNote | null {
    const base = { path: m.path, title: nameOf(m), text, day: writtenOn(m) };
    if (isEmailProps(m.props)) {
      const { from, to } = mailOf(m.props);
      if (!me || !from.toLowerCase().includes(me.toLowerCase())) return null;
      return { ...base, is: 'letter', people: namesIn(to) };
    }
    if (isMeetingNote(m.path, m.props)) return { ...base, is: 'meeting', people: notePeople(text, m.props) };
    if (recordDay(m)) return { ...base, is: 'day', people: [] };
    const to = greeted(text);
    if (!to.letter) return null;
    // Signed by somebody else: it came to them, it wasn't written by them.
    const signed = text.trimEnd().split(/\r?\n/).slice(-3).map((l) => l.trim()).find((l) => /^\p{Lu}[\p{L}’'-]+(?: \p{Lu}[\p{L}’'-]+)?$/u.test(l) && !/^(?:thanks|cheers|regards|best|sincerely|yours|love|kind regards|many thanks|thank you)$/i.test(l));
    if (signed && me && firstName(signed).toLowerCase() !== firstName(me).toLowerCase()) return null;
    if (to.who && me && firstName(to.who).toLowerCase() === firstName(me).toLowerCase()) return null;
    return { ...base, is: 'letter', people: [] };
  }

  // One note's own, kept until it changes.
  const read = new Map<string, { mtime: number; size: number; as: string; of: PromiseNote | null; found: Promised[] }>();

  const promises = async (): Promise<Promised[]> => {
    if (!host.root()) return [];
    const metas = index.allMeta();
    const me = host.me();
    const known = knownPeople(metas, (p) => index.content(p));
    const as = `${me}\n${known.length}`;
    const notes: PromiseNote[] = [];
    const all: Promised[] = [];
    const tasks: string[] = [];
    const here = new Set<string>();
    for (const m of metas) {
      if (!readable(m)) continue;
      const text = index.content(m.path);
      if (text === undefined) continue;
      here.add(m.path);
      for (const l of text.match(/^\s*(?:[-*+]|\d+[.)])\s+\[[^\]]\]\s+.+$/gm) ?? []) { const t = parseTaskLine(l); if (t) tasks.push(plainText(t.words)); }
      let was = read.get(m.path);
      if (!was || was.mtime !== m.mtime || was.size !== m.size || was.as !== as) {
        const of = ownNote(m, text, me);
        read.set(m.path, (was = { mtime: m.mtime, size: m.size, as, of, found: of && MAY.test(text) ? promisesIn(of, { me, known }) : [] }));
      }
      if (was.of) notes.push(was.of);
      all.push(...was.found);
    }
    for (const p of read.keys()) if (!here.has(p)) read.delete(p);
    return all.length ? promisesLeft(all, notes, { today: isoOf(Date.now()), tasks, gone: new Set(await gone.read()) }).slice(0, 60) : [];
  };
  handle('said:promises', promises);
  const plans = planDays(host);
  // A project as first agreed against the project as it is: the copy each day ended on, and what its meetings wrote down.
  handle('said:then-now', async (rel, from): Promise<ThenNow | null> => {
    const m = index.get(String(rel ?? ''));
    const text = m && index.content(m.path);
    if (!m || text === undefined || isPrivatePath(m.path)) return null;
    const copies = await plans.of(m.path);
    const rels = index.relations();
    const meets = index.allMeta().flatMap((n) => {
      if (n.path === m.path || !readable(n) || !isMeetingNote(n.path, n.props) || projectOfNote(index, n.path, rels) !== m.path) return [];
      const all = (index.content(n.path) ?? '').split(/\r?\n/);
      const head = all[0] === '---' ? all.indexOf('---', 1) + 1 : 0;
      return [{ path: n.path, title: nameOf(n), day: writtenOn(n), lines: all.flatMap((l, line) => (line < head || !l.trim() || /^#/.test(l) || l.length > 600 ? [] : [{ line, text: l }])) }];
    });
    return thenAndNow(copies, text, meets, { today: isoOf(Date.now()), name: nameOf(m), ...(typeof from === 'string' && isIsoDay(from) && { from }) });
  });
  // Days nobody was here: what other hands changed, how each plan stands against the day they left, who wrote.
  handle('said:moved-since', async (from): Promise<MovedSince> => {
    const day = String(from ?? '');
    const out: MovedSince = { projects: [], wrote: [] };
    if (!host.root() || !isIsoDay(day)) return out;
    const today = isoOf(Date.now());
    const before = addDays(day, -1);
    const me = host.me()?.toLowerCase() ?? '';
    const rels = index.relations();
    const at = new Map<string, MovedSince['projects'][number]>();
    const to = new Map<string, string>();
    const letters: MovedSince['wrote'] = [];
    for (const m of index.allMeta()) {
      if (!readable(m)) continue;
      const written = writtenOn(m);
      if (isEmailProps(m.props)) {
        const mail = mailOf(m.props);
        const [who] = namesIn(mail.from);
        const mine = me && mail.from.toLowerCase().includes(me);
        if (mine) for (const a of namesIn(mail.to)) to.set(a.toLowerCase(), [to.get(a.toLowerCase()) ?? '', written].sort().at(-1)!);
        else if (who && written >= day && written <= today) letters.push({ who, path: m.path, title: nameOf(m), day: written });
      }
      const changed = isoOf(m.mtime);
      if (changed < day || changed > today || changed === today) continue;
      const scope = projectOfNote(index, m.path, rels) ?? (isProjectProps(m.props) ? m.path : null);
      const p = scope ? index.get(scope) : undefined;
      if (!p || isFinished(p.props.status)) continue;
      const g = at.get(p.path) ?? { path: p.path, name: nameOf(p), notes: [], changes: null };
      if (m.path !== p.path) g.notes.push({ path: m.path, title: nameOf(m), at: m.mtime });
      at.set(p.path, g);
    }
    const kept = await plans.sweep();
    for (const m of index.allMeta()) {
      if (!isProjectProps(m.props) || !readable(m) || isFinished(m.props.status)) continue;
      const days = kept[m.path] ?? [];
      if (!days.some((d) => isoOf(d.at) < day)) continue;
      const got = thenAndNow(days, index.content(m.path) ?? '', [], { today, name: nameOf(m), from: before });
      if (got && got.from < day) at.set(m.path, { ...(at.get(m.path) ?? { path: m.path, name: nameOf(m), notes: [] }), changes: got });
    }
    out.projects = [...at.values()].filter((g) => g.notes.length || g.changes).map((g) => ({ ...g, notes: g.notes.sort((a, b) => b.at - a.at) })).sort((a, b) => Number(!!b.changes) - Number(!!a.changes) || b.notes.length - a.notes.length || a.name.localeCompare(b.name));
    out.wrote = letters.filter((l) => (to.get(l.who.toLowerCase()) ?? '') < l.day);
    return out;
  });
  // What was settled, and which days moved, since the last update went out.
  handle('said:week', async (since, project): Promise<Pick<WeekFacts, 'moved' | 'decided'>> => {
    const out: Pick<WeekFacts, 'moved' | 'decided'> = { moved: [], decided: [] };
    const day = String(since ?? '');
    if (!host.root() || !isIsoDay(day)) return out;
    const only = typeof project === 'string' ? project : null;
    const today = isoOf(Date.now());
    const rels = index.relations();
    const kept = await plans.sweep();
    for (const m of index.allMeta()) {
      if (!readable(m) || isEmailProps(m.props)) continue;
      const own = isProjectProps(m.props);
      const scope = own ? m.path : projectOfNote(index, m.path, rels);
      const p = scope ? index.get(scope) : undefined;
      if (!p || (only && p.path !== only)) continue;
      if (own) {
        const got = kept[m.path]?.some((d) => isoOf(d.at) <= day) ? thenAndNow(kept[m.path], index.content(m.path) ?? '', [], { today, name: nameOf(m), from: day }) : null;
        const say = (iso: string) => dateOf(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
        for (const c of got?.changes ?? []) if (c.is === 'moved' && c.day > day) out.moved.push({ words: `${c.what}: moved from ${say(String(c.was))} to ${say(String(c.now))}`, project: nameOf(p) });
      } else if (isMeetingNote(m.path, m.props)) {
        const on = writtenOn(m);
        const text = index.content(m.path) ?? '';
        if (on <= day || on > today || !DECIDES.test(text)) continue;
        for (const d of decisionsIn({ path: m.path, title: nameOf(m), text, day: on, with: [] })) out.decided.push({ words: d.words, project: nameOf(p) });
      }
    }
    return out;
  });
  // The half-finished pile: where each note was left, read again only when it changes.
  const halves = new Map<string, { mtime: number; size: number; of: Stopped | null }>();
  handle('said:half', async (): Promise<Half[]> => {
    if (!host.root()) return [];
    const today = isoOf(Date.now());
    const over = new Set((await gone.read()).filter((k) => k.startsWith('half\n')));
    const metas = index.allMeta().filter(readable);
    const found: Half[] = [];
    for (const m of metas) {
      const day = isoOf(m.mtime);
      // Still being written, or long let go; a day's page and a letter are done when they are done.
      if (day > addDays(today, -2) || day < addDays(today, -365) || recordDay(m) || isEmailProps(m.props) || isPerson(m) || isFinished(m.props.status)) continue;
      let was = halves.get(m.path);
      if (!was || was.mtime !== m.mtime || was.size !== m.size) {
        const text = index.content(m.path);
        if (text === undefined) continue;
        halves.set(m.path, (was = { mtime: m.mtime, size: m.size, of: stoppedAt({ path: m.path, title: nameOf(m), text, set: isMeetingNote(m.path, m.props) || isProjectProps(m.props) }) }));
      }
      if (!was.of) continue;
      const key = `half\n${m.path}\n${was.of.part ?? was.of.words}`;
      if (!over.has(key)) found.push({ ...was.of, key, path: m.path, title: nameOf(m), day, came: null });
    }
    for (const p of halves.keys()) if (!index.get(p)) halves.delete(p);
    // The same part empty in several is how they are laid out, not where each was left.
    const parts = new Map<string, number>();
    for (const h of found) if (h.part) parts.set(h.part.toLowerCase(), (parts.get(h.part.toLowerCase()) ?? 0) + 1);
    const pile = found.filter((h) => !h.part || parts.get(h.part.toLowerCase())! < 3).sort((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path)).slice(0, 40);
    for (const h of pile) {
      if (!h.waits) continue;
      const want = rootsOf(h.waits.job?.words ?? h.waits.words);
      if (want.length < 2) continue;
      const since: LineSince[] = [];
      for (const m of metas) {
        if (m.path === h.path || isoOf(m.mtime) < h.day) continue;
        const text = index.content(m.path);
        const low = text?.toLowerCase();
        if (!text || want.filter((w) => low!.includes(w)).length < 2) continue;
        const day = writtenOn(m);
        text.split(/\r?\n/).forEach((raw, line) => { const words = plainText(raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '')).trim(); if (words && words.length < 600 && !/^#{1,6}\s/.test(raw)) since.push({ path: m.path, title: nameOf(m), line, words, day: day < h.day ? isoOf(m.mtime) : day }); });
      }
      h.came = cameSince(h.waits, since);
    }
    return pile;
  });
  const lines = new LineStories(host.recovery);
  const facts = new Map<string, { mtime: number; size: number; of: Fact[] }>();
  handle('said:two-answers', async (): Promise<TwoAnswers[]> => {
    if (!host.root()) return [];
    const rels = index.relations();
    const notes: FactNote[] = [];
    const here = new Map<string, Fact[]>();
    for (const m of index.allMeta()) {
      // Somebody else's words (a page kept from the web, a book) answer for themselves.
      if (!readable(m) || m.props.source || m.props.url || isEmailProps(m.props)) continue;
      const scope = projectOfNote(index, m.path, rels);
      if (scope && isFinished(index.get(scope)?.props.status)) continue;
      let was = facts.get(m.path);
      const record = recordDay(m);
      const day = record ?? isoOf(m.mtime);
      if (!was || was.mtime !== m.mtime || was.size !== m.size) {
        const text = index.content(m.path);
        if (text === undefined) continue;
        facts.set(m.path, (was = { mtime: m.mtime, size: m.size, of: factsIn({ path: m.path, text, day }) }));
      }
      if (!was.of.length) continue;
      here.set(m.path, was.of);
      notes.push({ path: m.path, title: nameOf(m), text: '', day, record: !!record, scope });
    }
    for (const p of facts.keys()) if (!index.get(p)) facts.delete(p);
    const agreed = new Set((await gone.read()).flatMap((k) => (k.startsWith('two\n') ? [k.slice(4)] : [])));
    // The day a line came to say it, not the day its note was last touched.
    const said = async (s: Side): Promise<Side> => {
      const text = s.record ? undefined : index.content(s.path);
      if (text === undefined) return s;
      const told = await lines.of(s.path, text, { text, at: index.get(s.path)?.mtime ?? Date.now() }).catch(() => null);
      const it = told?.of[s.line];
      return it ? { ...s, day: isoOf(it.first === s.text ? it.since : (it.changes.at(-1)?.at ?? it.since)) } : s;
    };
    const out: TwoAnswers[] = [];
    for (const t of saidTwoWays(notes, here, agreed).slice(0, 60)) {
      const it = fairly({ ...t, a: await Promise.all(t.a.map(said)), b: await Promise.all(t.b.map(said)) });
      if (it) out.push(it);
    }
    return latestFirst(out).slice(0, 40);
  });
  // What there is to raise with somebody, gathered from every note and kept until one changes.
  const toSay = new Map<string, { mtime: number; size: number; as: string; of: RaiseItem[] }>();
  const isPerson = (m: NoteMeta): boolean => isPersonNote(m.path, m.props);
  /** Whom a note is with: its own person, who comes to a meeting that is still to be held or is today, or whoever a page
   *  written today is named after. */
  function withWhom(m: NoteMeta, known: readonly string[], me: string | null): string[] {
    const today = isoOf(Date.now());
    const mine = (n: string) => !!me && n.toLowerCase() === me.toLowerCase();
    if (isPerson(m)) return [nameOf(m)];
    if (isMeetingNote(m.path, m.props)) {
      if ((recordDay(m) ?? writtenOn(m)) < today) return [];
      return [...new Set(notePeople(index.content(m.path) ?? '', m.props).flatMap((p) => namedIn(p, known, me)))].filter((n) => !mine(n)).slice(0, 5);
    }
    if (isoOf(m.mtime) !== today || (dayInTitle(m.title, today)?.day ?? today) < today || isEmailProps(m.props) || projectOfNote(index, m.path) === m.path) return [];
    const named = namedIn(m.title, known, me);
    return named.length < 3 ? named : [];
  }
  handle('said:talk', async (path): Promise<{ who: string[]; items: RaiseItem[] } | null> => {
    const at = host.root() && typeof path === 'string' ? index.get(path) : undefined;
    if (!at || !readable(at)) return null;
    const metas = index.allMeta();
    const me = host.me();
    const known = knownPeople(metas, (p) => index.content(p));
    const who = withWhom(at, known, me);
    if (!who.length) return null;
    const as = `${me}\n${known.length}`;
    const all: RaiseItem[] = [];
    for (const m of metas) {
      if (!readable(m)) continue;
      let was = toSay.get(m.path);
      if (!was || was.mtime !== m.mtime || was.size !== m.size || was.as !== as) {
        const text = index.content(m.path);
        if (text === undefined) continue;
        toSay.set(m.path, (was = { mtime: m.mtime, size: m.size, as, of: /\[ \]|\?|^#{1,6}\s/m.test(text) ? raiseIn({ path: m.path, title: nameOf(m), text, day: recordDay(m) ?? isoOf(m.mtime), card: isPerson(m) ? nameOf(m) : null }, known, me) : [] }));
      }
      all.push(...was.of);
    }
    for (const p of toSay.keys()) if (!index.get(p)) toSay.delete(p);
    const away = new Set((await gone.read()).flatMap((k) => (k.startsWith('talked\n') ? [k.slice(7)] : [])));
    // What was promised to them is said on their own page beside this, so only in a note with them.
    const said = isPerson(at) ? [] : (await promises()).filter((p) => p.to && who.includes(p.to) && p.path !== path).map((p): RaiseItem => ({ key: p.key, kind: 'promised', who: p.to!, words: p.words, path: p.path, from: p.title, line: p.line, raw: '', day: p.day, ...(p.by && { due: p.by }) }));
    return { who, items: toRaise([...all.filter((x) => x.path !== path || isPerson(at)), ...said], who, away).slice(0, 40) };
  });
  /** One more to raise, on their card. */
  handle('said:raise', async (path, words): Promise<void> => {
    const m = typeof path === 'string' ? index.get(path) : undefined;
    const say = typeof words === 'string' ? words.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    const text = m && isPerson(m) ? index.content(m.path) : undefined;
    if (text === undefined || !say) throw new Error('Their note isn’t there any more.');
    await host.mayWrite();
    await host.write(m!.path, appendUnder(text, [`- [ ] ${say}`], 'To talk about'));
  });
  handle('said:decided', async (path, words): Promise<Decided | null> => {
    if (!host.root() || typeof path !== 'string' || typeof words !== 'string' || words.length > 6000) return null;
    const all = settled.all();
    if (!all.length) return null;
    const rels = index.relations();
    const away = new Set((await gone.read()).flatMap((k) => (k.startsWith('decided\n') ? [k.slice(8)] : [])));
    const it = decidedOn(words, all, { path, scope: (p) => projectOfNote(index, p, rels), rare: (r) => settled.rare(r), gone: away });
    if (!it) return null;
    const { roots: _r, about: _a, ...d } = it;
    // In a note that is no day's record, the day is the one the line was written on.
    const m = index.get(d.path);
    const text = m && !recordDay(m) ? index.content(d.path) : undefined;
    const told = text === undefined ? null : await lines.of(d.path, text, { text, at: m!.mtime }).catch(() => null);
    return { ...d, day: told?.of[d.line] ? isoOf(told.of[d.line]!.since) : d.day };
  });
  /** Kept, or never one: it isn't said again. `back`: after all. */
  for (const [channel, of] of [['said:gone', ''], ['said:settle', 'two\n'], ['said:not-that', 'decided\n'], ['said:talked', 'talked\n']])
    handle(channel, async (raw, back): Promise<void> => {
      if (typeof raw !== 'string' || raw.length > 3000) return;
      const key = of + raw;
      await gone.change((k) => (back === true ? k.filter((x) => x !== key) : [...k.filter((x) => x !== key), key]));
    });
}

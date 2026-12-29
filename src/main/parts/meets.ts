// Meetings, held against what the notes already settled: a line that goes against it is found while everyone is still
// there. The rules find it; where they are only half sure the AI judges, each pair once, and with no AI nothing is said.

import path from 'node:path';
import { keyOf } from '../../shared/again/runs';
import { addDays, isoOf } from '../../shared/hub';
import { isMeetingNote, notePeople } from '../../shared/meetings';
import { againstAsk, againstIn, againstSystem, readAgainst, type Against } from '../../shared/meets/against';
import type { Ran } from '../../shared/meets/agenda-clock';
import { aboutIt, forTurned, readTurned, stagesOf, turnedAsk, turnedSystem, type Stage } from '../../shared/meets/turned';
import { readFix, shortOf, staleIn, summaryFixAsk, summaryFixSystem, type Stale } from '../../shared/meets/summary';
import { linkName } from '../../shared/work-meetings';
import { decisionsIn } from '../../shared/decided';
import { notSo, saidIn, whoStood, type Heard } from '../../shared/meets/stood';
import { knownPeople } from '../../shared/tasks';
import type { NoteMeta } from '../../shared/types';
import { projectOfNote } from '../one-task';
import { recordDay } from './carry';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';
import { nameOf, settledOf, writtenOn } from './settled';

/** Pairs asked about in one go, and answers remembered. */
const PAIRS = 8;
const JUDGED = 400;
/** Meetings whose times are kept. */
const CLOCKS = 300;
/** Earlier versions of one note looked through for when its summary was written. */
const COPIES = 80;
const cleanRan = (v: unknown): Ran | null => {
  const r = v as Ran | null;
  if (!r || typeof r !== 'object' || !Number.isFinite(r.began) || !Number.isFinite(r.since) || !Array.isArray(r.done)) return null;
  const took = Object.fromEntries(Object.entries(r.took ?? {}).filter(([k, n]) => k.length < 400 && Number.isFinite(n) && n > 0).slice(0, 200));
  return { began: r.began, since: r.since, done: r.done.filter((d) => typeof d === 'string').slice(0, 200), took };
};

export function registerMeets(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const settled = settledOf(host);
  const kept = new KeptFile<string[]>(() => path.join(host.dataDir, 'meets', `${host.libraryKey()}.json`), (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-1000) : []));
  const runOf = (m: NoteMeta | undefined): string | null => {
    if (!m || !isMeetingNote(m.path, m.props)) return null;
    const series = typeof m.props.series === 'string' ? linkName(m.props.series).toLowerCase() : '';
    return series ? `series ${series}` : (keyOf({ path: m.path, title: m.title, day: writtenOn(m) })?.key ?? null);
  };

  async function look(rel: unknown, text: unknown): Promise<{ sure: Against[]; maybe: Against[] }> {
    const none = { sure: [], maybe: [] };
    const m = host.root() && typeof rel === 'string' ? index.get(rel) : undefined;
    if (!m || typeof text !== 'string' || text.length > 400_000 || !settled.readable(m) || !isMeetingNote(m.path, m.props)) return none;
    const today = isoOf(Date.now());
    const day = recordDay(m) ?? writtenOn(m);
    // Minutes tidied the next morning still count; an old meeting is what was said then.
    if (day < addDays(today, -1)) return none;
    const all = settled.all();
    if (!all.length) return none;
    const rels = index.relations();
    const project = projectOfNote(index, m.path, rels);
    const run = runOf(m);
    const near = new Map<string, boolean>();
    const ours = (p: string): boolean => {
      let is = near.get(p);
      if (is === undefined) near.set(p, (is = (project !== null && projectOfNote(index, p, rels) === project) || (run !== null && runOf(index.get(p)) === run)));
      return is;
    };
    const people = [...new Set([...knownPeople(index.allMeta(), (p) => index.content(p)), ...notePeople(index.content(m.path) ?? '', m.props)])];
    return againstIn(text, all, { path: m.path, day: day > today ? today : day, ours, rare: (r) => settled.rare(r, 0.2), gone: new Set(await kept.read()), people });
  }

  let asking: AbortController | null = null;
  const judged = new Map<string, boolean>();
  const pair = (a: Against) => `${a.decision.key}\n${a.words}`;
  handle('meets:against', async (rel, text): Promise<{ of: Against[]; ask: boolean }> => {
    const { sure, maybe } = await look(rel, text);
    return { of: [...sure, ...maybe.filter((a) => judged.get(pair(a)))].sort((a, b) => a.line - b.line), ask: maybe.some((a) => !judged.has(pair(a))) };
  });
  /** The half sure ones, judged by the AI. Says whether that found any. */
  handle('meets:against-judge', async (rel, text): Promise<boolean> => {
    const { maybe } = await look(rel, text);
    const left = maybe.filter((a) => !judged.has(pair(a)));
    const may = new Set(host.aiMayRead([...new Set([String(rel), ...left.map((a) => a.decision.path)])]));
    const of = may.has(String(rel)) ? left.filter((a) => may.has(a.decision.path)).slice(-PAIRS) : [];
    if (!of.length) return false;
    asking?.abort();
    const mine = (asking = new AbortController());
    const said = await host.askAi({ system: againstSystem, words: againstAsk(of), signal: mine.signal, maxTokens: 40 + of.length * 12, of: [...may] }).catch(() => null);
    if (said === null) return false;
    const yes = new Set(readAgainst(said, of));
    for (const a of of) judged.set(pair(a), yes.has(a));
    while (judged.size > JUDGED) judged.delete(judged.keys().next().value!);
    return yes.size > 0;
  });
  /** One subject through time. `from`: the note it was asked in, whose project it stays inside; '' for every note. */
  function toldOf(subject: unknown, from: unknown): { words: string; day: string; told: ReturnType<typeof aboutIt>; people: string[] } | null {
    if (!host.root() || typeof subject !== 'string' || !subject.trim() || subject.length > 600) return null;
    const m = typeof from === 'string' ? index.get(from) : undefined;
    const rels = index.relations();
    const project = m && settled.readable(m) ? projectOfNote(index, m.path, rels) : null;
    const notes = index.allMeta().flatMap((n) => {
      if (!settled.readable(n) || n.props.source || n.props.url || (project !== null && n.path !== m!.path && projectOfNote(index, n.path, rels) !== project)) return [];
      return [{ path: n.path, title: nameOf(n), day: writtenOn(n), text: index.content(n.path) ?? '' }];
    });
    const people = knownPeople(index.allMeta(), (p) => index.content(p));
    const day = m ? writtenOn(m) : isoOf(Date.now());
    return { words: subject, day, people, told: aboutIt(subject, day, notes, people, (r) => settled.rare(r, project === null ? 0.06 : 0.2)) };
  }
  handle('meets:turned', async (subject, from): Promise<{ stages: Stage[]; ask: boolean }> => {
    const t = toldOf(subject, from);
    if (!t) return { stages: [], ask: false };
    const stages = stagesOf(t.words, t.day, t.told, t.people);
    return { stages, ask: stages.length < 2 && t.told.length > 1 && host.aiMayRead([...new Set(t.told.map((x) => x.path))]).length > 0 };
  });
  /** The same by the AI, from the lines the rules gathered. */
  handle('meets:turned-ask', async (subject, from): Promise<Stage[]> => {
    const t = toldOf(subject, from);
    const may = new Set(host.aiMayRead([...new Set((t?.told ?? []).map((x) => x.path))]));
    const lines = forTurned((t?.told ?? []).filter((x) => may.has(x.path)));
    if (!t || lines.length < 2) return [];
    asking?.abort();
    const mine = (asking = new AbortController());
    return readTurned(await host.askAi({ system: turnedSystem, words: turnedAsk(t.words, lines), signal: mine.signal, maxTokens: 300, of: [...may] }), lines);
  });
  // The note as it was when each sentence of its summary was written, out of its earlier versions.
  const bases = new Map<string, { short: string; copies: number; of: Map<string, string> }>();
  async function basesOf(rel: string, text: string): Promise<Map<string, string>> {
    const says = new Set((shortOf(text)?.says ?? []).map((s) => s.words));
    const copies = await host.recovery.versions(rel).catch(() => []);
    const short = [...says].join('\n');
    const was = bases.get(rel);
    if (was?.short === short && was.copies === copies.length) return was.of;
    const of = new Map<string, string>();
    const left = new Set(says);
    for (const c of copies.slice(0, COPIES)) {
      const then = await host.recovery.read(rel, c.id).catch(() => null);
      if (then === null) continue;
      const had = new Set((shortOf(then)?.says ?? []).map((s) => s.words));
      for (const s of left) if (had.has(s)) of.set(s, then); else left.delete(s);
      if (!left.size) break;
    }
    if (bases.size >= 30) bases.delete(bases.keys().next().value!);
    bases.set(rel, { short, copies: copies.length, of });
    return of;
  }
  const holds = new KeptFile<string[]>(() => path.join(host.dataDir, 'meets', `${host.libraryKey()}-holds.json`), (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-1000) : []));
  /** Where the summary at a note's top no longer holds. */
  handle('meets:summary', async (rel, text): Promise<Stale[]> => {
    const m = typeof rel === 'string' ? index.get(rel) : undefined;
    if (!m || typeof text !== 'string' || text.length > 400_000 || !settled.readable(m) || !shortOf(text)) return [];
    const of = await basesOf(m.path, text);
    if (!of.size) return [];
    const gone = new Set(await holds.read());
    return staleIn(text, (s) => of.get(s) ?? null, knownPeople(index.allMeta(), (p) => index.content(p))).filter((s) => !gone.has(`${m.path}\n${s.key}`));
  });
  handle('meets:summary-holds', async (rel, key, back): Promise<void> => {
    if (typeof rel !== 'string' || typeof key !== 'string' || key.length > 3000) return;
    const as = `${rel}\n${key}`;
    await holds.change((k) => (back === true ? k.filter((x) => x !== as) : [...k.filter((x) => x !== as), as]));
  });
  /** A sentence of it said again so that it is true of the line as it is now; null when there is no AI, or it can't. */
  handle('meets:summary-fix', async (rel, stale): Promise<string | null> => {
    const s = stale as Stale;
    if (typeof rel !== 'string' || typeof s?.says?.words !== 'string' || typeof s.now?.words !== 'string' || !host.aiMayRead([rel]).length) return null;
    asking?.abort();
    const mine = (asking = new AbortController());
    return readFix(await host.askAi({ system: summaryFixSystem, words: summaryFixAsk(s), signal: mine.signal, maxTokens: 200, of: [rel] }).catch(() => ''), s);
  });
  /** How the time went on each agenda, so the next one of the run can be told. */
  const clocks = new KeptFile<Record<string, Ran>>(() => path.join(host.dataDir, 'meets', `${host.libraryKey()}-clock.json`), (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).flatMap(([rel, r]) => { const c = cleanRan(r); return c ? [[rel, c] as const] : []; }).slice(-CLOCKS)));
  handle('meets:clock', async (rel): Promise<{ ran: Ran | null; last: Record<string, number> }> => {
    const m = typeof rel === 'string' ? index.get(rel) : undefined;
    if (!m || !settled.readable(m)) return { ran: null, last: {} };
    const all = await clocks.read();
    const run = runOf(m);
    const day = writtenOn(m);
    const before = run === null ? [] : Object.keys(all).flatMap((p) => { const x = index.get(p); return x && p !== m.path && runOf(x) === run && writtenOn(x) < day ? [{ day: writtenOn(x), took: all[p].took }] : []; }).sort((a, b) => a.day.localeCompare(b.day));
    // The last time each was talked about says it best.
    const last: Record<string, number> = {};
    for (const b of before) for (const [key, ms] of Object.entries(b.took)) last[key] = Math.max(1, Math.round(ms / 60_000));
    return { ran: all[m.path] ?? null, last };
  });
  handle('meets:clock-keep', async (rel, ran): Promise<void> => {
    const c = cleanRan(ran);
    if (typeof rel === 'string' && c && index.get(rel)) await clocks.change(({ [rel]: _was, ...all }) => ({ ...all, [rel]: c }));
  });
  handle('meets:moved', async (from, to): Promise<void> => {
    if (typeof from !== 'string' || typeof to !== 'string' || !from || from === to) return;
    const at = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? `${to}${p.slice(from.length)}` : p);
    if (Object.keys(await clocks.read()).some((p) => at(p) !== p)) await clocks.change((all) => Object.fromEntries(Object.entries(all).map(([p, r]) => [at(p), r])));
  });
  /** Not the same thing: those two aren't held against each other again. */
  // By meeting: read again only when its words change.
  const heard = new Map<string, { text: string; of: Heard[] }>();
  /** Who wanted each decision of some meetings and who didn't, where the minutes or the recording say so and its line doesn't. */
  handle('meets:stood', async (paths): Promise<Heard[]> => {
    const gone = new Set(await kept.read());
    const known = knownPeople(index.allMeta(), (p) => index.content(p));
    return (Array.isArray(paths) ? paths : []).slice(0, 400).flatMap((rel): Heard[] => {
      const m = typeof rel === 'string' ? index.get(rel) : undefined;
      const text = m && settled.readable(m) ? index.content(m.path) : null;
      if (!m || !text || text.length > 600_000) return [];
      const was = heard.get(m.path);
      if (was?.text === text) return was.of.filter((h) => !gone.has(notSo(h)));
      const there = notePeople(text, m.props);
      const said = saidIn(text);
      const of = decisionsIn({ path: m.path, title: m.title, text, day: '', with: [] }).flatMap((d): Heard[] => {
        const got = d.stood ? null : whoStood(d.words, said, there, host.me(), known);
        return got ? [{ path: m.path, line: d.line, words: d.words, stood: got.stood, said: got.lines }] : [];
      });
      if (heard.size >= 600) heard.clear();
      heard.set(m.path, { text, of });
      return of.filter((h) => !gone.has(notSo(h)));
    });
  });
  handle('meets:not-same', async (key, back): Promise<void> => {
    if (typeof key !== 'string' || key.length > 3000) return;
    await kept.change((k) => (back === true ? k.filter((x) => x !== key) : [...k.filter((x) => x !== key), key]));
  });
}

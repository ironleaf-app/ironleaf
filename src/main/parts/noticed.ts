// What is noticed in the notes without being asked. Everything they know is gathered once each time they change, and each
// finder (src/shared/noticed/finders) reads from that. What somebody said no to is kept on this PC. No AI, nothing written.

import path from 'node:path';
import type { CalendarEvent } from '../../shared/calendar';
import { readDay, isoDay } from '../../shared/days';
import { dayInTitle } from '../../shared/again/runs';
import { isEmailProps, mailOf, namesIn } from '../../shared/email-note';
import { isFinished } from '../../shared/finished';
import { addDays, isIsoDay, isoOf } from '../../shared/hub';
import { isMeetingNote, notePeople } from '../../shared/meetings';
import { ASKS } from '../../shared/noticed/asks';
import { outsideAhead } from '../../shared/noticed/finders/weather';
import { followDays, type DaysKept } from '../../shared/noticed/put-off';
import { planStory, stepKey, type PlanStory } from '../../shared/noticed/plan-story';
import { meetsOf } from '../../shared/noticed/meets';
import { FINDERS, findWith, inOrder, type All, type Hours, type NoteIs, type NoticedBy, type SeenJob, type SeenNote, type SeenProject } from '../../shared/noticed';
import { isPrivatePath } from '../../shared/private';
import { isoDayOf, isProjectProps } from '../../shared/project-file';
import { planOnly } from '../../shared/then-now';
import { taskIdsOf, waitsOnIds } from '../../shared/task-deps';
import { whoAndWait } from '../../shared/task-days';
import { taskInfos } from '../../shared/task-info';
import { isPerson } from '../../shared/today';
import { gatherTasks, isPersonNote, type VaultTask } from '../../shared/tasks';
import type { PastWork } from '../../shared/pace';
import type { PersonCard } from '../../shared/people';
import type { NoteMeta } from '../../shared/types';
import { projectOfNote } from '../one-task';
import { readMeeting, type MeetingRec } from '../../shared/work-meetings';
import { recordDay } from './carry';
import { nothingOfItsOwn } from '../../shared/readers/own';
import type { PartHandle, PartHost } from './host';
import { willsOf } from './will';
import { KeptFile } from './kept-file';
import type { WeatherPart } from './weather';
import { planDays } from './plans';

interface Said {
  /** Lines put away, and finders put away whole. */
  gone: string[];
  off: string[];
}
const RESTS = /^(?:on hold|paused|parked|someday|idea|waiting)$/i;
/** What no finder should take longer than; one that does is named in the log. */
const LONG = 150;
/** How long one reads before what was pressed meanwhile gets its turn, in ms. */
const SLICE = 12;
/** How long everybody's cards serve: reading every link in the notes again at each change is more than who has gone quiet is worth. */
const CARDS = 10 * 60_000;
/** How far on, and how far back, meetings are known. */
const NEAR = 28;
const BACK = 84;
/** The calendar is asked again after this long, and never waited for longer than that. */
const EVENTS_KEEP = 5 * 60_000;
const EVENTS_WAIT = 2_000;
/** What depends on the time of day is looked at again every quarter of an hour. */
const QUARTER = 15;

/** The same reading by hand for the rest of the app: what was done the last time, for the chat. Set once the notes are open. */
export const askNotes: { now: ((what: string, about: string) => Promise<unknown>) | null; /** All of it, for a part of its own. */ all: (() => Promise<All>) | null } = { now: null, all: null };

export function registerNoticed(handle: PartHandle, host: PartHost, weather?: WeatherPart): void {
  const { index } = host;
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const said = new KeptFile<Said>(() => path.join(host.dataDir, 'noticed', `${host.libraryKey()}.json`), (v) => {
    const o = (v && typeof v === 'object' ? v : {}) as Partial<Said>;
    return { gone: strings(o.gone).slice(-2000), off: strings(o.off) };
  });
  const dayOf = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    if (isIsoDay(v.slice(0, 10))) return v.slice(0, 10);
    const day = readDay(v);
    return day && isoDay(day);
  };
  const nameOf = (m: NoteMeta): string => m.label || m.title;

  // The day each task with one has, so one that is put off again and again is seen.
  const days = new KeptFile<DaysKept>(() => path.join(host.dataDir, 'noticed', `${host.libraryKey()}-days.json`), (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as DaysKept) : {}));
  const plans = planDays(host);
  const stories = new Map<string, { at: string; story: PlanStory | null }>();
  let people: { of: string; at: number; cards: PersonCard[] } | null = null;
  const olds = new Map<string, { at: string; jobs: SeenJob[] }>();
  const clock = (): Date => host.now?.() ?? new Date();
  const minuteOf = (d: Date): number => d.getHours() * 60 + d.getMinutes();
  let hours: Hours = {};
  /** The time somebody said they have, as the window keeps it: only what has its own shape. */
  const readHours = (v: unknown): Hours => {
    const o = (v && typeof v === 'object' ? v : {}) as Hours;
    const away = (Array.isArray(o.away) ? o.away : []).filter((a) => isIsoDay(a?.from) && isIsoDay(a?.to)).slice(0, 60).map((a) => ({ from: a.from, to: a.to }));
    const works = (Array.isArray(o.works) ? o.works : []).filter((d) => Number.isInteger(d) && d >= 0 && d < 7);
    return { ...(Number.isFinite(o.day) && { day: o.day }), ...(works.length && { works }), ...(away.length && { away }) };
  };

  // What is on the calendars near today. One that is slow to answer is not waited for: it is there the next time.
  let events: { of: string; at: number; got: CalendarEvent[]; as: string } | null = null;
  let asking: Promise<void> | null = null;
  async function near(today: string): Promise<{ got: CalendarEvent[]; as: string }> {
    const of = `${host.libraryKey()} ${today}`;
    if (host.events && (events?.of !== of || Date.now() - events.at > EVENTS_KEEP)) {
      // Asked for in two, as one asking has a most it can bring: a full past never pushes out what is coming.
      const ask = host.events;
      asking ??= Promise.all([ask(addDays(today, -BACK), addDays(today, -1)), ask(today, addDays(today, NEAR))]).then(([was, is]) => [...was, ...is].filter((e, i, of) => of.findIndex((x) => x.id === e.id && x.start === e.start) === i)).then((got) => void (events = { of, at: Date.now(), got, as: JSON.stringify(got.map((e) => [e.id, e.title, e.start, e.end, e.location, e.free])) }), () => undefined).finally(() => (asking = null));
      await Promise.race([asking, new Promise((r) => setTimeout(r, EVENTS_WAIT))]);
    }
    return events?.of === of ? events : { got: [], as: '' };
  }
  const meetingAt = new Map<string, { as: string; got: MeetingRec }>();

  // What finders read out of single notes, by finder and note, until the note changes.
  const reads = new Map<string, Map<string, { at: string; got: unknown }>>();
  let reader = '';

  async function gather(): Promise<All> {
    const now = clock();
    const today = isoOf(now.getTime());
    const me = host.me();
    const mine = me?.toLowerCase() ?? '';
    const rels = index.relations();
    const notes: SeenNote[] = [];
    const at = new Map<string, string>();
    for (const m of index.allMeta()) {
      if (!/\.md$/i.test(m.path) || isPrivatePath(m.path) || index.isExcluded(m.path) || host.isTemplate(m.path)) continue;
      const text = index.content(m.path);
      if (text === undefined || nothingOfItsOwn(m.props, text)) continue;
      const letter = isEmailProps(m.props);
      const mail = letter ? mailOf(m.props) : null;
      const is: NoteIs = isProjectProps(m.props) ? 'project' : isPersonNote(m.path, m.props) ? 'person' : letter ? 'letter' : isMeetingNote(m.path, m.props) ? 'meeting' : recordDay(m) ? 'day' : 'note';
      const sent = !!mail && !!mine && mail.from.toLowerCase().includes(mine);
      const people = mail ? namesIn(sent ? mail.to : mail.from) : is === 'meeting' ? notePeople(text, m.props) : [];
      notes.push({
        path: m.path, title: nameOf(m), text, props: m.props, is, people,
        day: mail?.day ?? recordDay(m) ?? dayOf(m.props.date) ?? dayInTitle(nameOf(m), isoOf(m.mtime))?.day ?? dayOf(m.props.created) ?? isoOf(Math.min(m.mtime, m.born ?? m.mtime)),
        changed: isoOf(m.mtime),
        ...(sent && { sent: true as const }),
        project: is === 'project' ? m.path : projectOfNote(index, m.path, rels),
      });
      at.set(m.path, `${m.mtime} ${m.size}`);
    }
    const byPath = new Map(notes.map((n) => [n.path, n]));
    const view = host.tasks();
    const split = new Map<string, string[]>();
    const lineOf = (n: SeenNote, line: number): string => {
      let of = split.get(n.path);
      if (!of) split.set(n.path, (of = n.text.split(/\r?\n/)));
      return of[line] ?? '';
    };
    const jobsOf = (tasks: readonly VaultTask[]): SeenJob[] => { const infos = taskInfos(tasks, me, today, view.known); return tasks.flatMap((t, i): SeenJob[] => {
      const on = byPath.get(t.path);
      if (!on) return [];
      const info = infos[i];
      const { who, waitsFor } = whoAndWait(info.owner);
      const theirs = info.ownership === 'others' && !!who && !isPerson(who, me ?? undefined);
      return [{
        key: t.key, path: t.path, line: t.line, text: t.text, raw: lineOf(on, t.line), words: info.title, done: t.done, due: t.due, time: t.time, planned: t.scheduled ?? null, start: t.start ?? null,
        length: t.length ?? null, spent: t.spent ?? null, repeats: t.repeats || !!t.repeat, reminder: t.reminder, someday: !!t.someday,
        who: theirs ? who.replace(/^\[\[|\]\]$/g, '') : '', named: !!who, waitsFor: waitsFor.replace(/^\[\[|\]\]$/g, ''),
        ids: taskIdsOf(t.text), waits: waitsOnIds(t.text), project: t.project, mtime: t.mtime,
        ...(t.priority && { priority: t.priority }), ...(t.parentLine !== undefined && { parentLine: t.parentLine }), ...(t.parts && { parts: t.parts }),
      }];
    }); };
    const jobs = jobsOf(view.tasks);
    const projects = notes.filter((n) => n.is === 'project').map((n): SeenProject => {
      const status = String(n.props.status ?? '');
      const day = (v: unknown) => (typeof v === 'string' ? isoDayOf(v) ?? dayOf(v) : null);
      return { path: n.path, name: n.title, status, over: isFinished(status), resting: RESTS.test(status), started: day(n.props.started), due: day(n.props.due), owner: String(n.props.owner ?? '').replace(/^\[\[|\]\]$/g, ''), text: n.text, props: n.props };
    });
    const projectAt = new Map(projects.map((p) => [p.path, p]));
    const past: Partial<PastWork> = await host.finished(371).catch(() => ({}));
    const agreed = await plans.kept().catch(() => ({}) as Record<string, never>);
    const dated = jobs.flatMap((j) => (!j.done && !j.repeats && !j.reminder && (j.due ?? j.planned) ? [{ path: j.path, words: j.words, day: (j.due ?? j.planned)! }] : []));
    const { days: put, same } = followDays(await days.read(), dated, today);
    if (!same) await days.change(() => put);
    const lib = `${host.libraryKey()} ${today} ${me}`;
    if (people?.of !== lib || Date.now() - people.at > CARDS) {
      await new Promise<void>((r) => setImmediate(r));
      people = { of: lib, at: Date.now(), cards: host.people() };
    }
    // The task list leaves out what belongs to a project that is over or set aside; what those took is read from them here.
    let past_: SeenJob[] | null = null;
    const pastJobs = (): SeenJob[] => (past_ ??= notes.flatMap((n) => {
      const p = n.project ? projectAt.get(n.project) : undefined;
      if (!p || (!p.over && !p.resting) || !n.text.includes('[')) return [];
      const as = `${at.get(n.path)} ${me} ${today} ${p.path}`;
      const had = olds.get(n.path);
      if (had?.at === as) return had.jobs;
      const m = index.get(n.path)!;
      const jobs = jobsOf(gatherTasks([{ path: n.path, title: n.title, content: n.text, mtime: m.mtime, tags: m.tags, props: m.props }], { resolve: () => null, projectOf: () => p.path, projectName: () => p.name, isPerson: () => false, ref: now }));
      olds.set(n.path, { at: as, jobs });
      return jobs;
    }));
    const plan = (rel: string): PlanStory | null => {
      const p = projectAt.get(rel);
      if (!p) return null;
      const copies = agreed[rel] ?? [];
      const as = `${at.get(rel)} ${copies.length} ${copies.at(-1)?.at} ${today}`;
      const had = stories.get(rel);
      if (had?.at === as) return had.story;
      // The last copy may be some minutes old: how it stands now goes on the end.
      const story = planStory([...copies, { at: now.getTime(), text: planOnly(p.text) }]);
      stories.set(rel, { at: as, story });
      return story;
    };
    const left = new Set((await said.read()).gone);
    const meets = meetsOf({
      notes, events: (await near(today)).got, from: addDays(today, -BACK), to: addDays(today, NEAR), today,
      read: (n) => {
        const as = at.get(n.path)!;
        const was = meetingAt.get(n.path);
        if (was?.as === as) return was.got;
        const got = readMeeting({ path: n.path, title: n.title, props: n.props, content: n.text, mtime: Number(as.split(' ')[0]) });
        meetingAt.set(n.path, { as, got });
        return got;
      },
    });
    return {
      today, minute: minuteOf(now), hours, meets, me, notes, jobs, projects, known: view.known, finished: past.finished ?? [], added: past.added?.tasks ?? [], pastJobs, plan,
      putOff: (j) => {
        const seen = put[j.path]?.[stepKey(j.words)]?.off ?? [];
        const kept = plan(j.path)?.steps.get(stepKey(j.words))?.off ?? [];
        return kept.length > seen.length ? kept : seen;
      },
      cards: people.cards,
      weather: await weather?.now(),
      wills: await willsOf.get(host)?.().catch(() => []) ?? [],
      note: (p) => byPath.get(p),
      project: (p) => (p ? projectAt.get(p) : undefined),
      left: (key) => left.has(key),
      kept<T>(n: SeenNote, read: (n: SeenNote) => T, shared?: string): T {
        // A reading several share stands apart from every finder's own, whatever either is called.
        const whose = shared ? `shared ${shared}` : reader;
        const mineNow = reads.get(whose) ?? new Map<string, { at: string; got: unknown }>();
        reads.set(whose, mineNow);
        // The day too: what was read out of a note often says how long ago or how late.
        const as = `${at.get(n.path)} ${me} ${today}`;
        const was = mineNow.get(n.path);
        if (was?.at === as) return was.got as T;
        const got = read(n);
        mineNow.set(n.path, { at: as, got });
        return got;
      },
    };
  }

  const keyNow = async (): Promise<string> => { const today = isoOf(clock().getTime()); return `${host.libraryKey()} ${index.generation()} ${today} ${(await weather?.now())?.at ?? ''} ${(await near(today)).as}`; };
  // Asked by hand, often as somebody types: gathered again only once the notes have changed.
  let last: { as: string; all: Promise<All> } | null = null;
  const gathered = async (): Promise<All> => {
    const as = await keyNow();
    if (last?.as !== as) last = { as, all: gather() };
    return { ...(await last.all), minute: minuteOf(clock()), hours };
  };
  askNotes.all = gathered;
  askNotes.now = async (what, about) => {
    const ask = Object.hasOwn(ASKS, what) ? ASKS[what] : undefined;
    if (!ask || !host.root()) return null;
    const all = await gathered();
    reader = `ask ${what}`;
    return ask(all, about.slice(0, 60_000));
  };
  handle('noticed:ask', (what, about): Promise<unknown> => askNotes.now!(String(what), String(about ?? '')));

  let had: { as: string; all: NoticedBy[]; sky: boolean } | null = null;
  let running: Promise<NoticedBy[]> | null = null;
  const find = async (): Promise<NoticedBy[]> => {
    if (!host.root()) return [];
    const s = await said.read();
    const as = `${await keyNow()} ${Math.floor(minuteOf(clock()) / QUARTER)} ${JSON.stringify(hours)} ${s.gone.length} ${s.off.join()}`;
    if (had?.as === as) {
      if (had.sky) void weather?.need();
      return had.all;
    }
    const all = await gathered();
    // A forecast is asked for only when a job done outside is coming up.
    const sky = !s.off.includes('weather') && outsideAhead(all).length > 0;
    if (sky) void weather?.need();
    const gone = new Set(s.gone);
    const out: NoticedBy[] = [];
    for (const f of FINDERS) {
      if (s.off.includes(f.id)) continue;
      // One at a time with a breath between, so nothing typed or pressed meanwhile waits for them.
      await new Promise<void>((r) => setImmediate(r));
      let t = Date.now();
      reader = f.id;
      try {
        for (const _ of f.first?.(all) ?? []) {
          if (Date.now() - t < SLICE) continue;
          await new Promise<void>((r) => setImmediate(r));
          reader = f.id;
          t = Date.now();
        }
        out.push(...findWith(f, all, gone));
      } catch (e) {
        host.log(`Noticed, ${f.id}: ${String(e)}`);
      }
      if (Date.now() - t > LONG) host.log(`Noticed, ${f.id} took ${Date.now() - t} ms`);
    }
    for (const of of [...reads.values(), stories, olds, meetingAt]) for (const p of of.keys()) if (!all.note(p)) of.delete(p);
    had = { as, all: inOrder(out), sky };
    return had.all;
  };
  /** Everything there is to notice, the most worth seeing first. */
  handle('noticed:all', (said) => { if (said) hours = readHours(said); return (running ??= find().finally(() => (running = null))); });
  handle('noticed:not', async (key, back) => void ((last = null), await said.change((s) => ({ ...s, gone: back ? s.gone.filter((k) => k !== key) : [...s.gone.filter((k) => k !== key), String(key)] }))));
  handle('noticed:off', async (id, on) => void (await said.change((s) => ({ ...s, off: on ? s.off.filter((k) => k !== id) : [...new Set([...s.off, String(id)])] }))));
  handle('noticed:kinds', async (): Promise<{ id: string; name: string; on: boolean }[]> => { const { off } = await said.read(); return FINDERS.map((f) => ({ id: f.id, name: f.name, on: !off.includes(f.id) })); });
}

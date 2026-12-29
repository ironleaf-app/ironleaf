// A project handed to somebody else, as a page: where it stands, what is next and by when, who to ask for what, what was
// tried and dropped, what is decided and why, and where things are. Every line is the notes' own and says which note. What
// is touchy is never guessed at: only the person knows it, and only they write it. Pure.

import { doneWhenOf } from '../done-when';
import { isIsoDay } from '../hub';
import { bareWords } from '../plain-text';
import { isoDayOf } from '../project-file';
import { stepKey } from '../noticed/plan-story';
import { isTicked, lastChange, noteName, whenOf } from '../noticed/alike';
import { briefly, fullDay, joinNames, plural, quote, shortDay, upper } from '../noticed/say';
import type { All, SeenJob, SeenNote } from '../noticed/types';
import { decisionsOf } from './decisions';
import { dayOf, itsOf } from './its';

export interface Told {
  key: string;
  /** What it is about, said first and heavier: a day, a name. */
  lead?: string;
  words: string;
  from: { path: string; line?: number; title: string };
}
export interface HandOver {
  path: string;
  name: string;
  owner: string;
  today: string;
  /** Who it may go to: those on it already first. */
  people: string[];
  parts: { id: string; name: string; of: Told[]; more?: string }[];
}
const NEXT = 12;
const TRIED = /\b(?:tried\b(?! (?:to )?(?:call|ring|reach|phone)\w*)|didn[’']t work|did not work|doesn[’']t work|was dropped|we dropped|gave up on|decided against|fell through|turned (?:it|them|us) down|ruled out|no good for|not worth (?:it|doing)|came (?:off|apart|loose))\b/i;
const NOT_TRIED = /\?|\b(?:should be tried|to be tried|have not tried|haven[’']t tried|not been tried|tried and tested|well[- ]tried)\b/i;
const tidy = (s: string): string => bareWords(s).replace(/\s+/g, ' ').trim();
const stop = (s: string): string => (/[.!?…]”?$/.test(s) ? s : `${s}.`);

export function handOver(all: All, path: string): HandOver | null {
  const its = itsOf(all, path);
  if (!its) return null;
  const { p, file } = its;
  const { today } = all;
  const own = { path, title: p.name };
  const day = (iso: string) => shortDay(iso, today);
  const notes = all.notes.filter((n) => n.project === path && n.path !== path);
  const lines = p.text.split(/\r?\n/);
  const at = (words: string): number | undefined => { const key = words.trim().slice(0, 60); const i = key ? lines.findIndex((l) => l.includes(key)) : -1; return i < 0 ? undefined : i; };
  const mine = (words: string, line?: number) => ({ ...own, ...(line === undefined ? (at(words) === undefined ? {} : { line: at(words) }) : { line }) });
  const jobs = all.jobs.filter((j) => j.project === path && !j.reminder && j.words);
  const open = [...its.open.values()];
  const done = jobs.filter(isTicked);

  // ── Where it stands ──
  const stands: Told[] = [];
  const about = tidy(file.summary.split(/\n\s*\n/)[0] ?? '');
  if (about) stands.push({ key: 'about', words: stop(briefly(about, 320)), from: mine(file.summary.split('\n')[0]) });
  const when = doneWhenOf(p.props);
  if (when) stands.push({ key: 'when', lead: 'Done when', words: stop(when), from: { ...own } });
  if (jobs.length) {
    const late = open.filter((j) => j.due && j.due < today).length;
    stands.push({ key: 'far', words: `${done.length} of ${plural(jobs.length, 'step')} ${done.length === 1 ? 'is' : 'are'} done${late ? `, and ${late} ${late === 1 ? 'is' : 'are'} late` : ''}.${p.due ? ` It is due on ${fullDay(p.due, today)}.` : ''}`, from: { ...own } });
  }
  const last = file.updates.map((u) => ({ u, iso: isoDayOf(u.date) })).filter((x) => x.iso).sort((a, b) => b.iso!.localeCompare(a.iso!))[0];
  if (last) stands.push({ key: 'last', lead: `${day(last.iso!)}:`, words: stop(briefly(tidy(last.u.what), 260)), from: mine(last.u.what) });
  for (const r of file.risks.filter((x) => !x.closed).slice(0, 4)) stands.push({ key: `risk ${r.what}`, lead: 'At risk:', words: stop(briefly(tidy(r.what), 220)), from: mine(r.what) });

  // ── What is next ──
  const next = open.filter((j) => !j.someday).toSorted((a, b) => (dayOf(a) ?? '9').localeCompare(dayOf(b) ?? '9') || a.path.localeCompare(b.path) || a.line - b.line);
  const step = (j: SeenJob): Told => {
    const d = dayOf(j);
    const needs = (its.needs.get(j.key) ?? []).map((k) => its.open.get(k)?.words).filter((w): w is string => !!w);
    return { key: j.key, lead: d ? `${day(d)}${j.due && j.due < today ? ', late' : ''}:` : 'No day:', words: `${stop(j.words)}${j.who || j.waitsFor ? ` ${j.who || j.waitsFor} has it.` : ''}${needs.length ? ` It waits for ${joinNames(needs.map((w) => quote(w, 60)))}.` : ''}`, from: { path: j.path, line: j.line, title: noteName(all.note(j.path)?.title ?? '') } };
  };
  const dates = its.dates.filter((d) => d.day >= today).map((d) => ({ iso: d.day, told: { key: d.key, lead: `${day(d.day)}:`, words: `${stop(d.words)} A key date.`, from: mine('', d.line) } }));
  const shown = [...next.slice(0, NEXT).map((j) => ({ iso: dayOf(j) ?? '9', told: step(j) })), ...dates].sort((a, b) => a.iso.localeCompare(b.iso)).map((x) => x.told);

  // ── Who to ask for what ──
  const who = new Map<string, { name: string; role: string; has: string[]; says: string[]; from: Told['from'] }>();
  const known = new Map(all.known.map((k) => [k.toLowerCase(), k]));
  const cards = new Map(all.cards.map((c) => [c.name.toLowerCase(), c]));
  const add = (raw: string, says: string, from: Told['from'], has = '') => {
    const name = tidy(raw);
    const key = name.toLowerCase();
    if (!name || name === all.me || (!known.has(key) && !file.people.some((x) => tidy(x.name).toLowerCase() === key))) return;
    const had = who.get(key) ?? { name: known.get(key) ?? name, role: tidy(file.people.find((x) => tidy(x.name).toLowerCase() === key)?.role ?? '') || (cards.get(key)?.role ?? ''), has: [], says: [], from };
    if (has && had.has.length < 3 && !had.has.includes(has)) had.has.push(has);
    if (says && had.says.length < 2) had.says.push(says);
    who.set(key, had);
  };
  for (const x of file.people) add(x.name, '', mine(x.name));
  for (const j of next) if (j.who || j.waitsFor) add(j.who || j.waitsFor, '', { path: j.path, line: j.line, title: noteName(all.note(j.path)?.title ?? '') }, quote(j.words, 70));
  const letters = notes.filter((n) => n.is === 'letter').toSorted((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path));
  for (const n of letters) for (const name of n.people) add(name, `${n.sent ? 'was written to' : 'wrote'} on ${fullDay(n.day, today)} about ${quote(String(n.props.subject ?? '') || noteName(n.title), 60)}`, { path: n.path, title: noteName(n.title) });
  const met = notes.filter((n) => n.is === 'meeting' && n.day <= today).toSorted((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path));
  for (const n of met) for (const name of n.people) if (!who.get(name.toLowerCase())?.says.some((s) => s.startsWith('was at'))) add(name, `was at ${quote(noteName(n.title), 60)} on ${fullDay(n.day, today)}`, { path: n.path, title: noteName(n.title) });
  const asks = [...who.values()].filter((w) => w.role || w.has.length || w.says.length).map((w): Told => ({ key: `who ${w.name}`, lead: `${w.name}:`, words: [w.role, w.has.length ? `Has ${joinNames(w.has)}` : '', w.says.length ? upper(joinNames(w.says)) : ''].filter(Boolean).map(stop).join(' '), from: w.from }));

  // ── What was tried and dropped ──
  const when_ = whenOf(all);
  const tried: Told[] = jobs.filter((j) => j.done && !isTicked(j)).map((j) => ({ key: `let go ${j.key}`, lead: 'Let go:', words: stop(j.words), from: { path: j.path, line: j.line, title: noteName(all.note(j.path)?.title ?? '') } }));
  const said = new Set<string>();
  const readFor = (n: SeenNote) => {
    let code = false;
    n.text.split(/\r?\n/).forEach((l, line) => {
      if (/^\s*(?:```|~~~)/.test(l)) code = !code;
      if (code || !TRIED.test(l) || /^\s*(?:#|\||---|\w[\w-]*:\s)|^\s*[-*+]\s+\[.\]/.test(l) || l.length > 700) return;
      for (const s of tidy(l).split(/(?<=[.!?])\s+(?=\p{Lu})/u)) if (TRIED.test(s) && !NOT_TRIED.test(s) && s.length > 20 && s.length < 280 && !said.has(stepKey(s))) (said.add(stepKey(s)), tried.push({ key: `tried ${n.path} ${line} ${s.slice(0, 40)}`, words: stop(s), from: { path: n.path, line, title: noteName(n.title) } }));
    });
  };
  for (const n of notes.filter((x) => x.is !== 'letter').toSorted((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path))) readFor(n);
  readFor(all.note(path)!);

  // ── What is decided ──
  const decided = decisionsOf(all, path).map((d): Told => ({ key: `decided ${d.key}`, ...(d.day ? { lead: `${fullDay(d.day, today)}:` } : {}), words: `${stop(d.words)}${d.why ? ` Because ${stop(d.why)}` : ''}`, from: { path: d.path, ...(d.line === undefined ? {} : { line: d.line }), title: d.title } }));

  // ── Where things are ──
  const things: Told[] = [
    ...file.documents.slice(0, 8).map((d) => ({ key: `doc ${d.path}`, lead: `${tidy(d.link?.split('|')[1] ?? d.path.split('/').at(-1)!)}:`, words: d.what ? stop(tidy(d.what)) : 'In its files.', from: mine(d.path) })),
    ...notes.filter((n) => n.is === 'note').toSorted((a, b) => lastChange(b).localeCompare(lastChange(a)) || a.path.localeCompare(b.path)).slice(0, 8).map((n) => ({ key: `note ${n.path}`, lead: noteName(n.title), words: isIsoDay(lastChange(n)) ? `Last changed ${fullDay(lastChange(n), today)}.` : 'In the project.', from: { path: n.path, title: noteName(n.title) } })),
  ];

  const part = (id: string, name: string, of: Told[], more?: string) => (of.length ? [{ id, name, of, ...(more ? { more } : {}) }] : []);
  const finished = done.map((j) => when_.done(j)).filter((d): d is string => !!d).sort().at(-1);
  if (finished && stands.length) stands.push({ key: 'lately', words: `The last step was done on ${fullDay(finished, today)}.`, from: { ...own } });
  const on = [...who.values()].map((w) => w.name);
  return {
    path, name: p.name, owner: p.owner, today,
    people: [...new Set([...on, ...all.known])].filter((n) => n !== all.me).slice(0, 200),
    parts: [
      ...part('stands', 'Where it stands', stands),
      ...part('next', 'What is next', shown, next.length > NEXT ? `${plural(next.length - NEXT, 'more step')} on its page.` : undefined),
      ...part('who', 'Who to ask for what', asks),
      ...part('tried', 'What was tried and dropped', tried.slice(0, 12)),
      ...part('decided', 'What is decided', decided.slice(0, 12)),
      ...part('things', 'Where things are', things),
    ],
  };
}

/** The page itself, as the note it is kept as. Only what was left ticked, each line with the note it came from. */
export function handOverNote(h: HandOver, { to, out, touchy, day }: { to: string; out: ReadonlySet<string>; touchy: string; day: string }): { title: string; text: string } {
  const title = `Handing over ${h.name}${to ? ` to ${to}` : ''}`;
  const link = (path: string, name: string) => { const file = path.split('/').at(-1)!.replace(/\.md$/i, ''); return file === name ? `[[${file}]]` : `[[${file}|${name.replace(/[[\]|]/g, ' ').trim()}]]`; };
  const line = (t: Told) => `- ${t.lead ? `**${t.lead}** ` : ''}${t.words}${t.from.path === h.path || t.key === `note ${t.from.path}` ? '' : ` (${link(t.from.path, t.from.title)})`}`;
  const body = h.parts.flatMap((p) => {
    const of = p.of.filter((t) => !out.has(t.key));
    const name = p.name;
    const rows = of.map((t) => (t.key === `note ${t.from.path}` ? `- ${link(t.from.path, t.from.title)} ${t.words}` : line(t)));
    return of.length ? [`## ${name}`, '', ...rows, ...(p.more ? ['', p.more] : []), ''] : [];
  });
  // What only one person knows stands before what is decided, where it is read before anybody is rung.
  const own = touchy.trim() ? ['## What is touchy', '', touchy.trim(), ''] : [];
  const cut = body.indexOf('## What was tried and dropped') >= 0 ? body.indexOf('## What was tried and dropped') : body.indexOf('## What is decided') >= 0 ? body.indexOf('## What is decided') : body.length;
  const text = ['---', 'type: note', `project: "[[${h.name}]]"`, '---', '', `# ${title}`, '', `Written on ${fullDay(day, day)} from the notes of ${link(h.path, h.name)}.`, '', ...body.slice(0, cut), ...own, ...body.slice(cut)].join('\n').trimEnd() + '\n';
  return { title, text };
}

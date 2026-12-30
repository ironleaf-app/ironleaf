// What is on, in short lines: what is late, then each day with what falls on it, then who it waits on and which projects
// need a look. The lists it is made from say every task in full with its note, its project and its number, and the same
// task twice when it is on a project's page; written out like that, a few busy projects fill all the room there is
// before Friday is reached.

import { addDays } from '../../shared/finance';
import { plainText } from '../../shared/plain-text';

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === 'object') : []);
const said = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The words of a task or a risk, plain and short enough to scan; the first words are enough to find it again. */
export function brief(words: unknown, most = 120): string {
  const t = plainText(said(words)).replace(/\s+/g, ' ').trim();
  if (t.length <= most) return t;
  const cut = t.slice(0, most - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), most - 30)).replace(/[\s,;:(–—-]+$/, '')}…`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A day as the lists write it (2026-12-15, 15 Dec 2026, 15 Dec) as year-month-day; empty when it is no one day. */
function dayOf(v: unknown, year: string): string {
  const s = said(v);
  const iso = /\d{4}-\d{2}-\d{2}/.exec(s);
  if (iso) return iso[0];
  const m = /^(?:[a-z]{3,9},? )?(\d{1,2}) ([a-z]{3})[a-z]*\.?(?: (\d{4}))?$/i.exec(s);
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) + 1 : 0;
  return m && month ? `${m[3] ?? year}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
const named = (iso: string, today: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' as const } : {}) });
};

interface Line { day: string; words: string; project: string; who: string; from: string; time: string; about: '' | 'key date' | 'project due' }

/** Two tellings of one task, on the project's page and in the list of tasks. */
const same = (l: Line): string => `${l.project.toLowerCase()}|${l.words.toLowerCase().replace(/ — .*$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').slice(0, 60)}`;
const fileName = (p: string): string => (p.split('/').pop() ?? p).replace(/\.md$/i, '');

/** How much is said of each thing: how long its words, how many days ahead, how many late ones, how many in the lists
 *  after the days. */
interface Fit { words: number; ahead: number; late: number; extras: number; each: number }
/** From all of it down to the least worth having. This week's days go last: they are what is asked about. */
const FITS: readonly Fit[] = [
  { words: 120, ahead: 60, late: 40, extras: 15, each: 40 },
  { words: 80, ahead: 30, late: 30, extras: 10, each: 40 },
  { words: 70, ahead: 14, late: 20, extras: 6, each: 40 },
  { words: 60, ahead: 10, late: 14, extras: 4, each: 25 },
  { words: 50, ahead: 7, late: 10, extras: 3, each: 15 },
  { words: 45, ahead: 7, late: 6, extras: 2, each: 8 },
];

/**
 * The day (or the week) in lines. `today`: what today_get gives; `tasks`: what tasks_list gives, one or more. Null when
 * there is nothing in them that can be read as one. When there is a lot it is said shorter, and what is far off goes
 * before what is near.
 */
export function dayLines(today: string | null, tasks: readonly string[], room = 10_000): string | null {
  let out: string | null = null;
  for (const fit of FITS) {
    out = linesAt(today, tasks, fit);
    if (out === null || out.length <= room) return out;
  }
  return out;
}

function linesAt(today: string | null, tasks: readonly string[], fit: Fit): string | null {
  const read = (s: string | null): Row | null => {
    try {
      const v: unknown = s ? JSON.parse(s) : null;
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : null;
    } catch {
      return null;
    }
  };
  const t = read(today);
  const lists = tasks.map(read);
  if ((today && !t) || lists.some((x) => !x)) return null;
  const now = /\d{4}-\d{2}-\d{2}/.exec(said(t?.date) || said(lists[0]?.today))?.[0];
  if (!now) return null;
  const year = now.slice(0, 4);
  const place = (v: unknown): string => brief(v, Math.max(40, Math.round(fit.words * 0.8)));

  const all = new Map<string, Line>();
  const put = (l: Line): void => {
    const had = all.get(same(l));
    if (!had) all.set(same(l), l);
    else all.set(same(l), { ...had, day: had.day || l.day, who: had.who || l.who, time: had.time || l.time, from: had.from || l.from });
  };
  for (const list of lists)
    for (const x of rows(list!.tasks)) {
      const project = said(x.project);
      const from = fileName(said(x.note));
      // Who has it is written after a dash: kept when the words before it are cut.
      const [, what = said(x.what), who = ''] = /^(.*\S)\s+—\s+(\S[^—]{0,80})$/s.exec(said(x.what)) ?? [];
      put({ day: dayOf(x.due, year), words: brief(what, fit.words), project, who: brief(who, 60), time: said(x.time), about: '', from: from && from !== project ? from : '' });
    }
  for (const key of ['overdue', 'dueToday', 'dueSoon', 'comingUp'])
    for (const x of rows(t?.[key])) {
      const project = said(x.project);
      const about = x.kind === 'key date' || x.kind === 'project due' ? x.kind : '';
      put({ day: dayOf(x.when, year), words: about === 'project due' ? 'the whole project is due' : brief(x.what, fit.words), project, who: brief(x.who, 60), time: '', about, from: '' });
    }

  const part = (title: string, ls: Line[], most: number, withDay = false): string => {
    if (!ls.length) return '';
    const lines = ls.slice(0, most).map((l) => {
      const who = l.who && !l.words.toLowerCase().includes(l.who.toLowerCase().split(/[ ,]/)[0]) ? l.who : '';
      const aside = [l.project ? place(l.project) : '', l.from ? `in ${place(l.from)}` : '', l.about === 'key date' ? 'key date' : ''].filter(Boolean).join('; ');
      return `- ${withDay && l.day ? `${named(l.day, now)}: ` : ''}${l.time ? `${l.time} ` : ''}${l.words}${who ? ` — ${who}` : ''}${aside ? ` (${aside})` : ''}`;
    });
    return `${title} (${ls.length}):\n${lines.join('\n')}${lines.length < ls.length ? `\n- and ${ls.length - lines.length} more` : ''}`;
  };
  const lines = [...all.values()].sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || a.time.localeCompare(b.time));
  const monday = addDays(now, -((new Date(`${now}T12:00:00Z`).getUTCDay() + 6) % 7));
  const last = addDays(now, fit.ahead);
  const days = [...new Set(lines.map((l) => l.day).filter((d) => d >= now && d <= last))];
  const later = lines.filter((l) => l.day > last).length;
  const late = lines.filter((l) => l.day && l.day < monday);
  // How many are late as Today counts them: a number made from the lines below would be another one, beside it.
  const counts = lists.map((x) => x!.late).filter((x): x is Row => !!x && typeof x === 'object');
  const most = (k: string): number => Math.max(0, ...counts.map((c) => Number(c[k]) || 0));
  const whole = lines.filter((l) => l.about === 'project due' && l.day && l.day < now).length;
  const told = [
    `${most('yours')} of their own (the number Today shows; when you say how many are late, say this one)`,
    most('others') ? `${most('others')} that somebody else has` : '',
    most('old') ? `${most('old')} more than a month old` : '',
    whole ? `${whole} whole project${whole === 1 ? '' : 's'} past the day ${whole === 1 ? 'it was' : 'they were'} due` : '',
  ].filter(Boolean);
  const out = [
    counts.length ? `How many are late: ${told.join('; ')}.` : '',
    part('Late from before this week', late.slice(-fit.late), fit.late, true).replace(/\((\d+)\):/, `(${late.length}):`),
    part('Due earlier this week and now late', lines.filter((l) => l.day >= monday && l.day < now), fit.each, true),
    lines.some((l) => l.day === now) ? '' : `Today, ${named(now, now)}: nothing due.`,
    ...days.map((d) => part(d === now ? `Today, ${named(d, now)}` : named(d, now), lines.filter((l) => l.day === d), fit.each)),
    later ? `And ${later} more after ${named(last, now)}.` : '',
    part('No day set', lines.filter((l) => !l.day), fit.each),
  ];
  const list = (title: string, xs: string[], cap: number): void => void (xs.length && out.push(`${title}:\n${xs.slice(0, cap).map((x) => `- ${x}`).join('\n')}${xs.length > cap ? `\n- and ${xs.length - cap} more` : ''}`));
  const w = Math.min(90, fit.words);
  list('Meetings today', rows(t?.meetings).map((m) => [said(m.time), said(m.title), Array.isArray(m.with) ? `with ${m.with.map((x) => brief(x, 40)).slice(0, 8).join(', ')}` : ''].filter(Boolean).join(' ')), 12);
  list('Waiting on others', rows(t?.waitingOn).map((x) => `${brief(x.who, 60)}: ${brief(x.what, w)}${dayOf(x.when, year) ? `, by ${named(dayOf(x.when, year), now)}` : ''} (${place(x.project)})`), fit.extras);
  list('Projects that need a look', rows(t?.atRisk).map((x) => `${said(x.project)}: ${said(x.health) || 'no health set'}${typeof x.progress === 'number' ? `, ${x.progress}% done` : ''}${dayOf(x.due, year) ? `, due ${named(dayOf(x.due, year), now)}` : ''}${Array.isArray(x.risks) && x.risks.length ? `. Risk: ${brief(x.risks[0], w)}` : ''}`), fit.extras);
  list('Key dates gone by and not marked done (ask whether they happened)', rows(t?.datesToConfirm).map((x) => `${dayOf(x.when, year) ? `${named(dayOf(x.when, year), now)}: ` : ''}${brief(x.what, w)} (${place(x.project)})`), Math.min(8, fit.extras));
  const more = lists.reduce((n, x) => n + (typeof x!.more === 'number' ? x!.more : 0), 0);
  if (more) out.push(`${more} more are not in this list.`);
  return out.filter(Boolean).join('\n\n');
}

/** How many things to do such a list counts, those it had no room for too. */
export const dayCount = (lines: string): number => [...lines.matchAll(/^(?:Late|Due|Today|No day|[A-Z][a-z]+day \d).* \((\d+)\):$/gm)].reduce((n, m) => n + Number(m[1]), 0);

const FEW: Record<string, number> = { few: 3, couple: 2, two: 2, three: 3, four: 4, five: 5, six: 6 };
/** How many were asked for in "the next three actions"; 0 when none were. */
export function nextAsked(words: string): number {
  const m = /\bnext (?:(few|couple(?: of)?|two|three|four|five|six)|(\d{1,2}))\s+(?:[\w-]+\s+)?(?:actions?|steps?|tasks?|jobs?|things|to-?dos?)\b/i.exec(words);
  return m ? (m[2] ? Math.min(20, Number(m[2])) : FEW[m[1].toLowerCase().split(' ')[0]]) : 0;
}

/** The first things to do in a list made here, late ones first, each with its day: which come next isn't left to be worked out. */
export function nextFew(lines: string, n: number): string {
  const out: string[] = [];
  let day: string | null = null;
  for (const l of lines.split('\n')) {
    const head = /^((?:Late|Due|Today|No day|[A-Z][a-z]+day \d).*?) \(\d+\):$/.exec(l);
    if (head) day = /^(?:Late|Due)/.test(head[1]) ? '' : `${head[1]}: `;
    else if (!l.startsWith('- ')) day = null;
    else if (day !== null && out.length < n && !/^- and \d+ more$/.test(l)) out.push(`- ${day}${l.slice(2)}`);
  }
  return out.join('\n');
}

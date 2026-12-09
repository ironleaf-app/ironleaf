// Keep in touch (3.1 wave C, 9 Dec 2026; ironleaf-wave3.md #24). A person's page can say how often to be in touch
// ("keep in touch: every 6 weeks"); Today then nudges when it has been longer than that since the last contact, read
// from what the vault already knows: their meetings, their page's `last contact`, and the notes that name them. And
// birthdays and anniversaries from People pages (birthday:, born:, anniversary:) show on Today in the fortnight before.

export const CADENCE_KEYS = ['keep in touch', 'keep_in_touch', 'keep-in-touch', 'keepintouch', 'cadence', 'contact every'];

/** The choices the person page offers, in days. */
export const CADENCE_CHOICES: readonly { days: number; words: string }[] = [
  { days: 14, words: 'every 2 weeks' },
  { days: 28, words: 'every 4 weeks' },
  { days: 42, words: 'every 6 weeks' },
  { days: 61, words: 'every 2 months' },
  { days: 91, words: 'every 3 months' },
  { days: 182, words: 'every 6 months' },
  { days: 365, words: 'every year' },
];

const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, fortnight: 14, month: 30.5, year: 365 };

/** How often, in days, from what a page says ("every 6 weeks", "2 months", "monthly", "quarterly", a bare number of
 *  weeks). Null: nothing set, or not something we can read. */
export function cadenceDays(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.round(v * 7);
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (!s || /^(no|off|never|none|false)$/.test(s)) return null;
  const named: Record<string, number> = { daily: 1, weekly: 7, fortnightly: 14, monthly: 30, bimonthly: 61, quarterly: 91, 'twice a year': 182, yearly: 365, annually: 365 };
  if (named[s]) return named[s];
  const m = /^(?:every\s+)?(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|eight|ten|twelve)?\s*(day|week|fortnight|month|year)s?$/.exec(s);
  if (!m) return /^\d+$/.test(s) ? Number(s) * 7 : null;
  const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12 };
  const n = m[1] ? (words[m[1]] ?? Number(m[1])) : 1;
  const days = Math.round(n * UNIT_DAYS[m[2]]);
  return days > 0 && days <= 3650 ? days : null;
}

/** A page's cadence, from its properties. */
export function cadenceOf(props: Record<string, unknown> | undefined): number | null {
  if (!props) return null;
  for (const [k, v] of Object.entries(props)) if (CADENCE_KEYS.includes(k.trim().toLowerCase())) return cadenceDays(v);
  return null;
}

/** The words a cadence is written with ("every 6 weeks"). */
export function cadenceWords(days: number): string {
  const choice = CADENCE_CHOICES.find((c) => Math.abs(c.days - days) <= 1);
  if (choice) return choice.words;
  if (days % 7 === 0) return days === 7 ? 'every week' : `every ${days / 7} weeks`;
  if (days >= 28 && days < 365) {
    const months = Math.round(days / 30.5);
    return months === 1 ? 'every month' : `every ${months} months`;
  }
  return days === 1 ? 'every day' : `every ${days} days`;
}

/** A gap in plain words: "5 days", "7 weeks", "4 months". */
export function gapWords(days: number): string {
  if (days < 14) return days === 1 ? '1 day' : `${days} days`;
  if (days < 70) return `${Math.round(days / 7)} weeks`;
  if (days < 730) {
    const months = Math.round(days / 30.5);
    return months === 1 ? '1 month' : `${months} months`;
  }
  return `${Math.floor(days / 365)} years`;
}

const dayNo = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : null;
};

export interface TouchPerson {
  id: string;
  name: string;
  path?: string;
  props?: Record<string, unknown>;
  /** The last meeting or page-said contact (people.ts lastContactOf). */
  lastContact?: { date: string; what: string; id?: string };
  /** Notes that name them, with their days. */
  notes?: { title: string; path?: string; date?: string }[];
  nextMeeting?: { date?: string; title: string };
}

export interface TouchDue {
  id: string;
  name: string;
  path?: string;
  every: number;
  everyWords: string;
  /** Days since the last contact; null when none is known. */
  since: number | null;
  last?: { date: string; what: string; how: 'met' | 'touch' | 'named'; path?: string };
  /** One line for Today: "You haven't met Ana in 7 weeks." */
  line: string;
}

/** The people due a contact: a cadence set, no meeting with them coming up, and longer than the cadence since the
 *  last contact (or none known). Longest overdue first. */
export function dueToTouch(people: readonly TouchPerson[], today: string): TouchDue[] {
  const now = dayNo(today);
  if (now === null) return [];
  const out: (TouchDue & { over: number })[] = [];
  for (const p of people) {
    const every = cadenceOf(p.props);
    if (!every) continue;
    const next = p.nextMeeting?.date ? dayNo(p.nextMeeting.date) : null;
    if (next !== null && next >= now) continue;
    let last: TouchDue['last'];
    if (p.lastContact?.date && (dayNo(p.lastContact.date) ?? Infinity) <= now) last = { date: p.lastContact.date, what: p.lastContact.what, how: p.lastContact.what === 'In touch' ? 'touch' : 'met' };
    for (const n of p.notes ?? []) {
      const d = n.date ? dayNo(n.date) : null;
      if (d === null || d > now) continue;
      if (!last || n.date! > last.date) last = { date: n.date!, what: n.title, how: 'named', ...(n.path ? { path: n.path } : {}) };
    }
    const since = last ? now - dayNo(last.date)! : null;
    if (since !== null && since < every) continue;
    const first = p.name.trim();
    const line =
      since === null
        ? `No contact with ${first} noted yet.`
        : last!.how === 'met'
          ? `You haven’t met ${first} in ${gapWords(since)}.`
          : last!.how === 'touch'
            ? `You haven’t been in touch with ${first} in ${gapWords(since)}.`
            : `${first} last came up ${gapWords(since)} ago.`;
    out.push({ id: p.id, name: p.name, ...(p.path ? { path: p.path } : {}), every, everyWords: cadenceWords(every), since, ...(last ? { last } : {}), line, over: since === null ? every : since - every });
  }
  return out.sort((a, b) => b.over - a.over || a.name.localeCompare(b.name)).map(({ over: _o, ...rest }) => rest);
}

// ── Birthdays and anniversaries ─────────────────────────────────────────────────────────────────────────────────────

const BIRTH_KEYS = ['birthday', 'born', 'bday', 'dob', 'birth date', 'date of birth'];
const ANNIV_KEYS = ['anniversary', 'wedding anniversary'];

/** A day written on a page as YYYY-MM-DD, --MM-DD, or a date value. */
function readDay(v: unknown): { year?: number; month: number; day: number } | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return { year: v.getUTCFullYear(), month: v.getUTCMonth() + 1, day: v.getUTCDate() };
  if (typeof v !== 'string') return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
  if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  m = /^--(\d{2})-?(\d{2})$/.exec(v.trim());
  return m ? { month: Number(m[1]), day: Number(m[2]) } : null;
}

const pick = (props: Record<string, unknown>, keys: string[]): unknown => {
  for (const [k, v] of Object.entries(props)) if (keys.includes(k.trim().toLowerCase())) return v;
  return undefined;
};

export interface DayAhead {
  name: string;
  path?: string;
  kind: 'birthday' | 'anniversary';
  /** The day it falls on (YYYY-MM-DD). */
  day: string;
  /** Days from today (0 = today). */
  in: number;
  /** The age turned, or the years marked, when the year is known. */
  years?: number;
  line: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Birthdays and anniversaries in the next `within` days (today included), soonest first. 29 February falls on
 *  28 February in other years. */
export function datesAhead(people: readonly { name: string; path?: string; props?: Record<string, unknown> }[], today: string, within = 14): DayAhead[] {
  const now = dayNo(today);
  if (now === null) return [];
  const year = Number(today.slice(0, 4));
  const out: DayAhead[] = [];
  for (const p of people) {
    if (!p.props) continue;
    for (const kind of ['birthday', 'anniversary'] as const) {
      const d = readDay(pick(p.props, kind === 'birthday' ? BIRTH_KEYS : ANNIV_KEYS));
      if (!d || d.month < 1 || d.month > 12 || d.day < 1 || d.day > 31) continue;
      for (const y of [year, year + 1]) {
        const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
        const dayOf = d.month === 2 && d.day === 29 && !leap ? 28 : d.day;
        const iso = `${y}-${pad(d.month)}-${pad(dayOf)}`;
        const n = dayNo(iso)! - now;
        if (n < 0 || n > within) continue;
        const years = d.year && y > d.year ? y - d.year : undefined;
        const when = n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
        const first = p.name.trim();
        const line = kind === 'birthday' ? `${first}’s birthday ${when}${years ? ` (${years})` : ''}` : `${first}’s anniversary ${when}${years ? ` (${years} years)` : ''}`;
        out.push({ name: p.name, ...(p.path ? { path: p.path } : {}), kind, day: iso, in: n, ...(years ? { years } : {}), line });
        break;
      }
    }
  }
  return out.sort((a, b) => a.in - b.in || a.name.localeCompare(b.name));
}

/** What Today's card reads. */
export interface KeepInTouchView {
  due: TouchDue[];
  dates: DayAhead[];
  /** How many people have a cadence set. */
  watched: number;
}

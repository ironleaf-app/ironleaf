// What Today says at its top, in a sentence: what is on, what is next. How many of each stands in numbers under it.

const ONES = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** A count as it reads in a sentence: words to nine, figures after. */
export const many = (n: number, start = false): string => (n > 9 ? n.toLocaleString('en-AU') : start ? ONES[n] : ONES[n].toLowerCase());
export const some = (n: number, one: string, more = `${one}s`, start = false): string => `${many(n, start)} ${n === 1 ? one : more}`;
const join = (parts: string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

export interface DaySaid {
  now: number;
  meets: readonly { name: string; at: { from: number; to: number } | null; is: 'over' | 'now' | 'next' }[];
  /** What is for today, in words, with its time when it has one ("15:00"). */
  due: readonly { words: string; time: string | null }[];
  late: number;
  done: number;
}

/** Today. How many of each stands in numbers under it, so this says what is on, what is next, or that nothing is. */
export function daySays({ now, meets, due, late, done }: DaySaid): string {
  const minute = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const at = (min: number) => `${Math.floor(min / 60) % 12 || 12}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''} ${min < 720 ? 'am' : 'pm'}`;
  const on = meets.find((m) => m.is === 'now');
  const coming = [
    ...meets.flatMap((m) => (m.is === 'next' && m.at ? [{ what: `${m.name} is`, from: m.at.from }] : [])),
    ...due.flatMap((t) => { const [h, m] = (t.time ?? '').split(':').map(Number); return t.time && h * 60 + m > minute ? [{ what: `“${t.words}” is`, from: h * 60 + m }] : []; }),
  ].sort((a, b) => a.from - b.from);
  const next = coming[0];
  const first = on ? `${on.name} is on now.` : '';
  if (next) return [first, `${next.what} ${on ? 'after it' : 'next'}, at ${at(next.from)}${!on && next.from - minute < 60 ? `, in ${next.from - minute} ${next.from - minute === 1 ? 'minute' : 'minutes'}` : ''}.`].filter(Boolean).join(' ');
  if (first) return `${first} Nothing else has a time today.`;
  if (due.length || late) return meets.length ? 'The day’s meetings are over.' : 'No meetings today.';
  return `${done ? `${minute >= 15 * 60 ? 'That is enough for today' : 'Nothing left for today'}. ${some(done, 'task', 'tasks', true)} done.` : 'Nothing is due today'}${done ? '' : meets.length ? ', and the day’s meetings are over.' : ', and there are no meetings.'}`;
}

/** Another day: what it holds, or what it held. */
export function otherDaySays(f: { ahead: boolean; due: number; meetings: number; made: number; changed: number }): string {
  if (f.ahead) {
    const parts = [f.meetings ? some(f.meetings, 'meeting') : '', f.due ? some(f.due, 'task') : ''].filter(Boolean);
    return parts.length ? `${join(parts).replace(/^./, (c) => c.toLocaleUpperCase('en-AU'))} so far.` : 'Nothing on it yet.';
  }
  const did = [f.made ? `made ${some(f.made, 'note')}` : '', f.changed ? `changed ${some(f.changed, 'note')}` : '', f.meetings ? `had ${some(f.meetings, 'meeting')}` : ''].filter(Boolean);
  return `${did.length ? `You ${join(did)}.` : 'Nothing was written on this day.'}${f.due ? ` ${some(f.due, 'task', 'tasks', true)} from it still open.` : ''}`;
}

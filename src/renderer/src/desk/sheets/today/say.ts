// What Today says at its top: the state of the day in a sentence or two, never a row of numbers in boxes.

const ONES = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** A count as it reads in a sentence: words to nine, figures after. */
export const many = (n: number, start = false): string => (n > 9 ? n.toLocaleString('en-AU') : start ? ONES[n] : ONES[n].toLowerCase());
export const some = (n: number, one: string, more = `${one}s`, start = false): string => `${many(n, start)} ${n === 1 ? one : more}`;
const join = (parts: string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

export interface DayFigures {
  late: number;
  /** How many days late the oldest is. */
  oldest: number;
  today: number;
  meetings: number;
  done: number;
}

/** Today. `late` is said on its own, so the page can colour it. */
export function todaySays(f: DayFigures): { late: string; rest: string } {
  const late = f.late ? `${some(f.late, 'task is', 'tasks are', true)} late${f.oldest > 1 ? `, the oldest by ${f.oldest} days` : ''}.` : '';
  const meetings = f.meetings ? some(f.meetings, 'meeting') : '';
  const due = f.today ? some(f.today, 'task') : '';
  let rest: string;
  if (due && meetings) rest = `Today has ${meetings} and ${due}.`;
  else if (due) rest = `${some(f.today, 'task', 'tasks', true)} for today, and no meetings.`;
  else if (meetings) rest = `${some(f.meetings, 'meeting', 'meetings', true)} today, and nothing else due.`;
  else rest = f.late ? 'Nothing new is due today, and there are no meetings.' : f.done ? `Nothing left for today. ${some(f.done, 'task', 'tasks', true)} done.` : 'Nothing is due today, and there are no meetings.';
  return { late, rest };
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

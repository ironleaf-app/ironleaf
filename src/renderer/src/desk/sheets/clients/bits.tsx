// The facts of a client as they stand on their row, in the look beside and on their own page: the next date, their year,
// the papers that are in, their letter. Each is pressed to change it there.

import { useMemo, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { type ChaseRow, shortDay } from '../../../../../shared/client-practice';
import { type ClientDate, saidName, seldom } from '../../../../../shared/client-year';
import { daysApart } from '../../../../../shared/hub';
import { openMenu } from '../../../components/Menu';
import { Bricks, dayShort, Due, type DueDay, type Months, type Stands, State } from '../../kit/figures';
import { Tick } from '../../kit/parts';
import type { JobsApi } from '../../work/jobs';
import { dayWords, shortDay as dayOf } from '../meeting/say';
import { walk } from '../people/walk';
import { dateMenu, type Known, letterMenu, paperIn, tickDate, useTicked } from './data';

/** How far off a day is: "in 11 days", "2 days late". */
export function farWords(iso: string, today: string): string {
  const n = daysApart(today, iso);
  if (n < 0) return n === -1 ? '1 day late' : `${-n} days late`;
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
}
/** What a date is, with whose it is when the client has more than one entity. */
export const dateName = (d: ClientDate): string => (d.entity && d.entity !== d.client.name ? `${d.what}, ${d.entity}` : d.what);
/** The tax office's own day, when that is one nobody works. */
export const movedWords = (d: ClientDate, today: string): string => (d.date === d.listed ? '' : `Listed for ${shortDay(d.listed, today)}, a day off`);

/** The next date, pressed to say it is done or to put it on the list. */
export function NextDue({ next, api, under }: { next: ClientDate | null; api: JobsApi; under: ReactNode }) {
  if (!next) return <span className="cl-none">Nothing listed</span>;
  const { today } = api;
  return (
    <button type="button" className="g-press pp-dated cl-next" data-is={next.is} title={[dayWords(next.date, today), farWords(next.date, today), movedWords(next, today)].filter(Boolean).join(', ')} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, dateMenu(next, api))}>
      <b>{dayOf(next.date, today)}</b>
      <small>{under}</small>
    </button>
  );
}

export const dueDay = (d: ClientDate, today: string): DueDay => ({
  id: d.id,
  iso: d.date,
  name: dateName(d),
  seldom: seldom(d.kind),
  is: d.is === 'done' || d.is === 'late' || d.is === 'soon' ? d.is : undefined,
  say: d.done ? `Done${d.done === 'Yes' ? '' : ` ${dayShort(d.done)}`}` : [d.is === 'ahead' ? '' : farWords(d.date, today), movedWords(d, today)].filter(Boolean).join('. ').replace(/^./, (c) => c.toUpperCase()),
});
/** Some of their dates along the months. */
export function Year({ dates, over, api, name }: { dates: readonly ClientDate[]; over: Months; api: JobsApi; name: string }) {
  const { today } = api;
  const of = useMemo(() => dates.filter((d) => d.is !== 'past').map((d) => dueDay(d, today)), [dates, today]);
  return <Due of={of} over={over} today={today} name={name} onPick={(these, at) => openMenu(at, dates.filter((d) => these.some((x) => x.id === d.id)).flatMap((d) => dateMenu(d, api)))} />;
}

/** "2 of 4 in", a brick for each. */
export function PapersIn({ k, most = 8 }: { k: Known; most?: number }) {
  const { documents } = k.client;
  const done = documents.length - k.waiting.length;
  return <><Bricks done={done} open={k.waiting.length} most={most} /><span>{k.waiting.length ? `${done} of ${documents.length} in` : `All ${documents.length} in`}</span></>;
}
export const askedWords = (p: ChaseRow, today: string): string => (p.done ? (p.received === 'Yes' ? 'In' : `In ${shortDay(p.received, today)}`) : p.asked ? `Asked ${shortDay(p.asked, today)}` : 'Not asked yet');
/** Whether it is in, and its tick. */
export function usePaperTick(k: Known, paper: ChaseRow, api: JobsApi): [boolean, ReactNode] {
  const [on, set] = useTicked(k.client, paper.done, (to) => paperIn(k.client, paper, to, api.today));
  return [on, <Tick on={on} name={`${on ? 'Not in yet' : 'It came in'}: ${paper.name}, ${saidName(k.client.name)}`} disabled={!api.canEdit} onChange={set} />];
}
export function useDateTick(d: ClientDate, api: JobsApi): [boolean, ReactNode] {
  const [on, set] = useTicked(d.client, !!d.done, (to) => tickDate(d, to, api));
  return [on, <Tick on={on} name={`${on ? 'Not done' : 'Done'}: ${d.what}, ${saidName(d.client.name)}`} disabled={!api.canEdit} onChange={set} />];
}

/** The keys down a list of things to tick: ↑ and ↓, and X, after which the next one down has them. */
export function walkAndTick(e: KeyboardEvent, root: HTMLElement | null): void {
  const el = e.target as HTMLElement;
  if (walk(e, root, '[data-id]', '.d-row-main') || !root || e.key.toLowerCase() !== 'x' || e.ctrlKey || e.metaKey || e.altKey || el.closest('input')) return;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-id]')];
  const at = rows.findIndex((r) => r.contains(el));
  if (at < 0) return;
  e.preventDefault();
  rows[at].querySelector<HTMLElement>('.d-tick')?.click();
  (rows[at + 1] ?? rows[at - 1])?.querySelector<HTMLElement>('.d-row-main')?.focus();
}

const LETTER: readonly Stands[] = ['warn', 'none', 'done'];
export const SIGNED = 2;
/** Still to send, or sent and not back. */
export const letterOut = (k: Known): boolean => k.row.letter !== null && k.row.letter < SIGNED;
/** How far the engagement letter is. */
export function Letter({ k, canEdit }: { k: Known; canEdit: boolean }) {
  const { letter } = k.row;
  const menu = canEdit ? () => letterMenu(k.client, canEdit) : undefined;
  if (letter === null) return menu ? <button type="button" className="g-press cl-none" title="Say how far the engagement letter is" aria-haspopup="menu" onClick={(e: MouseEvent<HTMLElement>) => openMenu(e.currentTarget, menu())}>Not said</button> : null;
  return <State of={LETTER[letter]} menu={menu} name="The engagement letter">{['To send', 'Sent', 'Signed'][letter]}</State>;
}

const dollars = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
export const feeWords = (fee: number | null): string => (fee === null ? '' : dollars.format(fee));
/** "Company", "Quarterly BAS". */
export const kindWords = (k: Known): string[] => [k.row.entities, k.row.bas === 'None' ? '' : `${k.row.bas} BAS`];

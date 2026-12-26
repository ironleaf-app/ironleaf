// The facts of a person as they stand on their row, their card and the look beside: what is owed, how often you meet, the
// last time and the next.

import { useMemo } from 'react';
import { longWords, rhythmSays, weeklyBeat } from '../../../../../shared/contact-beat';
import { memberTone, personInitials } from '../../../../../shared/biz-team-helpers';
import { daysApart } from '../../../../../shared/hub';
import { checkInDraft, type CardRef, type PersonAction, type PersonCard } from '../../../../../shared/people';
import { Icon } from '../../../components/Icon';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { draftInChat } from '../../../state/chat';
import { fileMenu } from '../../../state/menus';
import { newNoteOfType } from '../../../state/noteTypes';
import { showError, toast } from '../../../state/store';
import { Beat, Bricks, dayShort, type Time } from '../../kit/figures';
import { Btn } from '../../kit/parts';
import { briefly } from '../../kit/words';
import { useJobs, type Job, type JobsApi, whenWords } from '../../work/jobs';
import { bare, dayWords, listWords, midDay, shortDay } from '../meeting/say';
import { StepLine } from '../projects/bits';
import { doing, firstName, namesOrg, spokeToday } from './data';
import { agoWords, aheadWords, type Known, things } from './known';

/** The tasks behind what is owed, found by where they are written. */
export interface Owed {
  api: JobsApi;
  at(x: PersonAction): Job | undefined;
}
export function useOwed(filter?: Parameters<typeof useJobs>[0]): Owed {
  const api = useJobs(filter);
  const by = useMemo(() => new Map((api.jobs ?? []).map((j) => [`${j.t.path}:${j.t.line}`, j])), [api.jobs]);
  return { api, at: (x) => by.get(`${x.path}:${x.line}`) };
}

/** A face beside a title: its letters are drawn, so the title reads as the name alone. */
export const Face = ({ name }: { name: string }) => <span className="g-who pp-face" data-tone={memberTone(name)} data-letters={personInitials(name)} aria-hidden="true" />;

export function Name({ k }: { k: Known }) {
  return <>{k.c.name}{k.shut && <span title="Kept from the assistant unless you allow it"><Icon name="lock" size={12} /></span>}</>;
}

/** What they do and where, or who is there. */
export function what(c: PersonCard): string[] {
  const org = c.type === 'person' && !namesOrg(c) ? c.orgName : '';
  return [c.role ?? '', org, c.type === 'org' && c.people.length ? `${listWords(c.people.slice(0, 4).map((p) => p.title))}${c.people.length > 4 ? ` and ${c.people.length - 4} more` : ''}` : '', c.page ? '' : 'No note yet'].filter(Boolean);
}

/** "3 things, 1 late"; one alone says its own day. */
export function owedWords(items: readonly PersonAction[], late: number, today: string): string {
  const [{ date: day }] = items;
  if (items.length > 1) return `${things(items.length)}${late ? `, ${late} late` : ''}`;
  return !day ? 'No day yet' : day < today ? `${longWords(daysApart(day, today))} late` : `For ${midDay(shortDay(day, today))}`;
}
/** How much one side owes, a brick for each. */
export function Owes({ items, late, today }: { items: readonly PersonAction[]; late: number; today: string }) {
  return <span className="pp-owes" data-late={late || undefined}><Bricks late={late} open={items.length - late} most={12} /><span>{owedWords(items, late, today)}</span></span>;
}
/** The first of what is owed, ticked where it stands when it is a task. */
export function First({ item, owed }: { item: PersonAction; owed: Owed }) {
  const job = owed.at(item);
  if (job) return <StepLine job={job} api={owed.api} day={false} brief />;
  return <span className="pj-step pp-untick"><span><button type="button" className="g-press" title="Open it where it is written" onClick={(e) => A.openPath(item.path, { line: item.line, where: A.whereOf(e) })}>{briefly(doing(item), 90)}</button></span></span>;
}
export const dayOwed = (item: PersonAction, owed: Owed): string => ((job) => (job ? whenWords(job, owed.api.today) : item.date ? shortDay(item.date, owed.api.today) : ''))(owed.at(item));

/** How often you meet, a mark a week. */
export function Often({ k, today, weeks }: { k: Known; today: string; weeks: number }) {
  const beat = useMemo(() => weeklyBeat(k.rhythm.days, today, weeks), [k, today, weeks]);
  return beat.some(Boolean) ? <Beat of={beat} name={`The last ${weeks} weeks: ${beat.filter(Boolean).length} with ${firstName(k.c)} in them. ${rhythmSays(k.rhythm)}`} /> : null;
}

const spoke = (c: PersonCard): boolean => !!c.lastContact && !c.meetings.some((m) => m.id === c.lastContact!.id);
export function LastMet({ k }: { k: Known }) {
  const last = k.c.lastContact;
  if (!last || k.rhythm.since === null) return null;
  return <span className="pp-dated" data-quiet={!!k.quiet || undefined} title={k.quiet || `${spoke(k.c) ? 'In touch' : bare(last.what)}, ${dayWords(last.date, k.rhythm.days.at(-1)!)}`}><b>{dayShort(last.date)}</b><small>{k.quiet ? `${longWords(k.rhythm.since)} quiet` : agoWords(k.rhythm.since)}</small></span>;
}
/** The next time you meet, pressed to open it; for somebody gone quiet, that you have just spoken. */
export function NextMeet({ k, today, canEdit }: { k: Known; today: string; canEdit: boolean }) {
  const next = k.c.nextMeeting;
  if (next?.date) return <button type="button" className="g-press pp-dated" title={bare(next.title)} onClick={(e) => (next.path ? A.openMeeting(next.path, A.whereOf(e)) : undefined)}><b>{dayShort(next.date)}</b><small>{aheadWords(daysApart(today, next.date))}</small></button>;
  return k.quiet && k.c.path && canEdit ? <Btn kind="quiet" title={`Note that you were in touch with ${firstName(k.c)} today`} onClick={() => spokeToday(k.c.path!, firstName(k.c))}>Spoke today</Btn> : null;
}

/** The times you met or spoke, for `Rhythm`: a meeting is known by its path. */
export function timesOf(c: PersonCard): { met: Time[]; next?: Time } {
  const time = (m: CardRef): Time => ({ id: m.path ?? '', iso: m.date!.slice(0, 10), name: bare(m.title) });
  const met = c.meetings.filter((m) => m.date).map(time);
  if (c.lastContact && spoke(c)) met.push({ id: '', iso: c.lastContact.date, name: 'In touch' });
  return { met, ...(c.nextMeeting?.date && { next: time(c.nextMeeting) }) };
}
/** When you meet next: "You meet next on Tue 15 Dec". */
export function nextSays(k: Known, today: string): string {
  const day = midDay(shortDay(k.c.nextMeeting!.date!, today));
  const on = /^to/.test(day) ? day : `on ${day}`;
  return !k.rhythm.days.length ? `You meet for the first time ${on}` : day === 'today' ? 'You meet again today' : `You meet next ${on}`;
}

export const copyIt = (words: string, what: string): void => void navigator.clipboard.writeText(words).then(() => toast(`${what} copied.`), showError);

export const noteFor = (c: PersonCard): void => void newNoteOfType(c.type === 'org' ? 'organisation' : 'person', { title: c.name, where: 'current' });

/** Everything else that can be done with somebody. */
export function personMenu(c: PersonCard, canEdit: boolean): MenuItem[] {
  const reach: MenuItem[] = [
    ...(c.email ? [{ label: 'Write to them', icon: 'send' as const, hint: c.email, run: () => void window.open(`mailto:${c.email}`) }] : []),
    ...(c.phone ? [{ label: 'Copy their number', icon: 'copy' as const, hint: c.phone, run: () => copyIt(c.phone!, 'Phone number') }] : []),
  ];
  const draft: MenuItem = { label: 'Draft a check-in', icon: 'pencil', run: () => draftInChat(checkInDraft(c)) };
  if (!c.path) return [{ label: 'Make a note for them', icon: 'plus', disabled: !canEdit, run: () => noteFor(c) }, ...reach, draft];
  return [
    ...(c.type === 'person' ? [{ label: 'Spoke today', icon: 'people' as const, disabled: !canEdit, run: () => spokeToday(c.path!, firstName(c)) }] : []),
    ...reach,
    draft,
    { label: 'Open the note', icon: 'file', run: () => A.openPath(c.path!) },
    { separator: true },
    ...fileMenu(c.path),
  ];
}

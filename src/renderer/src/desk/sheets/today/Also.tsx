// The rest of what may want you, one line each and only while it is true: things to file, a review, bills, people you
// have not spoken to. Each says what it is and opens the place that settles it. Each pack's is in packs/today/.

import { type MouseEvent, useEffect, useState } from 'react';
import type { DueDeck } from '../../../../../main/notebook';
import type { ChangeSetSummary } from '../../../../../shared/change-sets';
import { setAskWords } from '../../../../../shared/change-sets';
import { dayDue, deadlinesAcross } from '../../../../../shared/client-practice';
import { todayIso } from '../../../../../shared/health';
import type { KeepInTouchView } from '../../../../../shared/keep-in-touch';
import type { ProjectCheckState } from '../../../../../shared/project-checks';
import { plainText } from '../../../../../shared/plain-text';
import type { DueItem, TodayData } from '../../../../../shared/today';
import { agoWords, type Highlight } from '../../../../../shared/resurface';
import { readDismissedKeys } from '../../../state/projectChecks';
import { openOnes, useAnswers } from '../../../parts/answers/answers';
import { LookFor, MayActs, MayAnswer } from '../../../parts/answers/MayAnswer';
import * as A from '../../../state/actions';
import { askInChat } from '../../../state/chat';
import { useClientNotes, useClients } from '../../../state/clients';
import { useInboxCount } from '../../../state/inboxCount';
import { openInbox } from '../../../state/life';
import { openModal } from '../../../state/modals';
import { openPersonPage } from '../../../state/openRef';
import { isReviewDue, useReviewStanding } from '../../../state/reviews';
import { showError, toast, useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { Btn } from '../../kit/parts';
import type { MeetingsView } from '../meetings/data';
import { openMeetingsAt } from '../meetings/open';
import { BusinessLine } from '../packs/today/Business';
import { CareerLine } from '../packs/today/Career';
import { DocumentsLine } from '../packs/today/Documents';
import { FamilyLine } from '../packs/today/Family';
import { called } from '../places/parts';
import { FinanceLine } from '../packs/today/Finance';
import { GoalsLine } from '../packs/today/Goals';
import { HealthLine } from '../packs/today/Health';
import { HouseLine } from '../packs/today/House';
import { ListsLine } from '../packs/today/Lists';
import { MeetingsLine } from '../packs/today/Meetings';
import { PublicationsLine } from '../packs/today/Publications';
import { SitesLine } from '../packs/today/Sites';
import { SystemsLine } from '../packs/today/Systems';
import { TravelLine } from '../packs/today/Travel';
import { VehiclesLine } from '../packs/today/Vehicles';
import { VendorsLine } from '../packs/today/Vendors';
import { WeeklyLine } from '../packs/today/Weekly';
import { changeCard } from '../projects/acts';
import { useProjectCloser } from '../projects/closing';
import { cap, Line } from './Line';
import { many, some } from './say';
import { WithAi } from '../../kit/doors';
import { isSure } from '../../../../../shared/carry';
import { openCarry, useCarryWaiting } from '../../../parts/carry/carry';
import { DaysAway } from './DaysAway';
import { NextNotes } from './Next';
import { ComesRound } from './ComesRound';

/** Something read when the notes change, a moment after. */
function useRead<T>(read: () => Promise<T>, wait = 500): T | null {
  const revision = useApp((s) => s.revision);
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void read().then((v) => live && setValue(v), () => undefined), value === null ? wait : 1200);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);
  return value;
}

function Inbox() {
  const n = useInboxCount() ?? 0;
  return n ? <Line say={`${cap(many(n))} ${n === 1 ? 'thing is' : 'things are'} waiting to be filed.`} open={() => openInbox()} /> : null;
}

function Changes() {
  const [sets, setSets] = useState<ChangeSetSummary[]>([]);
  useEffect(() => {
    const load = () => void window.nv.changeSets.list().then(setSets, () => undefined);
    load();
    return window.nv.on.changeSets(load);
  }, []);
  return <>{sets.filter((s) => s.waiting > 0).map((s) => <Line key={s.id} say={`${cap(many(s.waiting))} ${s.waiting === 1 ? 'change waits' : 'changes wait'} for your say.`} more={`${setAskWords(s)}, asked by ${s.askedBy}`} open={() => A.openChanges(s.id)} />)}</>;
}

/** Dates of projects that have gone by and nobody has said whether they happened. */
function Passed({ data }: { data: TodayData | null }) {
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState(false);
  const { closer, requestDone } = useProjectCloser();
  const of = data?.due.passed ?? [];
  const yes = (d: DueItem) => void changeCard({ path: d.project, name: d.projectName }, [{ kind: 'change', list: 'dates', index: d.index!, item: { status: 'done' } }], requestDone, `${d.what} is marked as done.`, d.version);
  return (
    <>
      {(all || of.length < 4 ? of : of.slice(0, 2)).map((d) => (
        <Line
          key={d.id}
          say={`Did this happen? ${plainText(d.what)}`}
          more={`${d.projectName}, ${d.offset === -1 ? 'yesterday' : `${-d.offset} days ago`}.`}
          open={(e) => A.openProjectAt(d.project, `dates:${d.index}`, A.whereOf(e))}
          always
          acts={d.index !== undefined && <Btn kind="quiet" disabled={!canEdit} onClick={() => yes(d)}>It did</Btn>}
        />
      ))}
      {!all && of.length > 3 && <Line say={`${cap(many(of.length - 2))} more dates have gone by.`} more="Did they happen?" open={() => setAll(true)} />}
      {closer}
    </>
  );
}

/** Asked in a meeting, and nobody has answered. */
function Asked() {
  const { data } = useWork<MeetingsView>('meetings');
  const canEdit = useApp((s) => s.canEdit);
  const asked = (data?.meetings ?? []).flatMap((m) => m.questions.filter((q) => !q.answered).map((q) => ({ m, q })));
  const of = openOnes(asked);
  const { n, first, looking } = useAnswers(of);
  if (!asked.length) return null;
  const open = (e: MouseEvent) => openMeetingsAt('questions', A.whereOf(e));
  const one = first && asked.find((x) => x.m.path === first.path && x.q.raw === first.raw);
  // One that may have its answer is worth more of your time than a count of them.
  if (one && first) {
    return n === 1
      ? <Line say={`This may have its answer: ${plainText(one.q.what)}`} more={<MayAnswer f={first} short />} open={(e) => A.openAtLine(one.m.path, one.q.line, A.whereOf(e))} always acts={canEdit && <MayActs q={{ ...one.q, path: one.m.path }} f={first} />} />
      : <Line say={`${cap(many(n))} questions from meetings may have their answers.`} more="Later notes say something about them. Is it right?" open={open} />;
  }
  return (
    <Line
      say={`${cap(many(asked.length))} ${asked.length === 1 ? 'question from a meeting is' : 'questions from meetings are'} waiting for an answer.`}
      more={asked.length === 1 ? plainText(asked[0].q.what) : undefined}
      open={open}
      acts={canEdit && <LookFor of={of} looking={looking} />}
    />
  );
}

/** Days that moved, and figures that changed, still said the old way elsewhere. */
function Moved() {
  const all = useCarryWaiting();
  const n = all.reduce((sum, c) => sum + c.places.filter(isSure).length, 0);
  return n ? <Line say={`${cap(many(n))} ${n === 1 ? 'line still says' : 'lines still say'} ${all.every((c) => c.moved.kind === 'figure') ? 'a figure that has changed' : all.some((c) => c.moved.kind === 'figure') ? 'a day or a figure that has changed' : 'a day that has moved'}.`} more={all.map((c) => c.moved.words).join(', ')} open={() => openCarry(all)} /> : null;
}

function NoDay({ n }: { n: number }) {
  return n ? <Line say={`${cap(many(n))} ${n === 1 ? 'task has' : 'tasks have'} no day.`} open={(e) => A.openTasks(A.whereOf(e), { when: 'none' })} /> : null;
}

/** Finished or on hold, with something in it that still needs doing. */
function Resting({ data }: { data: TodayData | null }) {
  const of = data?.dormantOpen ?? [];
  if (of.length > 3) return <Line say={`${cap(many(of.length))} projects that are finished or on hold still have tasks to do.`} more={of.map((p) => p.projectName).join(', ')} open={() => A.openProjects()} />;
  return <>{of.map((p) => <Line key={p.project} say={`${p.projectName} is ${p.finished ? 'finished' : 'on hold'}, with ${some(p.open, 'task')} still to do.`} open={(e) => A.openPath(p.project, { where: A.whereOf(e) })} />)}</>;
}

function Checks() {
  const states = useRead<ProjectCheckState[]>(() => window.nv.projects.checks());
  const waiting = (states ?? []).filter((s) => s.checks.length || s.proposals.some((p) => !readDismissedKeys(s.path).has(p.key)));
  if (!waiting.length) return null;
  if (waiting.length === 1) return <Line say={`${waiting[0].name} has notes waiting to be read in.`} open={(e) => A.openPath(waiting[0].path, { where: A.whereOf(e) })} />;
  return <Line say={`${cap(many(waiting.length))} projects have notes waiting to be read in.`} more={waiting.map((w) => w.name).join(', ')} open={() => A.openProjects()} />;
}

function Review() {
  const revision = useApp((s) => s.revision);
  const standing = useReviewStanding(revision);
  return isReviewDue(standing) ? <Line say="This week’s review is waiting." more={`${cap(many(standing!.projects))} ${standing!.projects === 1 ? 'project' : 'projects'} to go over.`} open={() => A.openWeeklyReview()} /> : null;
}

function Cards() {
  const decks = useRead<DueDeck[]>(() => window.nv.notebook.due()) ?? [];
  const n = decks.reduce((sum, d) => sum + d.due, 0);
  return n ? <Line say={`${cap(many(n))} ${n === 1 ? 'card is' : 'cards are'} due for a look.`} more={decks.map((d) => d.title).slice(0, 4).join(', ')} open={() => openModal({ kind: 'review-cards', path: '*today' })} /> : null;
}

function Touch() {
  const canEdit = useApp((s) => s.canEdit);
  const view = useRead<KeepInTouchView>(() => window.nv.contacts.keepInTouch());
  if (!view) return null;
  return (
    <>
      {view.dates.filter((d) => d.in <= 7).map((d) => <Line key={`${d.kind}${d.name}`} say={d.line} open={d.path ? (e) => A.openPath(d.path!, { where: A.whereOf(e) }) : undefined} />)}
      {view.due.slice(0, 3).map((p) => (
        <Line
          key={p.id}
          say={p.line}
          more={p.last ? `Last time: ${called(p.last.what)}` : undefined}
          open={(e) => openPersonPage(p.id, A.whereOf(e))}
          acts={
            <>
              <WithAi><button type="button" className="d-btn" data-kind="quiet" onClick={() => askInChat(`Prep me for catching up with ${p.name}: what is open between us, what we last spoke about, and what to ask.`)}>Prepare</button></WithAi>
              {p.path && <button type="button" className="d-btn" data-kind="quiet" disabled={!canEdit} onClick={() => void window.nv.contacts.touched(p.path!).then(() => toast(`Noted: in touch with ${p.name.split(/\s+/)[0]} today.`), showError)}>In touch today</button>}
            </>
          }
        />
      ))}
    </>
  );
}

function Clients() {
  const any = useClientNotes().length > 0;
  return any ? <Deadlines /> : null;
}
function Deadlines() {
  const clients = useClients();
  const today = todayIso();
  const due = clients ? deadlinesAcross(clients, today, 14) : [];
  return <>{due.slice(0, 4).map((d) => <Line key={`${d.path}:${d.id}`} say={`${d.client}: ${d.what}`} late={d.date < today ? dayDue(d.date, today).words : undefined} more={d.date < today ? undefined : dayDue(d.date, today).words} open={(e) => A.openPath(d.path, { where: A.whereOf(e) })} />)}</>;
}

function Remembered() {
  const [items, setItems] = useState<(Highlight & { ago: number })[]>([]);
  useEffect(() => {
    const t = setTimeout(() => void window.nv.notebook.resurface().then((r) => setItems(Array.isArray(r) ? r : []), () => undefined), 700);
    return () => clearTimeout(t);
  }, []);
  const h = items[0];
  if (!h) return null;
  return <Line say={`“${h.text}”`} more={`You marked this in ${h.title}, ${agoWords(Date.now() - h.ago, Date.now())}.`} open={(e) => (h.pdf && h.page ? void A.openLink(`${h.pdf}#page=${h.page}${h.id ? `&hl=${h.id}` : ''}`, undefined, A.whereOf(e)) : A.openPath(h.path, { where: A.whereOf(e) }))} />;
}

/** The packs' lines, in the order they matter. */
const PACK_LINES = [FinanceLine, DocumentsLine, Clients, FamilyLine, MeetingsLine, WeeklyLine, SitesLine, VendorsLine, HouseLine, VehiclesLine, TravelLine, CareerLine, PublicationsLine, BusinessLine, SystemsLine, GoalsLine, ListsLine, HealthLine];

/** `data`: what the projects say about dates and tasks; `noDay`: how many tasks have none. */
export function Also({ data, noDay }: { data: TodayData | null; noDay: number }) {
  return (
    <>
      {/* What waits for a word from you and what is on today first; what only might be wanted after. */}
      <DaysAway />
      <Changes />
      <Moved />
      <NextNotes />
      <ComesRound />
      {PACK_LINES.map((Pack, i) => <Pack key={i} />)}
      <Passed data={data} />
      <Asked />
      <Inbox />
      <Review />
      <Checks />
      <Resting data={data} />
      <NoDay n={noDay} />
      <Touch />
      <Cards />
      <Remembered />
    </>
  );
}

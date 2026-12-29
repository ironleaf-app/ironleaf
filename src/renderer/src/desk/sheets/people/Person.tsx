// One person, or an organisation. At the top who they are, how to reach them, how often you meet, what each of you has
// promised and the projects you share; then what is open both ways, ticked and added to there; then everything that
// happened with them on one dated line, and beside it where else they turn up.

import { useNoticed } from '../../../parts/noticed/noticed';
import { NoticedPart } from '../../../parts/noticed/Rows';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { CommentMention } from '../../../../../shared/comments';
import { isoDay } from '../../../../../shared/days';
import { CADENCE_CHOICES, cadenceOf, cadenceWords, datesAhead } from '../../../../../shared/keep-in-touch';
import { checkInDraft, type CardRef, type PersonAction, type PersonCard } from '../../../../../shared/people';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import { isEnterKey } from '../../../lib/enterKey';
import { saveNoteFact } from '../../../lib/noteFacts';
import { personInRooms } from '../../../lib/openRules';
import * as A from '../../../state/actions';
import { askInChat, draftInChat } from '../../../state/chat';
import { openPeople } from '../../../state/life';
import { openInRoom } from '../../../state/modules';
import { openPersonPage } from '../../../state/openRef';
import { showError, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Crumbs } from '../../../views/ViewHeader';
import { Who } from '../../kit/figures';
import { Btn, Keys, None, Part, Pick, Row, Rows, SheetPage, Wait } from '../../kit/parts';
import { Jobs } from '../../work/JobRows';
import { type Job, offer, useUndoKey } from '../../work/jobs';
import { bare, dayWords } from '../meeting/say';
import { AddHere, type Under } from '../tasks/Add';
import { Band, keptBy, type Side } from './Band';
import { copyIt, Face, noteFor, type Owed, personMenu, useOwed } from './bits';
import { canSetRole, doing, firstName, namesOrg, saveRole, spokeToday, useCard, useThere } from './data';
import { Inplace } from './Inplace';
import { agoWords, knownOf } from './known';
import { type Kind, SoFar } from './SoFar';
import { walk } from './walk';
import { WithAi } from '../../kit/doors';
import { ReaderPart } from '../../../parts/theirs/Reader';
import { TalkPart } from '../../../parts/said/Talk';
import { useTalk } from '../../../parts/said/raised';
import { useReading } from '../../kit/reading';

const EVERY: TaskFilter = { ...DEFAULT_FILTER, status: 'all' };

/** The first few of a list, and the rest when asked. */
function Some<T>({ of, limit, children }: { of: readonly T[]; limit: number; children(x: T, i: number): ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all || of.length <= limit + 1 ? of : of.slice(0, limit);
  return <>{shown.map(children)}{shown.length < of.length && <li><Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {of.length}</Btn></li>}</>;
}

/** What one side owes: real tasks where they are, plain lines for anything else, what has been kept, and a line to write
 *  another on. */
function Owes({ side, name, items, kept, owed, under }: { side: Side; name: string; items: readonly PersonAction[]; kept: readonly PersonAction[]; owed: Owed; under?: Under }) {
  const [past, setPast] = useState(false);
  // Whose they are is the page they are on.
  const found = items.flatMap((x): Job[] => ((j) => (j ? [{ ...j, who: '' }] : []))(owed.at(x)));
  const plain = items.filter((x) => !owed.at(x));
  const line = (x: PersonAction, done?: boolean) => <Row key={x.id} name={doing(x)} done={done} facts={<span>{bare(A.titleOf(x.path))}</span>} aside={x.date && dayWords(x.date, owed.api.today)} onOpen={(e) => A.openPath(x.path, { line: x.line, where: A.whereOf(e) })} />;
  if (!items.length && !under) return null;
  return (
    <div data-part={side}>
      <Part name={name} count={items.length || undefined} acts={kept.length > 0 && <Btn kind="quiet" aria-expanded={past} onClick={() => setPast(!past)}>{past ? 'Leave out what’s done' : `${kept.length} done`}</Btn>}>
        {found.length > 0 && <Jobs jobs={found} api={owed.api} name={name} limit={8} />}
        {plain.length > 0 && <Rows name={name}>{plain.map((x) => line(x))}</Rows>}
        {under && <AddHere under={under} api={owed.api} />}
        {past && <Rows name={`${name}, done`}>{kept.map((x) => line(x, true))}</Rows>}
      </Part>
    </div>
  );
}

const NOBODY: CommentMention[] = [];
/** Where they were mentioned in a comment beside a note. */
function useMentions(name: string): CommentMention[] {
  const revision = useApp((s) => s.revision);
  return useReading(name, [revision], () => window.nv.comments.mentions(name)) ?? NOBODY;
}

export function Person({ tab, id, focused }: { tab: TabState; id: string; focused: boolean }) {
  const { data, failed, again } = useCard(id);
  const card = data?.card;
  const crumb = <Crumbs trail={[{ key: 'people', label: 'People', onClick: () => openPeople() }, ...(card?.type === 'person' && card.org?.id ? [{ key: 'org', label: card.orgName, onClick: () => openPersonPage(card.org!.id!) }] : [])]} />;
  if (!data) return <SheetPage tab={tab} crumb={crumb} room="wide">{failed ? <None title="Their page couldn’t be read." act={<Btn onClick={again}>Try again</Btn>}>{failed}</None> : <Wait lines={7} name="Their page" />}</SheetPage>;
  if (!card) return <SheetPage tab={tab} crumb={crumb} room="wide"><None title="They are not in your notes any more." act={<Btn onClick={() => openPeople()}>Everybody</Btn>} /></SheetPage>;
  return <Page key={card.id} tab={tab} card={card} crumb={crumb} focused={focused} />;
}

function Page({ tab, card, crumb, focused }: { tab: TabState; card: PersonCard; crumb: ReactNode; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const notes = useApp((s) => s.notes);
  const byPath = useApp((s) => s.byPath);
  const owed = useOwed(EVERY);
  const mentions = useMentions(card.name);
  const talk = useTalk(card.type === 'person' ? card.path ?? undefined : undefined);
  const [kind, setKind] = useState<Kind>('');
  const page = useRef<HTMLDivElement>(null);
  const undoKey = useUndoKey(focused);
  const today = isoDay(new Date());
  const k = useMemo(() => knownOf(card, today, byPath), [card, today, byPath]);
  const { c } = k;
  const { path } = c;
  const person = c.type === 'person';
  const first = firstName(c);
  const next = c.nextMeeting;

  const coming = useMemo(() => ((held) => card.meetings.filter((m) => m.date && !held.has(m.id)))(new Set(c.meetings.map((m) => m.id))), [card, c]);
  const rooms = useMemo(() => (person ? personInRooms(notes, c.names) : []), [notes, c.names, person]);
  const naming = useMemo(() => {
    const seen = new Set([path, ...[...card.meetings, ...c.projects].map((m) => m.path), ...rooms.flatMap((r) => r.notes.map((n) => n.path))]);
    return c.notes.filter((n) => n.path && !seen.has(n.path));
  }, [card, c, path, rooms]);
  const { data: there } = useThere(useMemo(() => c.people.map((p) => p.id), [c.people]));
  const dates = path ? datesAhead([{ name: c.name, path, props: byPath.get(path)?.props ?? {} }], today, 366) : [];

  const ready = () => askInChat(`Prep me for ${next ? `my next meeting with ${c.name} (${next.title}, ${next.date ?? ''})` : `working with ${c.name}`}: what is open between us, what was decided last time, and what I should have ready.`, path);
  const fact = (key: string, was: string) => (v: string) => saveNoteFact(path!, { type: c.type, page: true }, key, v, v ? `Changed the ${was}.` : `Took the ${was} off.`);
  const comment = (m: CommentMention) => {
    A.openPath(m.note);
    void import('../../../state/comments').then((x) => setTimeout(() => x.openCommentsPanel(m.note, m.thread), 300));
  };
  /** From a side's bricks to what they stand for: what is open, or the line of what was kept. */
  const goTo = (side: Side) => {
    const open = (side === 'owe' ? c.youOweItems : c.owesYouItems).length > 0;
    if (!open) setKind('promise');
    const at = page.current?.querySelector<HTMLElement>(`[data-part='${open ? side : 'so-far'}']`);
    at?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    at?.querySelector<HTMLElement>('.d-row-main')?.focus({ preventScroll: true });
  };

  // What they do, each part of it changed where it stands. An organisation is what it is tagged as.
  const role = canEdit && canSetRole(c) ? <Inplace value={c.role ?? ''} name="role" empty="Add their role" onSave={(v) => saveRole(c, v)} /> : c.role;
  const org = namesOrg(c) ? '' : canEdit && person && path ? <Inplace value={c.orgName} name="organisation" empty="Add where they work" onSave={fact('org', 'organisation')} /> : c.orgName;
  const tags = k.tags.map((t) => t.replace(/[-_/]+/g, ' ')).join(', ');
  const does = !person ? tags.replace(/^./, (x) => x.toLocaleUpperCase('en-AU')) : role || org ? <span className="pp-who">{role}{role && org && (c.role && c.orgName ? ' at ' : ' ')}{org}</span> : undefined;

  // What is to be raised with them is said there, and only there.
  const raised = new Set(talk?.items.map((x) => `${x.path}:${x.line}`));
  const youOwe = c.youOweItems.filter((x) => !raised.has(`${x.path}:${x.line}`));
  const left = (canEdit || youOwe.length > 0) && <Owes side="owe" name={`You owe ${first}`} items={youOwe} kept={keptBy(c, 'owe')} owed={owed} under={canEdit ? { say: `Something you owe ${first}`, owed: { name: c.name, first, note: !!path } } : undefined} />;
  const right = <Owes side="owed" name={`${first} owes you`} items={c.owesYouItems} kept={keptBy(c, 'owed')} owed={owed} under={canEdit && person ? { say: `Something ${first} owes you`, facts: { who: c.name } } : undefined} />;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pp-person"
      crumb={crumb}
      title={<><Face name={c.name} />{c.name}</>}
      lede={does || undefined}
      acts={<WithAi><Btn onClick={ready}>{next ? 'Get me ready' : 'What should I know?'}</Btn></WithAi>}
      menu={() => personMenu(c, canEdit)}
    >
      <div onKeyDown={undoKey}>
        <Band k={k} today={today} onSide={goTo}>
          <Reached c={c} canEdit={canEdit} quiet={!!k.quiet} fact={fact} every={cadenceOf(path ? byPath.get(path)?.props : undefined)} />
        </Band>
        <div ref={page} className="pp-spread" onKeyDownCapture={(e) => void walk(e, page.current, '.d-row', '.d-row-main')}>
          <div>
            {person && path && <div data-part="talk"><TalkPart path={path} name={c.name} canEdit={canEdit} api={owed.api} talk={talk} /></div>}
            {person && path && <NoticedPart on="person" about={path} canEdit={canEdit} />}
            {left}
            <div data-part="so-far"><SoFar c={c} coming={coming} notes={naming} owed={owed} first={first} today={today} kind={kind} onKind={setKind} /></div>
          </div>
          <div>
            {right}
            {c.people.length > 0 && <Part name="Who is there" count={c.people.length}><Rows name="Who is there"><Some of={c.people} limit={10}>{(x) => <There key={x.id} of={x} card={there?.find((t) => t.id === x.id)} today={today} />}</Some></Rows></Part>}
            {(dates.length > 0 || (canEdit && person && path)) && (
              <Part name="Dates to remember">
                {dates.length > 0 ? <Rows name="Dates to remember">{dates.map((d) => <Row key={d.kind} name={d.kind === 'birthday' ? `Birthday${d.years ? `, turning ${d.years}` : ''}` : `Anniversary${d.years ? `, ${d.years} years` : ''}`} aside={dayWords(d.day, today)} onOpen={(e) => A.openPath(path!, { where: A.whereOf(e) })} />)}</Rows>
                  : <p className="d-said">None yet. <AddBirthday path={path!} first={first} /></p>}
              </Part>
            )}
            {person && path && <ReaderPart name={c.name} onOpen={(at) => A.openAtLine(at.path, at.line, 'current')} />}
            {rooms.length > 0 && <Part name="Also in"><Rows name="Also in">{rooms.flatMap((g) => g.notes.slice(0, 4).map((n) => <Row key={n.path} name={bare(n.title)} aside={g.room} onOpen={(e) => openInRoom(n.path, A.whereOf(e)) || A.openPath(n.path, { where: A.whereOf(e) })} />))}</Rows></Part>}
            {mentions.length > 0 && <Part name="Named in comments" count={mentions.length}><Rows name="Named in comments"><Some of={mentions} limit={4}>{(m) => <Row key={`${m.note}:${m.thread}:${m.at}`} name={m.text.replace(/@\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '$1')} facts={<><span>{m.author}, on “{m.quote}”</span><span>{bare(A.titleOf(m.note))}</span></>} done={m.resolved} onOpen={() => comment(m)} />}</Some></Rows></Part>}
          </div>
        </div>
        <Keys of={[['↑ ↓', 'move'], ['Enter', 'open'], ...(canEdit && c.youOweItems.length + c.owesYouItems.length > 0 ? [['X', 'done'], ['S', 'tomorrow'], ['D', 'another day'], ['F2', 'change its words']] as const : [])]} />
      </div>
    </SheetPage>
  );
}

/** How to reach them, each way changed where it stands and used from beside it, and how often you want to. */
function Reached({ c, canEdit, quiet, every, fact }: { c: PersonCard; canEdit: boolean; quiet: boolean; every: number | null; fact(key: string, was: string): (v: string) => Promise<boolean> }) {
  const { path } = c;
  const first = firstName(c);
  const change = canEdit && !!path;
  // What is noticed about them has the letter written already, from where you left off.
  const letter = useNoticed('person', path).some((n) => n.by === 'quiet');
  const setEvery = (n: number | null) => {
    void window.nv.contacts.setCadence(path!, n).then((w) => offer(w ? `Keeping in touch with ${first} ${w}.` : 'No reminder to keep in touch.', () => window.nv.contacts.setCadence(path!, every)), showError);
  };
  const way = (key: 'email' | 'phone', was: string, empty: string, use: ReactNode) => (c[key] || change) && (
    <p className="pp-reach">
      {change ? <Inplace value={c[key] ?? ''} name={was} empty={empty} onSave={fact(key, was)} /> : c[key]}
      {c[key] && use}
    </p>
  );
  const copy = (words: string, what: string) => <button type="button" className="pp-copy" onClick={() => copyIt(words, what)}>Copy</button>;
  if (!path && !c.email && !c.phone && !canEdit) return null;
  return (
    <div className="pp-at">
      <h2>How to reach {c.type === 'person' ? first : 'them'}</h2>
      {way('email', 'email', 'Add an email', <><button type="button" className="pp-copy" title="Write to them in your own email" onClick={() => window.open(`mailto:${c.email}`)}>Write</button>{copy(c.email!, 'Email')}</>)}
      {way('phone', 'phone number', 'Add a phone number', copy(c.phone!, 'Phone number'))}
      {canEdit && (
        <div>
          {path && c.type === 'person' && <Pick name="How often to be in touch" menu={() => [...CADENCE_CHOICES.map((x) => ({ label: x.words.replace(/^e/, 'E'), checked: !!every && Math.abs(every - x.days) <= 1, run: () => setEvery(x.days) })), { separator: true }, { label: 'Don’t remind me', disabled: !every, run: () => setEvery(null) }]}>{every ? `Keep in touch ${cadenceWords(every)}` : 'Keep in touch'}</Pick>}
          {path && c.type === 'person' && <Btn kind="quiet" title={`Note that you were in touch with ${first} today`} onClick={() => void spokeToday(path, first)}>Spoke today</Btn>}
          {quiet && !letter && <Btn kind="quiet" onClick={() => draftInChat(checkInDraft(c))}>Draft a check-in</Btn>}
          {!path && <Btn onClick={() => noteFor(c)}>Make a note for them</Btn>}
        </div>
      )}
    </div>
  );
}

/** Somebody at an organisation, with what is open and the last time you met. */
function There({ of, card, today }: { of: CardRef; card?: PersonCard; today: string }) {
  const notes = useApp((s) => s.byPath);
  const k = useMemo(() => (card ? knownOf(card, today, notes) : null), [card, today, notes]);
  const open = k ? [k.c.youOwe && `You owe ${k.c.youOwe}`, k.c.owesYou && `Owes you ${k.c.owesYou}`].filter(Boolean) : [];
  return (
    <Row
      lead={<Who name={of.title} />}
      name={of.title}
      facts={k && <>{k.c.role && <span>{k.c.role}</span>}{open.map((w) => <span key={w}>{w}</span>)}</>}
      aside={k?.rhythm.since !== null && k ? `Met ${agoWords(k.rhythm.since)}` : undefined}
      onOpen={(e) => openPersonPage(of.id, A.whereOf(e))}
    />
  );
}

function AddBirthday({ path, first }: { path: string; first: string }) {
  const [day, setDay] = useState<string | null>(null);
  if (day === null) return <button type="button" className="d-link" onClick={() => setDay('')}>Add {first}’s birthday</button>;
  const save = () => {
    if (day) void saveNoteFact(path, { type: 'note', page: true }, 'birthday', day, `Added ${first}’s birthday.`);
    setDay(null);
  };
  return <input type="date" className="d-inplace pp-fact-box" autoFocus aria-label={`${first}’s birthday`} value={day} onChange={(e) => setDay(e.target.value)} onBlur={save} onKeyDown={(e) => { if (isEnterKey(e)) e.currentTarget.blur(); if (e.key === 'Escape') setDay(null); }} />;
}

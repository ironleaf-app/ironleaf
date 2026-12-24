// One person, or an organisation: who they are, where things stand between you, what is open both ways, when you last
// met and what was said, and everywhere else they turn up.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CommentMention } from '../../../../../shared/comments';
import { isoDay, spanWords } from '../../../../../shared/days';
import { CADENCE_CHOICES, cadenceOf, cadenceWords, datesAhead } from '../../../../../shared/keep-in-touch';
import { checkInDraft, type PersonAction, type PersonCard } from '../../../../../shared/people';
import { DEFAULT_FILTER } from '../../../../../shared/tasks';
import type { MenuItem } from '../../../components/Menu';
import { saveNoteFact } from '../../../lib/noteFacts';
import { personInRooms } from '../../../lib/openRules';
import * as A from '../../../state/actions';
import { askInChat, draftInChat } from '../../../state/chat';
import { openPeople } from '../../../state/life';
import { fileMenu } from '../../../state/menus';
import { openInRoom } from '../../../state/modules';
import { newNoteOfType } from '../../../state/noteTypes';
import { openPersonPage } from '../../../state/openRef';
import { showError, toast, useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import type { TabState } from '../../../state/workspace';
import { Crumbs } from '../../../views/ViewHeader';
import { Btn, None, Part, Pick, Row, Rows, SheetPage, Wait } from '../../kit/parts';
import { Jobs } from '../../work/JobRows';
import { useJobs, type Job } from '../../work/jobs';
import { bare, dayWords, midDay } from '../meeting/say';
import { gist, type Meet, type MeetingsView } from '../meetings/data';
import { many } from '../today/say';
import { canSetRole, doing, firstName, namesOrg, saveRole, spokeToday, useCard } from './data';
import { Inplace } from './Inplace';

/** The first few of a list, and the rest when asked. */
function Some<T>({ of, limit, children }: { of: readonly T[]; limit: number; children(x: T, i: number): ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all || of.length <= limit + 1 ? of : of.slice(0, limit);
  return <>{shown.map(children)}{shown.length < of.length && <li><Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {of.length}</Btn></li>}</>;
}

/** What one side owes: real tasks where they are, plain lines for anything else, and what has been kept. */
function Owed({ name, items, kept, jobs, api }: { name: string; items: readonly PersonAction[]; kept: readonly PersonAction[]; jobs: ReadonlyMap<string, Job>; api: ReturnType<typeof useJobs> }) {
  const [past, setPast] = useState(false);
  const mine = items.map((x) => jobs.get(`${x.path}:${x.line}`));
  // Whose they are is the page they are on.
  const found = mine.filter((j): j is Job => !!j).map((j) => ({ ...j, who: '' }));
  const plain = items.filter((_, i) => !mine[i]);
  const line = (x: PersonAction, done?: boolean) => <Row key={x.id} name={doing(x)} done={done} facts={<span>{bare(A.titleOf(x.path))}</span>} aside={x.date && dayWords(x.date, api.today)} onOpen={(e) => A.openPath(x.path, { line: x.line, where: A.whereOf(e) })} />;
  if (!items.length && !kept.length) return null;
  return (
    <Part name={name} count={items.length || undefined} acts={kept.length > 0 && <Btn kind="quiet" aria-expanded={past} onClick={() => setPast(!past)}>{past ? 'Leave out what’s done' : `${kept.length} done`}</Btn>}>
      {items.length > 0 ? <><Jobs jobs={found} api={api} name={name} limit={8} />{plain.length > 0 && <Rows name={name}>{plain.map((x) => line(x))}</Rows>}</> : !past && <p className="d-said">Nothing open.</p>}
      {past && <Rows name={`${name}, done`}>{kept.map((x) => line(x, true))}</Rows>}
    </Part>
  );
}

/** Where they were mentioned in a comment beside a note. */
function useMentions(name: string): CommentMention[] {
  const revision = useApp((s) => s.revision);
  const [list, setList] = useState<CommentMention[]>([]);
  useEffect(() => {
    let live = true;
    void window.nv.comments.mentions(name).then((l) => live && setList(l), () => undefined);
    return () => void (live = false);
  }, [name, revision]);
  return list;
}

export function Person({ tab, id }: { tab: TabState; id: string }) {
  const { data, failed, again } = useCard(id);
  const card = data?.card;
  const crumb = <Crumbs trail={[{ key: 'people', label: 'People', onClick: () => openPeople() }, ...(card?.type === 'person' && card.org?.id ? [{ key: 'org', label: card.orgName, onClick: () => openPersonPage(card.org!.id!) }] : [])]} />;
  if (!data) return <SheetPage tab={tab} crumb={crumb} room="narrow">{failed ? <None title="Their page couldn’t be read." act={<Btn onClick={again}>Try again</Btn>}>{failed}</None> : <Wait lines={7} name="Their page" />}</SheetPage>;
  if (!card) return <SheetPage tab={tab} crumb={crumb} room="narrow"><None title="They are not in your notes any more." act={<Btn onClick={() => openPeople()}>Everybody</Btn>} /></SheetPage>;
  return <Page key={card.id} tab={tab} card={card} crumb={crumb} />;
}

function Page({ tab, card, crumb }: { tab: TabState; card: PersonCard; crumb: ReactNode }) {
  const canEdit = useApp((s) => s.canEdit);
  const notes = useApp((s) => s.notes);
  const props = useApp((s) => (card.path ? s.byPath.get(card.path)?.props : undefined)) as Record<string, unknown> | undefined;
  const api = useJobs(DEFAULT_FILTER);
  const { data: meetings } = useWork<MeetingsView>('meetings');
  const mentions = useMentions(card.name);
  const today = isoDay(new Date());
  const first = firstName(card);
  const person = card.type === 'person';
  const path = card.path;

  const jobs = useMemo(() => new Map((api.jobs ?? []).map((j) => [`${j.t.path}:${j.t.line}`, j])), [api.jobs]);
  const met = useMemo(() => {
    const at = new Map((meetings?.meetings ?? []).map((m) => [m.path, m]));
    return card.meetings.filter((m) => !m.date || m.date < today || at.get(m.path ?? '')?.summary).map((m) => ({ ref: m, note: at.get(m.path ?? '') as Meet | undefined }));
  }, [card.meetings, meetings, today]);
  const rooms = useMemo(() => (person ? personInRooms(notes, card.names) : []), [notes, card.names, person]);
  const seen = new Set([path, ...card.meetings.map((m) => m.path), ...card.projects.map((p) => p.path), ...rooms.flatMap((r) => r.notes.map((n) => n.path))]);
  const naming = card.notes.filter((n) => n.path && !seen.has(n.path));
  const dates = path ? datesAhead([{ name: card.name, path, props: props ?? {} }], today, 366) : [];
  const every = cadenceOf(props);

  const fact = (key: string, was: string) => (v: string) => saveNoteFact(path!, { type: card.type, page: true }, key, v, v ? `Changed the ${was}.` : `Took the ${was} off.`);
  const copy = (words: string, what: string) => void navigator.clipboard.writeText(words).then(() => toast(`${what} copied.`), showError);
  const setEvery = (n: number | null) => void window.nv.contacts.setCadence(path!, n).then((w) => toast(w ? `Keeping in touch with ${first} ${w}.` : 'No reminder to keep in touch.'), showError);
  const ready = () => askInChat(`Prep me for ${card.nextMeeting ? `my next meeting with ${card.name} (${card.nextMeeting.title}, ${card.nextMeeting.date ?? ''})` : `working with ${card.name}`}: what is open between us, what was decided last time, and what I should have ready.`, path);
  const menu = (): MenuItem[] => [
    ...(path ? [{ label: 'Open the note', icon: 'file' as const, run: () => A.openPath(path) }] : [{ label: 'Make a note for them', icon: 'plus' as const, disabled: !canEdit, run: () => void newNoteOfType(person ? 'person' : 'organisation', { title: card.name, where: 'current' }) }]),
    ...(path && person ? [{ label: 'Spoke today', icon: 'people' as const, disabled: !canEdit, run: () => spokeToday(path, first) }] : []),
    { label: 'Draft a check-in', icon: 'pencil', run: () => draftInChat(checkInDraft(card)) },
    ...(path ? [{ separator: true as const }, ...fileMenu(path)] : []),
  ];

  // Who they are, each part of it changed where it stands.
  const role = canEdit && canSetRole(card) ? <Inplace value={card.role ?? ''} name="role" empty="Add their role" onSave={(v) => saveRole(card, v)} /> : card.role;
  const org = namesOrg(card) ? '' : canEdit && person && path ? <Inplace value={card.orgName} name="organisation" empty="Add where they work" onSave={fact('org', 'organisation')} /> : card.orgName;
  const reach = (key: 'email' | 'phone', value: string | undefined) => (path && person && (value || canEdit) ? (
    <span key={key} className="pp-reach">
      {canEdit ? <Inplace value={value ?? ''} name={key === 'email' ? 'email' : 'phone number'} empty={key === 'email' ? 'Add an email' : 'Add a phone number'} onSave={fact(key, key === 'email' ? 'email' : 'phone number')} /> : value}
      {value && <button type="button" className="pp-copy" onClick={() => copy(value, key === 'email' ? 'Email' : 'Phone number')}>Copy</button>}
    </span>
  ) : null);

  const [mine, theirs] = [card.youOweItems.length, card.owesYouItems.length];
  const things = (n: number) => `${many(n)} ${n === 1 ? 'thing' : 'things'}`;
  const last = card.lastContact;
  const next = card.nextMeeting;
  const stands = [
    mine || theirs ? `${mine ? `You owe ${first} ${things(mine)}` : `${first} owes you ${things(theirs)}`}${mine && theirs ? `, and ${first} owes you ${many(theirs)}` : ''}.` : `Nothing is open between you and ${first}.`,
    next?.date ? `You meet ${midDay(dayWords(next.date, today))}.` : '',
    last ? `You last ${card.meetings.some((m) => m.id === last.id) ? 'met' : 'spoke'} ${midDay(dayWords(last.date, today)).replace(/^(?!today|yesterday)/, 'on ')}.` : '',
    card.quiet ? `Quiet for ${spanWords(card.quiet.days)}${card.quiet.usualDays ? `, usually every ${spanWords(card.quiet.usualDays)}` : ''}.` : '',
  ].filter(Boolean).join(' ');
  const comment = (m: CommentMention) => {
    A.openPath(m.note);
    void import('../../../state/comments').then((c) => setTimeout(() => c.openCommentsPanel(m.note, m.thread), 300));
  };

  return (
    <SheetPage
      tab={tab}
      room="narrow"
      crumb={crumb}
      title={card.name}
      lede={role || org ? <span className="pp-who">{role}{role && org && (card.role && card.orgName ? ' at ' : ' ')}{org}</span> : undefined}
      acts={<Btn onClick={ready}>{next ? 'Get me ready' : 'What should I know?'}</Btn>}
      menu={menu}
    >
      <div className="pp-person pp-whole">
        {(card.email || card.phone || (path && person && canEdit)) && <div className="d-facts pp-reaches">{reach('email', card.email)}{reach('phone', card.phone)}</div>}
        <p className="d-lede">{stands}</p>
        {canEdit && (
          <div className="d-bar">
            {person && path && <Pick name="How often to be in touch" menu={() => [...CADENCE_CHOICES.map((c) => ({ label: c.words.replace(/^e/, 'E'), checked: !!every && Math.abs(every - c.days) <= 1, run: () => setEvery(c.days) })), { separator: true }, { label: 'Don’t remind me', disabled: !every, run: () => setEvery(null) }]}>{every ? `Keep in touch ${cadenceWords(every)}` : 'Keep in touch'}</Pick>}
            {card.quiet && <Btn kind="quiet" onClick={() => draftInChat(checkInDraft(card))}>Draft a check-in</Btn>}
            {!path && <Btn kind="quiet" onClick={() => void newNoteOfType(person ? 'person' : 'organisation', { title: card.name, where: 'current' })}>Make a note for them</Btn>}
          </div>
        )}
        <Owed name={`You owe ${first}`} items={card.youOweItems} kept={card.doneItems.filter((d) => d.side === 'you owe')} jobs={jobs} api={api} />
        <Owed name={`${first} owes you`} items={card.owesYouItems} kept={card.doneItems.filter((d) => d.side === 'they owe')} jobs={jobs} api={api} />
        {card.people.length > 0 && <Part name="Who is there" count={card.people.length}><Rows name="Who is there"><Some of={card.people} limit={10}>{(x) => <Row key={x.id} name={x.title} onOpen={(e) => openPersonPage(x.id, A.whereOf(e))} />}</Some></Rows></Part>}
        {(met.length > 0 || next?.path) && (
          <Part name="When you met" count={met.length || undefined}>
            <Rows name="When you met">
              {next?.path && <Row name={bare(next.title)} aside={next.date && dayWords(next.date, today)} facts={<span>coming up</span>} onOpen={(e) => A.openMeeting(next.path!, A.whereOf(e))} />}
              <Some of={met} limit={4}>{({ ref, note }) => <Row key={ref.id} name={bare(ref.title)} say={(note && gist(note)) || undefined} aside={ref.date ? dayWords(ref.date, today) : 'No day set'} onOpen={(e) => ref.path && A.openMeeting(ref.path, A.whereOf(e))} />}</Some>
            </Rows>
          </Part>
        )}
        {card.decisions.length > 0 && <Part name={`What ${first} decided`} count={card.decisions.length}><Rows name="Decisions"><Some of={card.decisions} limit={4}>{(d) => <Row key={d.id} name={d.title} aside={d.date && dayWords(d.date, today)} onOpen={(e) => (d.item && d.project ? A.openProjectAt(d.project, d.item, A.whereOf(e)) : d.path && A.openPath(d.path, { line: d.line, where: A.whereOf(e) }))} />}</Some></Rows></Part>}
        {(dates.length > 0 || (canEdit && person && path)) && (
          <Part name="Dates to remember">
            {dates.length > 0 ? <Rows name="Dates to remember">{dates.map((d) => <Row key={d.kind} name={d.kind === 'birthday' ? `Birthday${d.years ? `, turning ${d.years}` : ''}` : `Anniversary${d.years ? `, ${d.years} years` : ''}`} aside={dayWords(d.day, today)} onOpen={() => A.openPath(path!)} />)}</Rows>
              : <p className="d-said">None yet. <AddBirthday path={path!} first={first} /></p>}
          </Part>
        )}
        {card.projects.length > 0 && <Part name="Projects together" count={card.projects.length}><Rows name="Projects together"><Some of={card.projects} limit={6}>{(p) => <Row key={p.id} name={p.title} onOpen={(e) => p.path && A.openPath(p.path, { where: A.whereOf(e) })} />}</Some></Rows></Part>}
        {naming.length > 0 && <Part name={`Notes that mention ${first}`} count={naming.length}><Rows name="Notes"><Some of={naming} limit={6}>{(n) => <Row key={n.id} name={bare(n.title)} aside={n.date && n.date !== n.title && dayWords(n.date, today)} onOpen={(e) => A.openPath(n.path!, { where: A.whereOf(e) })} />}</Some></Rows></Part>}
        {rooms.length > 0 && <Part name="Also in"><Rows name="Also in">{rooms.flatMap((g) => g.notes.slice(0, 4).map((n) => <Row key={n.path} name={bare(n.title)} aside={g.room} onOpen={(e) => openInRoom(n.path, A.whereOf(e)) || A.openPath(n.path, { where: A.whereOf(e) })} />))}</Rows></Part>}
        {mentions.length > 0 && <Part name="Named in comments" count={mentions.length}><Rows name="Named in comments"><Some of={mentions} limit={4}>{(m) => <Row key={`${m.note}:${m.thread}:${m.at}`} name={m.text.replace(/@\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '$1')} facts={<><span>{m.author}, on “{m.quote}”</span><span>{bare(A.titleOf(m.note))}</span></>} done={m.resolved} onOpen={() => comment(m)} />}</Some></Rows></Part>}
      </div>
    </SheetPage>
  );
}

function AddBirthday({ path, first }: { path: string; first: string }) {
  const [day, setDay] = useState<string | null>(null);
  if (day === null) return <button type="button" className="d-link" onClick={() => setDay('')}>Add {first}’s birthday</button>;
  const save = async () => {
    const { docs } = await import('../../../state/docs');
    const { setNoteProp } = await import('../../../../../shared/views');
    if (day) await docs.writeThrough(path, setNoteProp(await docs.readThrough(path), 'birthday', day), 'person-birthday');
    setDay(null);
  };
  return <input type="date" className="d-inplace pp-fact-box" autoFocus aria-label={`${first}’s birthday`} value={day} onChange={(e) => setDay(e.target.value)} onBlur={() => void save().catch(showError)} onKeyDown={(e) => { if ((e.key === 'Enter' && !e.nativeEvent.isComposing)) e.currentTarget.blur(); if (e.key === 'Escape') setDay(null); }} />;
}

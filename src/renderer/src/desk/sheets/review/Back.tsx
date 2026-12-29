// The review's first step: what came of the week. Its numbers, what was finished beside what came in, and each project:
// how far along it is, and what moved, what slipped and who to chase, side by side. A number pressed shows just that.

import { useMemo, useState, type ReactNode } from 'react';
import { daysApart } from '../../../../../shared/hub';
import type { Finished, PastWork } from '../../../../../shared/pace';
import { doneAgainstAdded, inWeekTo, weeksTo } from '../../../../../shared/review-weeks';
import { doneWords } from '../../../../../shared/tasks';
import type { ProjectReview, ReviewItem } from '../../../../../shared/weekly-review';
import * as A from '../../../state/actions';
import { openPersonByName } from '../../../state/openRef';
import { showError, toast, useApp } from '../../../state/store';
import type { Well as WellLine } from '../../../../../shared/noticed/day/went-well';
import { showWell } from '../../../parts/day/week';
import { useReading } from '../../kit/reading';
import { Against, dayShort, Shape, State, type Sum, Tally, Weeks, Who } from '../../kit/figures';
import { Btn, None, Part, Row, Rows, Tool, Word } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import type { JobsApi } from '../../work/jobs';
import { midDay, shortDay } from '../meeting/say';
import { dayOfCard, Far, Stand, standOf, type Change as Edit } from '../projects/bits';
import type { Card } from '../projects/cards';
import { Some } from '../projects/edit';
import { many } from '../today/say';
import { type Draft, leftKey, type ReviewApi } from './data';
import { counted as countOf, detail, itemSays, justNote, taskSaid } from './say';

type Counted = 'finished' | 'slipped' | 'chase' | 'added' | 'moved';
type Kind = 'changed' | 'slipped' | 'chase';
const COLUMNS: { id: Kind; word: string; none: string }[] = [
  { id: 'changed', word: 'moved', none: 'Nothing moved' },
  { id: 'slipped', word: 'slipped', none: 'Nothing slipped' },
  { id: 'chase', word: 'to chase', none: 'Nobody to chase' },
];
const ONLY: Partial<Record<Counted, Kind>> = { slipped: 'slipped', moved: 'changed' };
const NONE: readonly Finished[] = [];

/** Where a line of the review leads: a note, a file of the project's, or a place on its page. */
const openItem = (r: ProjectReview, i: ReviewItem) => (e: React.MouseEvent) => {
  const where = A.whereOf(e);
  if (!i.open) return;
  if ('note' in i.open) A.openPath(i.open.note, { where });
  else if ('file' in i.open) A.openFolderFile(r.path, i.open.file, where);
  else if (i.open.item) A.openProjectAt(r.path, i.open.item, where);
  else A.openPath(r.path, { where, mode: 'page' });
};

export interface Look {
  draft: Draft;
  review: ReviewApi;
  cards: ReadonlyMap<string, Card>;
  today: number;
  canEdit: boolean;
  /** Writes how a project stands, at once and to be undone. */
  edit: Edit;
}

export function Back({ draft, past, api, ...look }: Look & { past: PastWork | null; api: JobsApi }) {
  const [counted, setCounted] = useState<Counted | null>(null);
  const active = draft.projects.filter((p) => !p.quiet);
  const quiet = draft.projects.filter((p) => p.quiet);
  const week = (of: readonly Finished[] = NONE) => of.filter((t) => inWeekTo(t.iso, draft.to));
  const finished = week(past?.finished);
  const added = week(past?.added?.tasks);
  const weeks = useMemo(() => (past ? weeksTo(past.finished, draft.to, 8, past.since) : []), [past, draft.to]);
  const pairs = useMemo(() => doneAgainstAdded(weeks, past?.added?.tasks ?? NONE, draft.to, past?.added?.since), [weeks, past, draft.to]);
  // Noted for less than the week: since when is said with it.
  const from = past?.added && past.added.since > draft.from ? past.added.since : null;
  const count = (k: Kind) => active.reduce((n, p) => n + p[k].length, 0);
  const moved = active.filter((p) => p.changed.length).length;
  const sums: Sum<Counted>[] = [
    // None this week says something only after weeks that had some.
    ...(weeks.some((w) => w.n) ? [{ id: 'finished' as const, n: finished.length, label: 'finished', draw: weeks.filter((w) => w.n).length > 1 && <Weeks of={weeks} height={38} /> }] : []),
    ...(count('slipped') ? [{ id: 'slipped' as const, n: count('slipped'), label: 'slipped', tone: 'late' as const }] : []),
    ...(count('chase') ? [{ id: 'chase' as const, n: count('chase'), label: 'to chase' }] : []),
    ...(added.length || (past?.added?.tasks.length && !from) ? [{ id: 'added' as const, n: added.length, label: from ? `added since ${midDay(shortDay(from, draft.to))}` : 'added' }] : []),
    ...(draft.projects.length ? [{ id: 'moved' as const, n: moved, label: moved === 1 ? 'project moved' : 'projects moved' }] : []),
  ];
  const blind = active.filter((p) => p.since === 'none').length;
  const only = counted ? ONLY[counted] : undefined;
  const at = only ? active.filter((p) => p[only].length) : active;
  return (
    <>
      {sums.length > 0 ? <Tally<Counted> name="The week in numbers" value={counted ?? ('' as Counted)} onChange={(id) => setCounted(id === counted ? null : id)} of={sums} />
        : past && <p className="d-said rv-says">Nothing was finished or added this week.</p>}
      {counted === 'finished' || counted === 'added' ? (
        <Did of={counted === 'finished' ? finished : added} finished={finished} to={draft.to} cards={look.cards} api={api} what={counted} />
      ) : counted === 'chase' ? (
        <ToChase projects={active} />
      ) : (
        <>
          {!counted && pairs.length > 0 && (
            <div className="rv-flow">
              <Against name="Finished and added, week by week" done="Finished" came="Added" of={pairs.map((p) => ({ id: p.week, label: p.week === draft.to ? 'This week' : dayShort(p.week), done: p.done, came: p.came }))} />
              <Net pairs={pairs} />
            </div>
          )}
          {!counted && <Well from={draft.from} />}
          {!draft.projects.length && <p className="d-said rv-says">There are no projects yet. Once a week this goes over every one of them: what moved, what slipped and who to chase. <Word onClick={() => A.openProjects()}>Projects</Word></p>}
          {draft.projects.length > 0 && !active.length && <p className="d-said rv-says">Every project was quiet this week.</p>}
          {only ? <div className="rv-did">{at.map((r) => <One key={r.path} r={r} only={only} {...look} />)}</div> : at.map((r) => <One key={r.path} r={r} {...look} />)}
          {!counted && quiet.length > 0 && <Part name="Quiet this week" count={quiet.length}><Quiet name="Quiet this week" of={quiet} {...look} /></Part>}
          {!counted && blind > 0 && <p className="d-said rv-says">{blind === active.length ? 'There are no copies from the start of the week yet, so this comes' : `${many(blind, true)} ${blind === 1 ? 'project has' : 'projects have'} no copy from the start of the week yet, so what is said there comes`} from finished tasks, dated lines, notes and files.</p>}
        </>
      )}
    </>
  );
}

/** What of it went well, in sentences to show somebody. */
function Well({ from }: { from: string }) {
  const revision = useApp((s) => s.revision);
  const well = useReading(from, [revision], () => window.nv.noticed.ask<WellLine[]>('well', from));
  if (!well?.length) return null;
  return (
    <Part name="What went well" acts={<Btn kind="quiet" onClick={() => void showWell(from)}>Send it</Btn>}>
      <Rows name="What went well">{well.map((w) => <Row key={w.key} name={w.words} onOpen={(e) => (w.from.line === undefined ? A.openPath(w.from.path, { where: A.whereOf(e) }) : A.openAtLine(w.from.path, w.from.line, A.whereOf(e)))} />)}</Rows>
    </Part>
  );
}

/** Which way it is going, in words. */
function Net({ pairs }: { pairs: ReturnType<typeof doneAgainstAdded> }) {
  const known = pairs.filter((p) => p.came !== null);
  const now = pairs[pairs.length - 1];
  const more = now.came === null ? null : now.done - now.came;
  const [done, came] = known.reduce(([a, b], p) => [a + p.done, b + p.came!], [0, 0]);
  return (
    <div className="rv-net">
      {more !== null && <p>{more ? `${many(Math.abs(more), true)} more ${more > 0 ? 'finished than added' : 'added than finished'} this week` : 'As many finished as added this week'}</p>}
      {known.length > 1 && <p>Over the last {many(known.length)} weeks, {done} finished and {came} added.</p>}
    </div>
  );
}

const Name = ({ r }: { r: ProjectReview }) => <button type="button" className="pj-name" onClick={(e) => A.openPath(r.path, { where: A.whereOf(e), mode: 'page' })}>{r.name}</button>;

/** A project's name and how it stands: the head of all that is said about it. */
export function Head({ r, cards, today, canEdit, edit, children }: Pick<Look, 'cards' | 'today' | 'canEdit' | 'edit'> & { r: ProjectReview; children?: ReactNode }) {
  const c = cards.get(r.path);
  const day = c && standOf(c, today).open ? dayOfCard(c, today) : null;
  return (
    <header className="rv-head">
      {c && <Far c={c} today={today} size={50} />}
      <div>
        <h2 className="d-sub"><Name r={r} /></h2>
        {children ?? (c && (day || c.late > 0 || c.openNext > 0) && (
          <p className="d-facts">
            {day && <span data-late={day.late || undefined}>{day.late ? day.words : /^Due /.test(day.words) ? day.words : `Due ${day.words}`}</span>}
            {c.late > 0 && <span data-late>{c.late} late</span>}
            {c.openNext > 0 && <span>{c.openNext} to do</span>}
          </p>
        ))}
      </div>
      {!children && c && c.weeks.filter((w) => w.n).length > 1 && <Weeks of={c.weeks} height={30} />}
      {c && <Stand c={c} today={today} change={edit} canEdit={canEdit} />}
    </header>
  );
}

function One({ r, only, review, ...look }: Omit<Look, 'draft'> & { r: ProjectReview; only?: Kind }) {
  return (
    <section className="rv-one" aria-label={r.name}>
      <Head r={r} {...look} />
      <div className="rv-cols" data-one={only || undefined}>
        {COLUMNS.filter((c) => !only || c.id === only).map((c) => <Column key={c.id} r={r} review={review} {...c} />)}
      </div>
    </section>
  );
}

function Column({ r, id, word, none, review }: { r: ProjectReview; id: Kind; word: string; none: string; review: ReviewApi }) {
  const items = r[id];
  const notes = id === 'changed' ? items.filter(justNote) : [];
  const out = (of: readonly ReviewItem[]) => of.every((i) => review.left.has(leftKey(r.path, i)));
  const leave = (of: readonly ReviewItem[]) => ({ label: out(of) ? 'Keep it in the note' : 'Leave it out of the note', icon: out(of) ? ('undo' as const) : ('close' as const), run: () => review.leave(r.path, of) });
  const leaver = (of: readonly ReviewItem[]) => { const l = leave(of); return <Tool icon={l.icon} name={l.label} size={14} onClick={l.run} />; };
  const row = (i: ReviewItem | null) => {
    if (!i) return <Row key="notes" name={`${many(notes.length, true)} ${notes.length === 1 ? 'note' : 'notes'} changed`} say={<span className="rv-notes">{notes.map((n) => <button key={n.id} type="button" className="d-link" onClick={openItem(r, n)}>{saidTitle(n.words)}</button>)}</span>} done={out(notes)} acts={leaver(notes)} />;
    const { words, sort, is } = itemSays(i);
    return (
      <Row
        key={i.id}
        lead={id === 'chase' && i.who ? <Who name={i.who} size="small" /> : undefined}
        name={words}
        facts={<>{sort && (is ? <State of={is}>{sort}</State> : <span>{sort}</span>)}{id === 'chase' && i.who && <span>{i.who}</span>}{i.detail?.split(' · ').map((d) => <span key={d}>{detail(d)}</span>)}</>}
        done={out([i])}
        onOpen={i.open ? openItem(r, i) : undefined}
        menu={() => [leave([i]), ...(i.who ? [{ label: `Open ${i.who}`, icon: 'person' as const, run: () => openPersonByName(i.who!) }] : [])]}
        acts={leaver([i])}
      />
    );
  };
  return (
    <section className="rv-col" data-is={items.length ? id : undefined}>
      <h3>{items.length ? <><b>{countOf(r)[id]}</b> {word}</> : none}</h3>
      {items.length > 0 && <Some of={[...items.filter((i) => !notes.includes(i)), ...(notes.length ? [null] : [])]} limit={4} name={`${r.name}: ${word}`}>{row}</Some>}
    </section>
  );
}

/** Projects in a line each: how it stands, and what is left on it. */
export function Quiet({ of, name, cards, today, canEdit, edit, acts }: Pick<Look, 'cards' | 'today' | 'canEdit' | 'edit'> & { of: readonly ProjectReview[]; name: string; acts?(r: ProjectReview): ReactNode }) {
  return (
    <Rows name={name} className="rv-quiet">
      {of.map((r) => {
        const c = cards.get(r.path);
        const day = c && standOf(c, today).open ? dayOfCard(c, today) : null;
        return (
          <Row
            key={r.path}
            lead={c && <Far c={c} today={today} size={40} />}
            name={r.name}
            facts={<>{day && <span data-late={day.late || undefined}>{day.late || /^Due /.test(day.words) ? day.words : `Due ${day.words}`}</span>}{c && c.openNext > 0 && <span>{c.openNext} to do</span>}</>}
            aside={c && <Stand c={c} today={today} change={edit} canEdit={canEdit} />}
            onOpen={(e) => A.openPath(r.path, { where: A.whereOf(e) })}
            always={!!acts}
            acts={acts?.(r)}
          />
        );
      })}
    </Rows>
  );
}

/** The tasks behind a number, by the project or the note they are in. */
function Did({ of, finished, to, cards, api, what }: { of: readonly Finished[]; finished: readonly Finished[]; to: string; cards: ReadonlyMap<string, Card>; api: JobsApi; what: 'finished' | 'added' }) {
  const same = (a: { path: string; words: string }, b: { path: string; words: string }) => a.path === b.path && doneWords(a.words) === doneWords(b.words);
  const groups = useMemo(() => {
    const by = new Map<string, Finished[]>();
    for (const t of of) by.set(t.project ?? t.path, [...(by.get(t.project ?? t.path) ?? []), t]);
    return [...by].map(([path, tasks]) => ({ path, name: cards.get(path)?.name ?? saidTitle(A.titleOf(path)), tasks: tasks.toReversed() })).sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
  }, [of, cards]);
  if (!of.length) return <None title={what === 'finished' ? 'Nothing was ticked off this week.' : 'Nothing was added this week.'} />;
  return (
    <div className="rv-did">
      {groups.map((g) => (
        <section key={g.path}>
          <h2 className="d-sub"><button type="button" className="pj-name" onClick={(e) => A.openPath(g.path, { where: A.whereOf(e) })}>{g.name}</button> <span className="d-count">{g.tasks.length}</span></h2>
          <Rows name={g.name}>
            {g.tasks.map((t, n) => {
              const over = what === 'finished' || finished.some((f) => same(f, t));
              return (
                <Row
                  key={`${t.path} ${t.words} ${n}`}
                  lead={<Shape of={over ? 'done' : 'none'} />}
                  name={taskSaid(t.words)}
                  facts={<>{t.project && t.path !== t.project && <span>{saidTitle(A.titleOf(t.path))}</span>}{what === 'added' && over && <span>Done since</span>}</>}
                  aside={shortDay(t.iso, to)}
                  onOpen={(e) => {
                    const task = api.data?.tasks.find((x) => same(x, t));
                    if (task) A.openAtLine(t.path, task.line, A.whereOf(e));
                    else A.openPath(t.path, { where: A.whereOf(e) });
                  }}
                />
              );
            })}
          </Rows>
        </section>
      ))}
    </div>
  );
}

/** Who is keeping what waiting, person by person, ready to be asked. */
function ToChase({ projects }: { projects: readonly ProjectReview[] }) {
  const people = new Map<string, { r: ProjectReview; i: ReviewItem }[]>();
  for (const r of projects) for (const i of r.chase) people.set(i.who ?? '', [...(people.get(i.who ?? '') ?? []), { r, i }]);
  const ask = (who: string, of: { r: ProjectReview; i: ReviewItem }[]) => {
    const text = `${who ? `${who.split(' ')[0]}, where` : 'Where'} ${of.length === 1 ? 'is this' : 'are these'} up to?\n\n${of.map(({ r, i }) => `- ${itemSays(i).words} (${[r.name, i.detail?.split(' · ').pop()].filter(Boolean).join(', ')})`).join('\n')}\n`;
    void navigator.clipboard.writeText(text).then(() => toast('Copied, ready to paste into a message.'), showError);
  };
  return (
    <div className="rv-did">
      {[...people].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([who, of]) => (
        <section key={who}>
          <h2 className="d-sub rv-who">{who && <Who name={who} size="small" />}{who ? <button type="button" className="pj-name" onClick={() => openPersonByName(who)}>{who}</button> : 'Nobody named'} <span className="d-count">{of.length}</span><span className="d-gap" /><Btn kind="quiet" title="Their list, in words to send them" onClick={() => ask(who, of)}>Copy as a message</Btn></h2>
          <Rows name={who || 'Nobody named'}>
            {of.map(({ r, i }) => <Row key={`${r.path} ${i.id}`} name={itemSays(i).words} facts={<><span>{r.name}</span>{i.detail?.split(' · ').map((d) => <span key={d}>{detail(d)}</span>)}</>} onOpen={openItem(r, i)} />)}
          </Rows>
        </section>
      ))}
    </div>
  );
}

/** How many days ago the last review was, as a sentence says it. */
export const lastReview = (at: number, today: string, iso: string): string => {
  const n = daysApart(iso, today);
  return !at ? '' : n < 1 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${many(n)} days ago` : `${many(Math.round(n / 7))} weeks ago`;
};

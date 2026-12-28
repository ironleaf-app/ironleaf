// The notes as lines: what each is called and how it begins, where it is and when it changed. Its kind stands at the
// left, where the box to pick it is while the pointer is on it.

import { useMemo, useState, type DragEvent, type MouseEvent } from 'react';
import { kindIdOf, type NoteSet, rowTime } from '../../../../../shared/note-shelf';
import { foldRuns, type Folded, runName, runsOf } from '../../../../../shared/note-runs';
import { type NoteListRow, shortWhen, snippetFor, snippetForDisplay } from '../../../../../shared/notes-list';
import { Icon } from '../../../components/Icon';
import type { MenuItem } from '../../../components/Menu';
import { Cell, type Col, Ledger, type Order, Row, Tick, Tool } from '../../kit/parts';
import { saidName } from '../../work/notes';
import type { Kind } from './kinds';
import { daysSaid } from '../../words';
import { Lit, textOf } from './words';

/** What can be done to a note in the list, the same whichever way it is shown. */
export interface Hand {
  /** The folder the page is of. */
  within: string;
  chosen: ReadonlySet<string>;
  choose(path: string, run?: boolean): void;
  pinned: readonly string[];
  pin(path: string): void;
  unread: readonly string[];
  /** What was typed to find them by, and the line of each that says it. */
  words: readonly string[];
  inside: ReadonlyMap<string, string>;
  kind(id: string): Kind;
  into(folder: string): void;
  open(e: MouseEvent, r: NoteListRow): void;
  near(r: NoteListRow): void;
  lift(e: DragEvent, r: NoteListRow): void;
  menu(r: NoteListRow): MenuItem[];
}

const COLS: Col[] = [
  { id: 'lead', w: '20px' },
  { id: 'name', label: 'Note', w: 'minmax(0, 1fr)', sort: true },
  { id: 'folder', label: 'Folder', w: '168px', from: 'xl', sort: true },
  { id: 'changed', label: 'Changed', w: '108px', end: true, sort: true },
];

/** The folder a note is in, from the one the page is of: "Cafe / Old". */
export const folderOf = (r: Pick<NoteListRow, 'path'>, within: string): string => r.path.slice(within ? within.length + 1 : 0, Math.max(0, r.path.lastIndexOf('/'))).replaceAll('/', ' / ');
export const placeOf = (r: Pick<NoteListRow, 'path'>): string => r.path.slice(0, Math.max(0, r.path.lastIndexOf('/')));
/** A day by its own day, unless that is today: then by when it was last written in. */
export const whenOf = (r: NoteListRow): string => shortWhen(new Date(rowTime(r)).toDateString() === new Date().toDateString() ? r.mtime : rowTime(r));
/** How it begins, or the line that says what was looked for. */
export function sayOf(r: NoteListRow, inside: ReadonlyMap<string, string>): string {
  const found = inside.get(r.path);
  if (found) return found;
  const text = textOf(r.path);
  return snippetForDisplay(text === undefined ? r.snippet : snippetFor(r, text), r.project?.name);
}

export const NameOf = ({ r, hand }: { r: NoteListRow; hand: Hand }) => <><Lit text={saidName(r)} words={hand.words} />{hand.unread.includes(r.path) && <i className="l-new" title="Changed since you looked" />}</>;
export const Picker = ({ r, hand }: { r: NoteListRow; hand: Hand }) => <Tick on={hand.chosen.has(r.path)} name={`Pick ${saidName(r)}`} onChange={() => hand.choose(r.path)} />;
export function Pin({ r, hand }: { r: NoteListRow; hand: Hand }) {
  const on = hand.pinned.includes(r.path);
  return <Tool icon="pin" size={15} className="lb-pin" name={on ? 'Take off the top' : 'Keep at the top'} aria-pressed={on} onClick={(e) => (e.stopPropagation(), hand.pin(r.path))} />;
}

/** The ones that came before the newest of a run, shown or put away again. */
interface Run { of: number; open: boolean; flip(): void; }

function Line({ r, hand, run }: { r: NoteListRow; hand: Hand; run?: Run }) {
  const kind = hand.kind(kindIdOf(r));
  const folder = folderOf(r, hand.within);
  const project = r.project && r.project.name !== folder ? r.project.name : '';
  const say = sayOf(r, hand.inside);
  const row = (
    <Row
      on={hand.chosen.has(r.path)}
      lead={<span className="lb-lead" title={kind.one}><Icon name={kind.icon} size={16} /><Picker r={r} hand={hand} /></span>}
      name={run && !run.open ? <Lit text={runName(r.path) ?? saidName(r)} words={hand.words} /> : <NameOf r={r} hand={hand} />}
      say={say ? <Lit text={daysSaid(say)} words={hand.words} /> : undefined}
      facts={(folder || project) && <span data-below="xl">{folder || project}</span>}
      title={r.path}
      cells={
        <>
          <Cell from="xl" stack>
            {folder && <button type="button" className="g-press lb-folder-of" title={`Open the folder ${folder}`} onClick={() => hand.into(placeOf(r))}>{folder}</button>}
            {project && <small>{project}</small>}
          </Cell>
          <Cell end><Pin r={r} hand={hand} /><span className="lb-when">{whenOf(r)}</span></Cell>
        </>
      }
      onNear={() => hand.near(r)}
      onOpen={(e) => hand.open(e, r)}
      drag={(e) => hand.lift(e, r)}
      menu={() => hand.menu(r)}
      data={{ 'data-path': r.path }}
    />
  );
  return run ? <>{row}<li className="lb-run-of"><button type="button" className="d-link" aria-expanded={run.open} onClick={run.flip}>{run.open ? 'Show only the newest' : `Show the ${run.of - 1} before it`}</button></li></> : row;
}

/** `whole`: looked for or put in an order, each stands by itself; otherwise a report left every morning is one line. */
export function List({ sets, order, onOrder, hand, whole }: { sets: readonly NoteSet[]; order?: Order; onOrder(next: Order): void; hand: Hand; whole?: boolean }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const runs = useMemo(() => (whole || order ? new Map<string, string>() : runsOf(sets.flatMap((s) => s.rows.map((r) => r.path)))), [sets, whole, order]);
  const flip = (run: string) => setOpen((was) => ((next) => (next.delete(run) || next.add(run), next))(new Set(was)));
  const line = ({ row, run, under }: Folded<NoteListRow>) => <Line key={row.path} r={row} hand={hand} run={run && under ? { of: under.length + 1, open: open.has(run), flip: () => flip(run) } : undefined} />;
  const lines = (s: NoteSet) => foldRuns(s.rows, runs, open).map(line);
  return (
    <div className="lb-list" data-picking={hand.chosen.size > 0 || undefined}>
      <Ledger name="Notes" cols={COLS} order={order} onOrder={onOrder}>{order && sets.flatMap(lines)}</Ledger>
      {!order && sets.map((s) => (
        <section key={s.id} className="pj-group">
          <h2 className="d-sub">{s.label}<span className="d-count">{s.rows.length}</span></h2>
          <Ledger name={s.label} cols={COLS} bare>{lines(s)}</Ledger>
        </section>
      ))}
    </div>
  );
}

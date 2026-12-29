// What the AI has seen: every note and file an assistant or another program has read, when, and what for, with one press
// to keep a note from all of them. Written down as it happens, on this PC (src/main/parts/seen.ts).

import { useEffect, useMemo, useState } from 'react';
import { wentTo, type SeenRow } from '../../../../shared/ai-seen';
import { isoOf, plainDay } from '../../../../shared/hub';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { clockOf, Tally } from '../kit/figures';
import { Btn, Find, None, SheetPage, Wait, Word } from '../kit/parts';
import { useReading } from '../kit/reading';
import type { SheetProps } from '../sheet';
import { saidName } from '../work/notes';

const SHOWN = 80;
type Which = 'today' | 'all' | 'never';

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Today at 9:14 am", "3 November". */
function whenWords(at: number, today: string): string {
  const d = new Date(at);
  const day = isoOf(at);
  const said = upper(plainDay(day, today));
  return day === today ? `${said} at ${clockOf(d.getHours() * 60 + d.getMinutes())}` : said;
}

function One({ row, today, canEdit, onNever }: { row: SeenRow; today: string; canEdit: boolean; onNever(row: SeenRow, on: boolean): void }) {
  const [all, setAll] = useState(false);
  const { by } = row;
  const name = saidName(row);
  const dated = /^\d{4}-\d{2}-\d{2}[ _-]+\S/.test(row.title) ? row.title.slice(0, 10) : null;
  const shown = all ? by : by.slice(0, 2);
  return (
    <tr>
      <td className="h-seen-note">
        {row.gone ? name : <Word onClick={() => A.openPath(row.path, { where: 'tab' })}>{name}</Word>}
        <small className="d-facts">{dated && <span>{plainDay(dated, today)}</span>}{row.gone ? <span>No longer in your notes</span> : row.never ? <span>Kept from every AI</span> : row.times > 1 ? <span>{`Read ${row.times} times`}</span> : null}</small>
      </td>
      <td className="h-seen-for">
        {by.length ? (
          <ul>
            {shown.map((b) => (
              <li key={`${b.who} ${b.what}`}>
                {upper(b.what)}
                <small className="d-facts"><span>{whenWords(b.at, today)}</span><span>{b.whole ? 'all of it' : 'only the lines it found'}</span>{b.to && <span>{wentTo(b.to)}</span>}{b.who !== 'The side chat' && <span>{b.who}</span>}</small>
              </li>
            ))}
          </ul>
        ) : 'Nothing has read it'}
        {by.length > 2 && <Btn kind="quiet" onClick={() => setAll(!all)}>{all ? 'Fewer' : `All ${by.length}`}</Btn>}
      </td>
      <td className="h-seen-act">
        {row.gone ? null : row.note ? <Btn kind="quiet" disabled={!canEdit} onClick={() => onNever(row, !row.never)}>{row.never ? 'Let it be read' : 'Keep it from AI'}</Btn> : row.never ? <small className="d-facts">Kept, with its note</small> : null}
      </td>
    </tr>
  );
}

export function SeenSheet({ tab }: SheetProps) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const [tick, setTick] = useState(0);
  useEffect(() => window.nv.seen.onChanged(() => setTick((n) => n + 1)), []);
  const got = useReading('seen', [revision, tick], () => window.nv.seen.all(), 400);
  const [find, setFind] = useState('');
  const [which, setWhich] = useState<Which>('all');
  const [whole, setWhole] = useState(false);
  const today = isoOf(Date.now());
  const rows = got?.rows;
  const read = useMemo(() => (rows ?? []).filter((r) => r.by.length), [rows]);
  const sums = [
    { id: 'all' as const, n: read.length, label: read.length === 1 ? 'note or file read' : 'notes and files read' },
    { id: 'today' as const, n: read.filter((r) => isoOf(r.by[0].at) === today).length, label: 'read today' },
    { id: 'never' as const, n: (rows ?? []).filter((r) => r.never).length, label: 'kept from every AI' },
  ];
  const words = find.trim().toLowerCase();
  const shown = (which === 'never' ? (rows ?? []).filter((r) => r.never) : which === 'today' ? read.filter((r) => isoOf(r.by[0].at) === today) : (rows ?? [])).filter((r) => !words || `${r.title} ${r.path} ${r.by.map((b) => `${b.what} ${b.who}`).join(' ')}`.toLowerCase().includes(words));
  const never = (row: SeenRow, on: boolean): void => {
    void window.nv.seen.never(row.path, on).then(() => {
      setTick((n) => n + 1);
      toast(on ? `No AI will read ${row.title}.` : `${row.title} can be read again.`, { label: 'Undo', run: () => void window.nv.seen.never(row.path, !on).then(() => setTick((n) => n + 1), showError) });
    }, showError);
  };
  const since = got && upper(plainDay(isoOf(got.since), today));
  const forget = () => void window.nv.seen.forget().then(() => (setTick((n) => n + 1), toast('Forgotten. It is written down again from now.')), showError);
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="What the AI has seen"
      lede="Every note and file whose words were read for an answer, by the AI or by another app, and what it was for. Kept on this PC only."
      menu={() => [
        { label: 'Who may read what', icon: 'settings', run: () => A.openSettings('privacy') },
        { label: 'Forget this list', icon: 'trash', disabled: !read.length, run: forget },
      ]}
    >
      {!rows ? <Wait /> : !rows.length ? (
        <None title="Nothing has been read">Once you ask the AI something, or let another app in, each note it reads is listed here with what it was for.</None>
      ) : (
        <>
          <Tally of={sums} value={which} onChange={(id) => setWhich(which === id ? 'all' : id)} name="What was read" />
          <div className="d-bar"><Find value={find} onChange={setFind} placeholder="Find a note, or what it was read for" /></div>
          {!shown.length ? <None title="Nothing here matches" /> : (
            <div className="d-table-box">
              <table className="d-table h-seen">
                <thead><tr><th scope="col">Note or file</th><th scope="col">Read for</th><th scope="col" aria-label="What you can do" /></tr></thead>
                <tbody>{shown.slice(0, whole ? undefined : SHOWN).map((r) => <One key={r.path} row={r} today={today} canEdit={canEdit} onNever={never} />)}</tbody>
              </table>
            </div>
          )}
          {!whole && shown.length > SHOWN && <Btn onClick={() => setWhole(true)}>All {shown.length.toLocaleString('en-AU')}</Btn>}
          <p className="d-said">Written down since {since === 'Today' ? 'today' : since}.{read.length > 0 && ` ${plural(read.length, 'note or file', 'notes and files')} in all.`}</p>
        </>
      )}
    </SheetPage>
  );
}

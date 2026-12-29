// The other places that still say the old day or figure: each line in its own words with the old one struck and the new one beside
// it, ticked where it is plainly the same thing. One press changes them together, and one Undo takes it back.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { soonDay } from '../../../../shared/ahead';
import { isSure, type Carry, type CarryPlace, type CarryWhy } from '../../../../shared/carry';
import { plural } from '../../../../shared/words';
import { Btn, Slip, Tick } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { showError } from '../../state/store';
import { today } from '../days/known';
import { saidTitle } from '../../desk/work/notes';
import { carryThrough, closeCarry, saidAs, useCarrying } from './carry';

const GROUPS: readonly { why: CarryWhy; head: string; say?: string }[] = [
  { why: 'same', head: 'These say the same thing' },
  { why: 'after', head: 'These wait on it', say: 'Moved by as many days, so none starts before it can.' },
  { why: 'sum', head: 'Sums worked out from it', say: 'Each was right with the old figure. This is what it comes to now.' },
  { why: 'maybe', head: 'The same day, perhaps about something else' },
  { why: 'record', head: 'Records of a day gone', say: 'What was said then. Best left as it is.' },
];
/** How much of a long line is shown each side of the day. */
const AROUND = 110;

/** A line's words around its day, without the marks it is written with. */
function around(p: CarryPlace): { before: string; after: string } {
  const plain = (s: string) => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/\s*(?:🆔|⛔|⏳|🛫|⏱)️?\s*[\w,-]+/gu, '').replace(/📅️?\s*$/u, '').replace(/[⏫🔺🔼🔽⏬]️?/gu, '').replace(/[*`]+/g, '');
  // A row of a table reads as its cells, one after another.
  const row = /^\s*\|/.test(p.text);
  const cells = (s: string) => (row ? s.replace(/^\s*\|\s*/, '').replace(/(?:\s*\|)+\s*$/, (m) => (s === p.text.slice(0, p.from) ? m : '')).replace(/\s*\|(?:\s*\|)*\s*/g, ', ') : s);
  const before = plain(cells(p.text.slice(0, p.from))).replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(?:\[.\]\s+)?(?:#{1,6}\s+)?/, '');
  const after = plain(cells(p.text.slice(p.to)));
  const from = before.length > AROUND ? before.indexOf(' ', before.length - AROUND) + 1 : 0;
  const end = after.length > AROUND ? after.lastIndexOf(' ', AROUND) : after.length;
  return { before: before.slice(from), after: after.slice(0, end) };
}

const headOf = (all: readonly Carry[]): string => (all.every((c) => c.moved.kind === 'figure') ? 'The old figure, said elsewhere' : all.some((c) => c.moved.kind === 'figure') ? 'What changed, said elsewhere' : 'The old day, said elsewhere');

function Place({ p, on, onChange }: { p: CarryPlace; on: boolean; onChange(next: boolean): void }) {
  const { before, after } = around(p);
  // In a task the day is a mark at its end: said in words.
  const iso = /^\d{4}-/.test(p.said);
  const [was, is]: ReactNode[] = iso ? [soonDay(p.said, today()), soonDay(p.says, today())] : [p.said, p.says];
  return (
    <li>
      <Tick on={on} name={`Change it in ${p.title}: ${before}${p.said}`} onChange={onChange} />
      <div>
        <p onClick={() => onChange(!on)}>{before}{before && !/[\s(“‘/]$/.test(before) && ' '}<s>{was}</s> <b>{is}</b>{after}</p>
        <button type="button" onClick={(e) => (closeCarry(), A.openAtLine(p.path, p.line, A.whereOf(e)))}>{saidTitle(p.title)}</button>
      </div>
    </li>
  );
}

function In({ all }: { all: readonly Carry[] }) {
  const places = [...new Map(all.flatMap((c) => c.places).map((p) => [p.id, p])).values()];
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set(places.filter((p) => !isSure(p)).map((p) => p.id)));
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // The box gives the keys to its first button as it opens; Enter is for changing them.
  useEffect(() => form.current?.querySelector<HTMLElement>('[type=submit]')?.focus(), []);
  const chosen = places.filter((p) => !off.has(p.id));
  const set = (of: readonly CarryPlace[], on: boolean) => setOff((was) => new Set(on ? [...was].filter((id) => !of.some((p) => p.id === id)) : [...was, ...of.map((p) => p.id)]));
  const leave = () => {
    closeCarry();
    for (const c of all) void window.nv.carry.leave(c.moved).catch(showError);
  };
  return (
    <form ref={form} className="d-slip-in x-carry" onSubmit={(e) => (e.preventDefault(), setBusy(true), void carryThrough(chosen).catch(showError).finally(() => setBusy(false)))}>
      <h2>{headOf(all)}</h2>
      {all.map(({ moved: m }) => <p key={`${m.path}${m.words}`} className="d-slip-say">‘{m.words}’ {m.kind === 'figure' ? 'went' : 'moved'} from <s>{saidAs(m, 'from')}</s> to <b>{saidAs(m, 'to')}</b>.</p>)}
      {GROUPS.map(({ why, head, say }) => {
        const of = places.filter((p) => p.why === why);
        if (!of.length) return null;
        const on = of.filter((p) => !off.has(p.id)).length;
        return (
          <section key={why}>
            <header>
              <h3>{why === 'maybe' && all.every((c) => c.moved.kind === 'figure') ? 'The same figure, perhaps about something else' : head}</h3>
              {of.length > 1 && <button type="button" onClick={() => set(of, on < of.length)}>{on < of.length ? 'Tick all' : 'Tick none'}</button>}
            </header>
            {say && <p>{say}</p>}
            <ul>{of.map((p) => <Place key={p.id} p={p} on={!off.has(p.id)} onChange={(next) => set([p], next)} />)}</ul>
          </section>
        );
      })}
      <div className="d-slip-acts">
        <Btn kind="quiet" onClick={leave}>Leave them all</Btn>
        <Btn kind="main" type="submit" disabled={!chosen.length || busy}>{chosen.length ? `Change ${plural(chosen.length, 'place')}` : 'Change them'}</Btn>
      </div>
    </form>
  );
}

export function CarrySlip() {
  const all = useCarrying();
  if (!all.length) return null;
  return <Slip wide onClose={closeCarry} name={headOf(all)}><In key={all.map((c) => `${c.moved.path}${c.moved.words}${c.moved.to}`).join()} all={all} /></Slip>;
}

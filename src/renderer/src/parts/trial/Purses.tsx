// The project's money lines as its own table has them, each amount pressed to pencil another over it.

import { useState } from 'react';
import { amountOf } from '../../../../shared/table-edit';
import { joinNames } from '../../../../shared/words';
import { amountWords } from '../../../../shared/trial-say';
import type { TrialPlan } from '../../../../shared/trial';
import { leftOf, type MoneyLine, type MoneyPart } from '../../../../shared/trial-money';
import { Part } from '../../desk/kit/parts';
import { toast } from '../../state/store';

function Amount({ was, now, name, say, onSet }: { was: number | null; now: number | null; name: string; say(n: number | null): string; onSet(n: number): void }) {
  const [words, setWords] = useState<string | null>(null);
  const done = () => {
    const typed = words?.trim();
    setWords(null);
    if (!typed || words === null) return;
    // "+2000" is on top of what is there; a bare amount takes its place.
    const n = amountOf(typed.replace(/^\+\s*/, ''))?.n;
    if (n === undefined) return void toast('Write an amount like $2,400, or +400 to add to it.');
    onSet(typed.startsWith('+') ? (now ?? 0) + n : n);
  };
  if (words !== null) return <input className="d-inplace x-trial-amount" value={words} aria-label={name} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setWords(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) done(); else if (e.key === 'Escape') (e.stopPropagation(), setWords(null)); }} />;
  return (
    <button type="button" className="x-trial-amount" aria-label={`${name}: ${say(now)}. Pencil another`} onClick={() => setWords(now === null ? '' : say(now))}>
      {was !== now && <s>{say(was)}</s>}
      <span data-pencil={was !== now || undefined}>{say(now)}</span>
    </button>
  );
}

export function Purses({ ink, pencil, onSet }: { ink: TrialPlan; pencil: TrialPlan; onSet(line: string, part: MoneyPart, to: number): void }) {
  const [was, now] = [ink.money!, pencil.money!];
  const say = (n: number | null) => (n === null ? 'Nothing yet' : amountWords(n, now.sign));
  const parts = (['plan', 'spent'] as const).filter((p) => now.columns[p]);
  const sum = (of: readonly MoneyLine[], p: MoneyPart) => of.reduce((n, l) => n + (l[p] ?? 0), 0);
  const total = (a: number, b: number) => <>{a !== b && <s>{say(a)}</s>}<span data-pencil={a !== b || undefined}>{say(b)}</span></>;
  const both = parts.length === 2;
  return (
    <Part name={now.heading}>
      <table className="d-table x-trial-money">
        <thead><tr><th>Line</th>{parts.map((p) => <th key={p}>{now.columns[p]}</th>)}{both && <th>Left</th>}</tr></thead>
        <tbody>
          {now.lines.map((l, i) => (
            <tr key={l.key}>
              <td>{l.what}</td>
              {parts.map((p) => <td key={p}><Amount was={was.lines[i][p]} now={l[p]} name={`${now.columns[p]} for ${l.what}`} say={say} onSet={(n) => onSet(l.key, p, n)} /></td>)}
              {both && <td>{total((was.lines[i].plan ?? 0) - (was.lines[i].spent ?? 0), (l.plan ?? 0) - (l.spent ?? 0))}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td>All of it</td>{parts.map((p) => <td key={p}>{total(sum(was.lines, p), sum(now.lines, p))}</td>)}{both && <td>{total(leftOf(was) ?? 0, leftOf(now) ?? 0)}</td>}</tr>
        </tfoot>
      </table>
      {now.unread.length > 0 && <p className="x-trial-from">Not counted, with no amount Ironleaf can read: {joinNames(now.unread.map((x) => `‘${x}’`))}.</p>}
    </Part>
  );
}

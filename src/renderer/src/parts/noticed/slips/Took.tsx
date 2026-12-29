// What the finished projects like one took, side by side: the days, the hours, the money, and what ran over. Each figure
// opens where it is written; what nobody wrote down is said to be missing, not guessed.

import { howLong } from '../../../../../shared/day-hours';
import { dayWords } from '../../../../../shared/days';
import { dateOf } from '../../../../../shared/hub';
import { money, quote } from '../../../../../shared/noticed/say';
import { longWords } from '../../../../../shared/noticed/finders/took';
import type { Sum, Took } from '../../../../../shared/noticed/money/took';
import { Btn, None, Slip, Word } from '../../../desk/kit/parts';
import * as A from '../../../state/actions';
import type { SlipOf } from '../slips';

const between = (t: Took): string => {
  if (!t.from || !t.to || t.days === null) return t.to ? `Finished ${dayWords(dateOf(t.to))}` : '';
  return `${dayWords(dateOf(t.from))} to ${dayWords(dateOf(t.to))}${t.loose ? ', from the first thing done in it' : ''}`;
};
/** Kept on one line inside a sentence. */
const long = (min: number): string => howLong(min).replace(/ /g, '\u00a0');
const ranOver = (t: Took): string => [
  ...((t.late ?? 0) > 0 ? [`Ended ${longWords(t.late!)} past its day.`] : []),
  ...(t.money && t.budget && t.money.v > t.budget.v ? [`Went ${money(t.money.v - t.budget.v)} over its budget.`] : []),
  ...(t.over ? [`${quote(t.over.words, 80)} took ${long(t.over.spent)}, where ${long(t.over.set)} was set.`] : []),
].join(' ');

export function TookSlip({ with: given, onClose }: SlipOf) {
  const { name, of } = given as { name: string; of: readonly Took[] };
  const go = (path: string, line?: number) => { onClose(); void (line === undefined ? A.openPath(path, { where: 'current' }) : A.openAtLine(path, line, 'current')); };
  const sum = (s: Sum) => <Word title={`Where ${s.from.title} says it`} onClick={() => go(s.from.path, s.from.line)}>{money(s.v)}</Word>;
  const has = { days: of.some((t) => t.days !== null), hours: of.some((t) => t.spent), cost: of.some((t) => t.money) };
  return (
    <Slip wide name="What the last ones like it took" onClose={onClose}>
      <div className="d-slip-in">
        <h2>What the last ones like it took</h2>
        {of.length > 0 && <p className="d-slip-say">Finished projects like {quote(name, 90)}, the last to finish first. Each figure is from its own notes.</p>}
        {!of.length ? <None title="Nothing to go by yet">Once a project like it is finished, its days, hours and money stand here.</None> : (
          <table className="d-table mo-took">
            <thead><tr><th>Project</th>{has.days && <th data-n>Start to finish</th>}{has.hours && <th data-n>Hours</th>}{has.cost && <th data-n>Money</th>}</tr></thead>
            <tbody>
              {of.map((t) => (
                <tr key={t.path}>
                  <td>
                    <Word onClick={() => go(t.path)}>{t.name}</Word>
                    <small>{between(t)}</small>
                    {ranOver(t) && <p>{ranOver(t)}</p>}
                  </td>
                  {has.days && <td data-n>{t.days === null ? <small>Not written down</small> : longWords(t.days)}{t.planned !== null && <small>{longWords(t.planned)} planned</small>}</td>}
                  {has.hours && <td data-n>{t.spent ? howLong(t.spent) : <small>Not written down</small>}</td>}
                  {has.cost && <td data-n>{t.money ? sum(t.money) : <small>Not written down</small>}{t.budget && <small>{sum(t.budget)} budget</small>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="d-slip-acts"><Btn kind="main" onClick={onClose}>Close</Btn></div>
      </div>
    </Slip>
  );
}

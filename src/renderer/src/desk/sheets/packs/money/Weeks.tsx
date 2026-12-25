// What is left each week for the next 90 days, as bars either side of nothing, with the tightest week named. Without a
// balance written it is money in against money out.

import { weeksAhead } from '../../../../../../shared/pack-sums';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import { Bars, dayShort } from '../../../kit/figures';
import { cash, dollars } from '../pw/parts';

export const WEEKS_ARE = { left: 'What is left each week', both: 'In and out each week', out: 'What goes out each week' };
export const weeksKind = (f: FinanceView) => weeksAhead(f.forecast).kind;

export function Weeks({ f, cost, value, onPick, height }: { f: FinanceView; cost?: number; value?: string; onPick(week: string): void; height?: number }) {
  const { kind, weeks } = weeksAhead(f.forecast, cost);
  const say = (n: number) => cash(n, f.currency);
  const low = weeks.find((w) => w.tightest);
  return (
    <Bars
      name={WEEKS_ARE[kind]}
      of={weeks.map((w) => ({ id: w.id, label: dayShort(w.id), n: w.n, down: w.down, yet: w.id > f.today, note: w === low && kind !== 'both' ? (kind === 'left' ? 'Tightest' : 'Most') : undefined, tone: w === low && kind === 'left' ? 'warn' : undefined }))}
      say={say}
      short={(n) => dollars(n, f.currency)}
      value={value}
      onPick={onPick}
      height={height}
    />
  );
}

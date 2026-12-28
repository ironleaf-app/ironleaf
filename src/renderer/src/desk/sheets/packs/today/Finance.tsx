// Today's line for bills to pay.

import { billsDue, moneyWords } from '../../../../../../shared/finance';
import { justPaid } from '../../../../views/modules/billRow';
import { openModule, usePartOn } from '../../../../state/modules';
import { useFinance } from '../../../../state/recordModules';
import { cap, Line } from '../../today/Line';
import { many } from '../../today/say';

export function FinanceLine() {
  const on = usePartOn('finance', 'bills');
  const { data: f } = useFinance(on);
  if (!on || !f) return null;
  const due = billsDue(f.bills, f.remindDays, f.today).filter((b) => !justPaid(b, f.today));
  if (!due.length) return null;
  const late = due.filter((b) => b.overdue).length;
  return <Line say={`${cap(many(due.length))} ${due.length === 1 ? 'bill' : 'bills'} to pay, ${moneyWords(due.reduce((s, b) => s + (b.amount ?? 0), 0), f.currency)} in all.`} more={due.map((b) => b.name).slice(0, 5).join(', ')} late={late ? `${late} late` : undefined} open={() => openModule('finance', 'calendar')} />;
}

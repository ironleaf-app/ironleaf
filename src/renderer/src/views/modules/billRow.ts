import type { Bill } from '../../../../shared/finance';
import { isJustPaid } from '../../../../shared/finance';

/** Just paid (9.2 uplift F3): paid in the last week and now due more than a week out. The row stays
 *  visible everywhere bills show: Paid plus its next day, never vanished, never payable twice. One rule in
 *  shared finance (3 Nov 2026, fourth-round G1), so the due list can never drift from the Paid row. */
export function justPaid(b: Bill, today: string): boolean {
  return isJustPaid(b, today);
}

/** Whether a bill shows its Mark-paid tick (9.5 fresh eyes, 2 Nov 2026): any bill with a coming
 *  day that isn't just paid — autopay ones too, since the person may pay one by hand before
 *  its day (or after its debit failed). The one rule the Bills page, Today and Home share. */
export function payableByHand(b: Bill, today: string): boolean {
  return b.next !== null && !justPaid(b, today);
}

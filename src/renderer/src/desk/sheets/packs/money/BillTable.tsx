// Bills as a ruled list: ticked when paid, with the day and the amount changed where they stand.

import { splitBillRow } from '../../../../../../shared/bills-table';
import { BILL_CYCLES } from '../../../../../../shared/module-records';
import { dueWords, type Bill } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { moduleChanged, openModule } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import { justPaid, payableByHand } from '../../../../views/modules/billRow';
import { billPayMenu, keepFileWith, markPaid, openBill } from '../../../../views/modules/recordActions';
import { cash, Change, type Col, Ledger, Mark, When, wrote } from '../pw/parts';

export const saveBill = (b: Bill, field: string) => (v: string) => wrote(window.nv.recmod.setField('bill', b.path, field, v));
export const stopped = (b: Bill) => /^(paused|cancelled|canceled|stopped|ended)$/i.test(b.status);

export function dueWord(b: Bill, today: string) {
  if (justPaid(b, today)) return `Paid, next ${dueWords(b.next!, today)}`;
  return b.next ? <When iso={b.next} today={today} /> : b.status;
}

/** What can be done to a bill. One that is only a line of the Bills list goes out of the list, never to the bin. */
export function billMenu(b: Bill, f: FinanceView, canEdit: boolean, after?: () => void): MenuItem[] {
  const row = splitBillRow(b.path);
  return [
    ...(canEdit && payableByHand(b, f.today) ? billPayMenu(b, f.accounts.map((a) => a.name), f.currency) : []),
    { label: 'Keep a file with it', icon: 'paperclip', disabled: !canEdit || !!row, run: () => void keepFileWith(b.path, b.name) },
    { label: row ? 'Open the Bills list' : 'Open its note', icon: 'notes', run: () => A.openPath(b.path.split('#')[0], { where: 'tab' }) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void (row ? window.nv.recmod.removeBill(b.path).then((said) => (toast(said), moduleChanged(), after?.())) : A.trashPath(b.path).then((gone) => gone && after?.())).catch(showError) },
  ];
}

export function BillTable({ f, of, brief }: { f: FinanceView; of: Bill[]; brief?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const cur = f.currency;
  return (
    <Ledger
      name={brief ? 'Bills due' : 'Bills'}
      first="Bill"
      of={of}
      id={(b) => b.path}
      title={(b) => b.name}
      say={(b) => [brief ? b.cycle : b.category, b.autopay && 'paid automatically', !brief && b.supplier, !brief && f.priceChanges.includes(b) && b.change && `${b.change.to > b.change.from ? 'up' : 'down'} from ${cash(b.change.from, cur)}${b.change.date ? ` on ${dueWords(b.change.date, f.today)}` : ''}`]}
      done={(b) => justPaid(b, f.today) || stopped(b)}
      tick={(b) => (payableByHand(b, f.today) || justPaid(b, f.today) ? <Mark on={justPaid(b, f.today)} at={b.next} name={`Mark ${b.name} paid`} disabled={!canEdit} job={() => markPaid(b)} /> : null)}
      open={(b) => openBill(b.path, b.name)}
      near={(b) => (splitBillRow(b.path) ? null : b.path)}
      menu={(b) => billMenu(b, f, canEdit)}
      cols={[
        { name: 'Due', w: 'minmax(110px, max-content)', by: (b) => b.next, cell: (b) => <Change name="Due day" kind="date" value={b.anchor ?? ''} shown={dueWord(b, f.today)} none={stopped(b) ? b.status : 'Add its day'} save={saveBill(b, 'due')} /> },
        ...(brief
          ? []
          : ([
              { name: 'How often', from: 'm', by: (b) => b.cycle, cell: (b) => <Change name="How often" value={b.cycle} of={BILL_CYCLES} save={saveBill(b, 'cycle')} /> },
              { name: 'Paid from', from: 'l', by: (b) => b.account, under: 'from', cell: (b) => <Change name="Paid from" value={b.account ?? ''} of={f.accounts.length ? ['', ...f.accounts.map((a) => a.name)] : undefined} own save={saveBill(b, 'account')} /> },
              { name: 'A month', n: true, from: 'l', under: false, by: (b) => b.monthly, sum: cash(f.committed, cur), cell: (b) => (b.monthly !== null && b.cycle !== 'Monthly' ? cash(b.monthly, cur) : '') },
            ] satisfies Col<Bill>[])),
        { name: 'Amount', n: true, by: (b) => b.amount, sum: brief ? cash(of.filter((b) => !justPaid(b, f.today)).reduce((s, b) => s + (b.amount ?? 0), 0), cur) : '', cell: (b) => <Change name="Amount" kind="number" value={b.amount === null ? '' : String(b.amount)} shown={cash(b.amount, cur)} save={saveBill(b, 'amount')} /> },
      ]}
      foot={of.length > 1 && 'In all'}
    />
  );
}

export const allBills = () => openModule('finance', 'bills');

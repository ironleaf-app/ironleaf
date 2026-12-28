// Money: the bills due, what they come to, and where the rest goes. Its parts are in money/.

import { partOn } from '../../../../../shared/life-modules';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { useModules } from '../../../state/modules';
import { useFinance } from '../../../state/recordModules';
import { useApp } from '../../../state/store';
import { addAccount, addBill, addBudget, addFromFiles, addPayment, financeOptions } from '../../../views/modules/recordActions';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { Accounts } from './money/Accounts';
import { Ahead } from './money/Ahead';
import { BankImportHost, importBankCsv } from './money/BankImport';
import { BillPage } from './money/Bill';
import { Bills, type Way } from './money/Bills';
import { Month } from './money/Month';
import { CategoryPage, Spending } from './money/Spending';
import { Gone, place } from './pw/parts';
import { useAi } from '../../../state/ai';

/** Every part a tab can be at, and the one of the row it stands under. */
const UNDER: Record<string, string> = { overview: 'overview', bills: 'bills', calendar: 'bills', 'bills-table': 'bills', spending: 'spending', budgets: 'spending', receipts: 'spending', lookahead: 'lookahead', accounts: 'accounts' };

export const FinancePack = (p: SheetProps) => <><Money {...p} /><BankImportHost /></>;

function Money({ tab }: SheetProps) {
  const { data: f, error, refreshing } = useFinance();
  const canEdit = useApp((s) => s.canEdit);
  const modules = useModules();
  const at = place(tab);
  const ai = useAi();
  const on = (part: string) => partOn(modules, 'finance', part);
  const parts = [{ id: 'overview', label: 'This month' }, on('bills') && { id: 'bills', label: 'Bills', count: f?.bills.length || undefined }, on('spending') && { id: 'spending', label: 'Spending' }, on('bills') && { id: 'lookahead', label: 'Next 90 days' }, on('accounts') && { id: 'accounts', label: 'Accounts', count: f?.accounts.length || undefined }].filter((x) => !!x);
  const here = parts.some((x) => x.id === UNDER[at.part]) ? UNDER[at.part] : 'overview';
  if (!f) return <PackSheet tab={tab} parts={at.kind && !UNDER[at.kind] ? [] : parts} here={here}>{error ? <None title="Money couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;

  const bill = at.kind === 'bill' ? f.bills.find((b) => b.path === at.key || b.rowPath === at.key) : undefined;
  if (bill) return <BillPage key={bill.path} tab={tab} b={bill} f={f} />;
  if (at.kind === 'bill') return <Gone tab={tab} opening={refreshing} all="All bills" from="bills" />;
  if (at.kind === 'spending' && on('spending')) return <CategoryPage key={at.key} tab={tab} name={at.key} f={f} />;

  const menu = (): MenuItem[] => [
    { label: 'New bill', icon: 'receipt', disabled: !canEdit, run: () => addBill(f) },
    { label: 'Add a payment', icon: 'wallet', disabled: !canEdit, run: () => addPayment(f) },
    { label: 'Set a budget', icon: 'target', disabled: !canEdit, run: () => addBudget(f) },
    { label: 'Add an account', icon: 'bank', disabled: !canEdit, run: () => void addAccount() },
    { label: 'Import your bank’s CSV', icon: 'upload', disabled: !canEdit, run: () => void importBankCsv(f) },
    { separator: true },
    { label: 'Currency, pay and reminders', icon: 'settings', disabled: !canEdit, run: () => financeOptions(f.currency, f.remindDays, f.income) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(f.folder) },
  ];
  const empty = !f.bills.length && !f.accounts.length && !f.budgets.length && !f.spending.length;
  if (empty && here === 'overview')
    return (
      <PackSheet tab={tab} parts={parts} menu={menu}>
        <PackStart
          id="finance"
          title="Your bills, your spending and your budgets, in one place."
          line="What is due comes to Today, each month’s spending is added up by category, and the next 90 days are worked out ahead."
          starters={[
            { title: 'Add a bill or subscription', line: 'What it costs, how often, and the next day it is due.', run: () => addBill(f) },
            ...(on('spending') ? [{ title: 'Import your bank’s CSV', line: 'Each month’s payments, sorted by category.', run: () => void importBankCsv(f) }] : []),
            ...(on('accounts') ? [{ title: 'Add an account', line: 'Where the bills come out of, and what is in it.', run: () => void addAccount() }] : []),
            ...(ai ? [{ title: 'Add from a file', line: 'A statement or a receipt, read into bills for you.', run: () => void addFromFiles('Money', f.folder, moneyAsk) }] : []),
          ]}
        />
      </PackSheet>
    );
  const [name, add] = here === 'spending' ? ['Add a payment', () => addPayment(f)] : here === 'accounts' ? ['Add an account', () => void addAccount()] : ['New bill', () => addBill(f)];
  const frame = { tab, here, parts, menu, acts: canEdit && <Btn kind="main" onClick={add}>{name}</Btn> };
  if (here === 'bills') return <Bills frame={frame} f={f} way={at.part as Way} />;
  if (here === 'spending') return <Spending frame={frame} f={f} receipts={at.part === 'receipts'} />;
  if (here === 'lookahead') return <Ahead frame={frame} f={f} week={at.key} />;
  if (here === 'accounts') return <Accounts frame={frame} f={f} />;
  return <Month frame={frame} f={f} />;
}

const moneyAsk = 'add each bill, subscription and repayment in them to Money (amount, how often, the next due day, category, autopay), and the month\'s spending when it is a statement.';

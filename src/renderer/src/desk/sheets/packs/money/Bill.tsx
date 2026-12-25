// One bill: when it is due and what it costs, changed where it stands, then its prices and what is written about it.

import { billNameKey, splitBillRow } from '../../../../../../shared/bills-table';
import { BILL_CATEGORIES, BILL_CYCLES } from '../../../../../../shared/module-records';
import { dueWords, type Bill } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import type { Vendor } from '../../../../../../shared/work-vendors';
import * as A from '../../../../state/actions';
import { openModule, useModuleOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { useWork } from '../../../../state/workModules';
import type { TabState } from '../../../../state/workspace';
import { payableByHand } from '../../../../views/modules/billRow';
import { markPaid } from '../../../../views/modules/recordActions';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Part, Switch } from '../../../kit/parts';
import { TwoVersions } from '../pw/Lists';
import { cash, Change, day, Leads, Ledger, WriteAbout } from '../pw/parts';
import { allBills, billMenu, dueWord, saveBill, stopped } from './BillTable';

const VERSION = { kind: 'Kind', amount: 'Amount', cycle: 'How often', due: 'Due', category: 'Category', account: 'Account', project: 'Project', autopay: 'Paid automatically', status: 'Status', paid: 'Last paid', note: 'Its note' };

function says(b: Bill, f: FinanceView): string {
  const often: Record<string, string> = { Weekly: 'every week', Fortnightly: 'every fortnight', Monthly: 'every month', Quarterly: 'every three months', 'Half-yearly': 'every six months', Yearly: 'every year', Once: 'once' };
  const cost = b.amount === null ? 'No amount yet' : `${cash(b.amount, f.currency)} ${often[b.cycle] ?? b.cycle.toLowerCase()}`;
  if (stopped(b)) return `${cost}. ${b.status}.`;
  if (!b.next) return `${cost}. ${b.paid ? 'Paid.' : 'It has no due day yet.'}`;
  return `${cost}. ${b.overdue ? `It was due on ${day(b.next, f.today)}` : `Next due ${day(b.next, f.today)}`}${b.autopay ? ', paid automatically' : ''}.`;
}

export function BillPage({ tab, b, f }: { tab: TabState; b: Bill; f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const vendorsOn = useModuleOn('vendors');
  const { data: vendors } = useWork<{ vendors: Vendor[] }>('vendors', 'model', [], vendorsOn);
  const projects = useApp((s) => s.notes).filter((n) => A.projectPathByName(n.title) === n.path).map((n) => n.title);
  const conflict = f.billsConflicts?.find((x) => billNameKey(x.name) === billNameKey(b.name));
  const kept = vendors?.vendors ?? [];
  const project = A.projectPathByName(b.project);
  const row = !!splitBillRow(b.path);
  const change = (name: string, field: string, value: string, of?: readonly string[], none?: string) => <Change name={name} value={value} of={of} own={field !== 'cycle'} none={none} save={saveBill(b, field)} />;
  return (
    <PackSheet
      tab={tab}
      record={{ title: b.name, from: 'bills', path: b.path }}
      lede={says(b, f)}
      acts={canEdit && payableByHand(b, f.today) && <Btn kind="main" onClick={() => markPaid(b)}>Mark paid</Btn>}
      menu={() => (row ? billMenu(b, f, canEdit, allBills) : billMenu(b, f, canEdit).slice(0, -3))}
    >
      {conflict && <TwoVersions conflict={conflict} labels={VERSION} keep={(i) => window.nv.recmod.billsResolveConflict(conflict.name, i)} />}
      <div className="d-spread pw-two">
        <Part name="The bill">
          <Facts
            of={[
              ['Due', <Change key="d" name="Due day" kind="date" value={b.anchor ?? ''} shown={dueWord(b, f.today)} none="Add its day" save={saveBill(b, 'due')} />],
              ['Amount', <Change key="a" name="Amount" kind="number" value={b.amount === null ? '' : String(b.amount)} shown={cash(b.amount, f.currency)} save={saveBill(b, 'amount')} />],
              ['How often', change('How often', 'cycle', b.cycle, BILL_CYCLES)],
              ['Paid from', change('Paid from', 'account', b.account ?? '', f.accounts.length ? ['', ...f.accounts.map((a) => a.name)] : undefined)],
              ['Category', <Change key="c" name="Category" value={b.category} of={['', ...BILL_CATEGORIES]} save={saveBill(b, 'category')} />],
              (vendorsOn || !!b.supplier) && ['Supplier', <Leads key="s" name="Supplier" value={b.supplier ?? ''} of={['', ...kept.map((v) => v.name)]} own to={vendorsOn ? () => openModule('vendors', `vendor:${encodeURIComponent(kept.find((v) => v.name.toLowerCase() === b.supplier?.toLowerCase())?.path || b.supplier!)}`) : undefined} save={saveBill(b, 'supplier')} />],
              ['Project', <Leads key="p" name="Project" value={b.project ?? ''} of={['', ...projects]} own to={project ? (e) => A.openPath(project, { where: A.whereOf(e) }) : undefined} save={saveBill(b, 'project')} />],
              ['Paid automatically', <Switch key="x" name="Paid automatically" on={b.autopay} disabled={!canEdit} onChange={(on) => void saveBill(b, 'autopay')(on ? 'Yes' : 'No')} />],
              ['Last paid', b.paid && day(b.paid, f.today)],
            ]}
          />
        </Part>
        <div>
          <Part name="What it has cost">
            {b.history.length ? <Ledger name="Prices" first="From" of={b.history.map((h, i) => ({ ...h, i }))} id={(h) => String(h.i)} title={(h) => (h.date ? dueWords(h.date, f.today) : 'No day')} say={(h) => h.note} cols={[{ name: 'Amount', n: true, cell: (h) => cash(h.amount, f.currency) }]} /> : <p className="d-said">Its price hasn’t changed since it was added.</p>}
          </Part>
          {row && <Part name="Notes"><WriteAbout name={b.name} save={(words) => window.nv.recmod.billNote(b.path, words).then((rel) => A.openPath(rel, { where: 'current' }))} /></Part>}
        </div>
      </div>
    </PackSheet>
  );
}

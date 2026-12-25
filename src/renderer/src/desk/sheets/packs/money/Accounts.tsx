// The accounts bills come out of, and what was in each when last written.

import { ACCOUNT_KINDS } from '../../../../../../shared/module-records';
import { dueWords, type Account } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { None, Part } from '../../../kit/parts';
import { cash, Change, Ledger, wrote } from '../pw/parts';

const save = (a: Account, field: string) => (v: string) => wrote(window.nv.recmod.setField('account', a.path, field, v));

export function AccountsSay({ f }: { f: FinanceView }) {
  const { startingBalance: have, debtTotal: owe } = f.forecast;
  if (have === null && owe === null) return <>Where your bills are paid from.</>;
  return <>{have !== null ? `${cash(have, f.currency)} to spend` : 'No balance to spend from is written'}{owe ? `, and ${cash(owe, f.currency)} owed on cards and loans` : ''}.</>;
}

export function Accounts({ f }: { f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!f.accounts.length) return <None title="No accounts yet.">With a balance written, the next 90 days can say what is left each week. Account numbers go in Locked, never in the note.</None>;
  return (
    <Part name="Accounts" count={f.accounts.length}>
      <Ledger
        name="Accounts"
        first="Account"
        of={f.accounts}
        id={(a) => a.path}
        title={(a) => a.name}
        say={(a) => (a.number ? (/secret:/.test(a.number) ? 'Number kept in Locked' : <span className="d-late">Its number is written in the note</span>) : undefined)}
        open={(a, e) => A.openPath(a.path, { where: A.whereOf(e) })}
        menu={(a) => [
          { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
          { separator: true },
          { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(a.path).catch(showError) },
        ]}
        cols={[
          { name: 'Bank', wide: true, cell: (a) => <Change name="Bank" value={a.institution} save={save(a, 'institution')} /> },
          { name: 'Kind', cell: (a) => <Change name="Kind" value={a.type} of={ACCOUNT_KINDS} save={save(a, 'account_type')} /> },
          { name: 'Whose', wide: true, cell: (a) => <Change name="Whose" value={a.holder} save={save(a, 'holder')} /> },
          { name: 'As at', wide: true, cell: (a) => <Change name="As at" kind="date" value={a.asOf ?? ''} shown={a.asOf && dueWords(a.asOf, f.today)} save={save(a, 'as_of')} /> },
          { name: 'Balance', n: true, cell: (a) => <Change name="Balance" kind="number" value={a.balance === null ? '' : String(a.balance)} shown={cash(a.balance, f.currency)} save={save(a, 'balance')} /> },
        ]}
      />
    </Part>
  );
}

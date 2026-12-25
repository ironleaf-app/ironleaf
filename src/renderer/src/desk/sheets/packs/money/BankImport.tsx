// A bank's CSV: picked, read, and shown to be checked before anything is added.

import { useState, useSyncExternalStore } from 'react';
import { SPEND_CATEGORIES } from '../../../../../../shared/module-records';
import { dueWords, type ImportPlan } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import { plural } from '../../../../../../shared/words';
import { useLeaving } from '../../../../lib/useLeaving';
import { moduleChanged } from '../../../../state/modules';
import { showError, toast } from '../../../../state/store';
import { Btn, Field, Slip, Tick } from '../../../kit/parts';
import { cash, Ledger } from '../pw/parts';

type Review = { name: string; plan: ImportPlan; f: FinanceView };
let review: Review | null = null;
const listeners = new Set<() => void>();
const show = (r: Review | null) => {
  review = r;
  listeners.forEach((fn) => fn());
};
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export async function importBankCsv(f: FinanceView): Promise<void> {
  try {
    const file = await window.nv.recmod.pickCsv();
    if (file) show({ name: file.name, plan: await window.nv.recmod.importPlan(file.text), f });
  } catch (err) {
    showError(err);
  }
}

export function BankImportHost() {
  const held = useLeaving(useSyncExternalStore(listen, () => review), 160);
  if (!held.value) return null;
  return <BankSlip key={held.value.name} r={held.value} open={!held.leaving} />;
}

/** A set with one thing put in or taken out. */
const flip = <T,>(of: Set<T>, x: T) => new Set(of.has(x) ? [...of].filter((y) => y !== x) : [...of, x]);

function BankSlip({ r: { name, plan, f }, open }: { r: Review; open: boolean }) {
  const [cats, setCats] = useState(() => plan.rows.map((x) => x.category));
  const [skip, setSkip] = useState(() => new Set(plan.rows.flatMap((x, i) => (x.duplicate ? [i] : []))));
  const [prices, setPrices] = useState(() => new Set(plan.priceChanges.map((p) => p.bill)));
  const [bills, setBills] = useState(() => new Set<number>());
  const [names, setNames] = useState(() => plan.newBills.map((b) => b.name));
  // A bank's file is one account's, and which one is for the person to say.
  const [account, setAccount] = useState(f.accounts.length === 1 ? f.accounts[0].name : '');
  const [busy, setBusy] = useState(false);
  const rows = plan.rows.map((x, i) => ({ ...x, i }));
  const taken = rows.filter((x) => !skip.has(x.i));
  const money = (n: number) => cash(Math.round(n * 100) / 100, f.currency);
  const billName = (path: string) => f.bills.find((b) => b.path === path)?.name ?? '';
  const repeats = rows.filter((x) => x.duplicate).length;
  const close = () => open && !busy && show(null);
  const add = async () => {
    setBusy(true);
    try {
      const words = await window.nv.recmod.importApply({
        rows: taken.map((x) => ({ date: x.date, what: x.what, amount: x.amount, category: cats[x.i] || 'Other' })),
        account,
        paid: plan.paid.filter((p) => taken.some((x) => x.bill === p.bill)),
        prices: plan.priceChanges.filter((p) => prices.has(p.bill)).map((p) => ({ bill: p.bill, to: p.to, date: p.date })),
        bills: plan.newBills.flatMap((b, i) => (bills.has(i) ? [{ name: names[i] || b.name, amount: b.amount, cycle: b.cycle, due: b.next, category: b.category, account: account || undefined }] : [])),
      });
      show(null);
      moduleChanged();
      toast(words);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Slip open={open} wide name={`Import ${name}`} onClose={close}>
      <div className="d-slip-in">
        <h2>Import {name}</h2>
        <p className="d-slip-say">
          {plan.problem || `${plural(rows.length, 'payment')} from ${dueWords(rows[0]?.date ?? f.today, f.today)} to ${dueWords(rows[rows.length - 1]?.date ?? f.today, f.today)}.${plan.moneyIn ? ` ${plan.moneyIn} coming in, like pay, left out.` : ''}${repeats ? ` ${repeats} you already have, left out.` : ''}${plan.remembered ? '' : ' Its columns are remembered for next time.'}`}
        </p>
        {!plan.problem && (
          <>
            <Field name="From the account">
              <select className="d-box pw-short" value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="">Not said</option>
                {f.accounts.map((a) => <option key={a.path} value={a.name}>{a.name}</option>)}
              </select>
            </Field>
            {plan.paid.length > 0 && <p className="d-said">These pay {plan.paid.map((p) => billName(p.bill)).join(', ')}, which will be marked paid.</p>}
            {plan.priceChanges.map((p) => <div key={p.bill} className="pw-line"><Tick on={prices.has(p.bill)} name={`Change the price of ${p.name}`} onChange={() => setPrices((s) => flip(s, p.bill))} /><p className="d-said">{p.name} went {p.to > p.from ? 'up' : 'down'} from {money(p.from)} to {money(p.to)}. Change the bill to match.</p></div>)}
            {plan.newBills.map((b, i) => (
              <div key={i} className="pw-line">
                <Tick on={bills.has(i)} name={`Add ${names[i]} as a bill`} onChange={() => setBills((s) => flip(s, i))} />
                <p className="d-said">Add <input className="d-inplace pw-in" value={names[i]} aria-label="The bill’s name" onChange={(e) => setNames((x) => x.map((y, j) => (j === i ? e.target.value : y)))} /> as a bill: {money(b.amount)}, {b.why.toLowerCase()}.</p>
              </div>
            ))}
            <Ledger
              name="Payments"
              first="What"
              of={rows}
              id={(x) => String(x.i)}
              title={(x) => x.what}
              say={(x) => (x.duplicate ? 'You already have it' : x.bill && `Pays ${billName(x.bill)}`)}
              tick={(x) => <Tick on={!skip.has(x.i)} name={`Add ${x.what}`} onChange={() => setSkip((s) => flip(s, x.i))} />}
              cols={[
                { name: 'Day', cell: (x) => dueWords(x.date, f.today) },
                { name: 'Category', cell: (x) => <select className="d-pick" value={cats[x.i]} aria-label={`Category of ${x.what}`} onChange={(e) => setCats((c) => c.map((y, j) => (j === x.i ? e.target.value : y)))}>{[...new Set([cats[x.i], ...SPEND_CATEGORIES])].map((c) => <option key={c} value={c}>{c}</option>)}</select> },
                { name: 'Amount', n: true, cell: (x) => money(x.amount) },
              ]}
            />
          </>
        )}
        <div className="d-slip-acts pw-foot">
          {!plan.problem && <p className="d-said">{money(taken.reduce((s, x) => s + x.amount, 0))} in all.</p>}
          <Btn disabled={busy} onClick={close}>{plan.problem ? 'Close' : 'Cancel'}</Btn>
          {!plan.problem && <Btn kind="main" disabled={busy || (!taken.length && !prices.size && !bills.size)} onClick={() => void add()}>{busy ? 'Adding…' : `Add ${plural(taken.length, 'payment')}`}</Btn>}
        </div>
      </div>
    </Slip>
  );
}

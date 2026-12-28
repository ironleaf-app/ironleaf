// Suppliers opens on what needs you and what each costs a year, with everyone you buy from under it.

import { dueWords } from '../../../../../../shared/finance';
import { VENDOR_CATEGORIES } from '../../../../../../shared/work-modules';
import type { Attention, Vendor } from '../../../../../../shared/work-vendors';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { openBill } from '../../../../views/modules/recordActions';
import { Life, LifeDays, lifeOver, Lines } from '../../../kit/figures';
import { Btn, Part } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { Change, dollars, Ledger } from '../pw/parts';
import { addQuote, addVendor, extendQuote, openOne, setField, type View } from './act';
import { billsOf, costs, live, type On, theirs, wanted } from './sums';
import { contractTone, orderName } from './tables';

export { type On, wanted } from './sums';

/** What needs you, each with the one press that settles it, beside what each supplier costs. */
export function Now({ m, on }: { m: View; on: On }) {
  const canEdit = useApp((s) => s.canEdit);
  const want = wanted(m, on.contracts);
  const paid = m.vendors.map((v) => ({ v, ...costs(v, m, on) })).filter((x) => x.year > 0).sort((a, b) => b.year - a.year);
  const act = (a: Attention) => {
    const q = a.kind === 'quote' && m.quotes.find((x) => x.path === a.path);
    return q ? <Btn onClick={() => extendQuote(q)}>Give it a new day</Btn> : a.kind === 'order' ? <Btn onClick={() => void setField('order', a.path, 'status', 'Delivered')}>Mark delivered</Btn> : <Btn onClick={() => openOne(a.kind, a.path)}>Open it</Btn>;
  };
  if (!want.length && !paid.length) return null;
  return (
    <div className="d-spread ps-two" data-lead>
      {want.length > 0 && (
        <Part name="Needs you" count={want.length}>
          <Ledger
            name="Needs you"
            first="What it is"
            of={want}
            id={(a) => a.key}
            title={(a) => a.words}
            say={(a) => a.sub.replaceAll(' · ', ', ').replace(/\bApproved\b/, 'Ordered')}
            near={(a) => a.path}
            open={(a) => openOne(a.kind, a.path)}
            cols={canEdit ? [{ name: 'Settle it', w: 'max-content', cell: act }] : []}
          />
        </Part>
      )}
      {paid.length > 0 && (
        <Part name="What they cost a year" acts={<span className="d-count">{dollars(paid.reduce((n, x) => n + x.year, 0), m.currency)} in all</span>}>
          <Lines name="What each costs a year" of={paid.slice(0, 8).map(({ v, year, bills, contracts }) => ({ id: v.path || v.name, name: v.name, n: year, say: dollars(year, m.currency), title: [bills && `${dollars(bills, m.currency)} in bills`, contracts && `${dollars(contracts, m.currency)} under contract`].filter(Boolean).join(', ') }))} onPick={(key) => openOne('vendor', key)} />
        </Part>
      )}
    </div>
  );
}

/** The days orders are due, on a line. Dragged to another day, or changed in the list. */
export function Arrivals({ m }: { m: View }) {
  const canEdit = useApp((s) => s.canEdit);
  const coming = m.orders.filter((o) => o.open && o.delivery && !['Delivered', 'Invoiced'].includes(o.status));
  if (coming.length < 2) return null;
  return (
    <Part name="The days they arrive">
      <DayLine name="The days orders arrive" today={m.today} of={coming.map((o) => ({ id: o.path, iso: o.delivery!, name: o.vendor || orderName(o), is: o.late ? 'late' : 'next' }))} onOpen={(path) => openOne('order', path)} onMove={canEdit ? (path, day) => void setField('order', path, 'delivery', day) : undefined} />
    </Part>
  );
}

interface Ahead {
  kind: 'quote' | 'order' | 'contract' | 'bill';
  path: string;
  day: string;
  words: string;
  late?: boolean;
}
/** The days that matter with them, the late first: a quote lapsing, an order arriving, a contract's notice and end, a
 *  bill. */
function daysWith(v: Vendor, m: View, on: On): Ahead[] {
  const quotes = theirs(v, m.quotes).filter((q) => q.validUntil && (q.open || (q.state === 'Lapsed' && /^Re(ceived|quested)$/.test(q.status))));
  const orders = theirs(v, m.orders).filter((o) => o.open && o.delivery && !['Delivered', 'Invoiced'].includes(o.status));
  const all: Ahead[] = [
    ...quotes.map((q): Ahead => ({ kind: 'quote', path: q.path, day: q.validUntil!, words: q.state === 'Lapsed' ? 'Quote lapsed' : 'Quote lapses', late: q.state === 'Lapsed' })),
    ...orders.map((o): Ahead => ({ kind: 'order', path: o.path, day: o.delivery!, words: o.late ? 'Order was due' : 'Order arrives', late: o.late })),
    ...live(v, m, on).flatMap((c): Ahead[] => [...(c.noticeBy && c.noticeBy >= m.today ? [{ kind: 'contract' as const, path: c.path, day: c.noticeBy, words: 'Give notice by' }] : []), ...(c.ends ? [{ kind: 'contract' as const, path: c.path, day: c.ends, words: c.renewal === 'Auto-renews' ? 'Renews' : 'Ends' }] : [])]),
    ...billsOf(v, on).flatMap((b): Ahead[] => (b.next ? [{ kind: 'bill', path: b.path, day: b.next, words: b.overdue ? 'Bill was due' : 'Bill due', late: b.overdue }] : [])),
  ];
  return all.sort((a, b) => Number(!!b.late) - Number(!!a.late) || a.day.localeCompare(b.day));
}
/** Those days on a line, for the supplier's own page. */
export function DaysWith({ v, m, on }: { v: Vendor; m: View; on: On }) {
  const all = daysWith(v, m, on).map((x) => ({ ...x, id: `${x.path} ${x.words}` }));
  if (all.length < 2) return null;
  return (
    <DayLine
      name={`The days ahead with ${v.name}`}
      today={m.today}
      of={all.map((x) => ({ id: x.id, iso: x.day, name: x.words, is: x.late ? 'late' : 'next' }))}
      onOpen={(id) => {
        const x = all.find((y) => y.id === id)!;
        if (x.kind === 'bill') openBill(x.path);
        else openOne(x.kind, x.path);
      }}
    />
  );
}

export function SupplierTable({ m, of, on }: { m: View; of: readonly Vendor[]; on: On }) {
  const canEdit = useApp((s) => s.canEdit);
  const soonest = (v: Vendor) => live(v, m, on).toSorted((a, b) => (a.ends ?? '9').localeCompare(b.ends ?? '9'))[0];
  const over = lifeOver(of.map(soonest).filter((c) => !!c).map((c) => ({ from: c.starts, to: c.ends })), m.today);
  const any = of.some((v) => soonest(v));
  return (
    <Ledger
      name="Suppliers"
      first="Supplier"
      of={of}
      id={(v) => v.path || v.name}
      title={(v) => v.name}
      near={(v) => v.path}
      say={(v) => (v.path ? [v.contact, v.status !== 'Active' && v.status].filter(Boolean).join(', ') : 'Named on a quote, not added yet')}
      open={(v) => openOne('vendor', v.path || v.name)}
      menu={(v) => [
        { label: 'New quote', icon: 'tag', disabled: !canEdit, run: () => addQuote(m, { vendor: v.name }) },
        ...(v.path
          ? [
              { label: 'Open their note', icon: 'notes' as const, run: () => A.openPath(v.path, { where: 'tab' }) },
              { separator: true as const },
              { label: 'Delete', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => void A.trashPath(v.path) },
            ]
          : [{ label: 'Add them as a supplier', icon: 'plus' as const, disabled: !canEdit, run: () => addVendor({ name: v.name }) }]),
      ]}
      cols={[
        { name: 'What for', from: 'm', w: 'minmax(92px, max-content)', by: (v) => v.category, cell: (v) => (v.path ? <Change name="What for" value={v.category === 'Other' ? '' : v.category} of={VENDOR_CATEGORIES} save={(x) => setField('vendor', v.path, 'category', x)} /> : '') },
        ...(any ? [{ name: 'Their contract', head: <LifeDays today={m.today} over={over} />, from: 'l' as const, w: 'minmax(220px, 1.7fr)', under: false as const, cell: (v: Vendor) => { const c = soonest(v); return c && <Life from={c.starts} to={c.ends} mark={c.noticeBy} today={m.today} over={over} tone={contractTone(c)} name={`Runs${c.starts ? ` from ${dueWords(c.starts, m.today)}` : ''}${c.ends ? ` to ${dueWords(c.ends, m.today)}` : ''}${c.noticeBy ? `, notice by ${dueWords(c.noticeBy, m.today)}` : ''}`} />; } }] : []),
        { name: 'What is next', w: 'minmax(120px, max-content)', by: (v) => daysWith(v, m, on)[0]?.day, cell: (v) => { const n = daysWith(v, m, on)[0]; return n && <span className={n.late ? 'd-late' : undefined}>{n.words} {dueWords(n.day, m.today)}</span>; } },
        { name: 'A year', n: true, by: (v) => costs(v, m, on).year || null, cell: (v) => { const { year } = costs(v, m, on); return year ? dollars(year, m.currency) : v.acceptedValue ? `${v.acceptedValueWords} accepted` : v.openValue ? `${v.openValueWords} quoted` : ''; } },
      ]}
    />
  );
}

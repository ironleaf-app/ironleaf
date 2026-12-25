// Quotes side by side: the lowest marked, item by item, and one press to accept.

import { useMemo, useState } from 'react';
import { dueWords } from '../../../../../../shared/finance';
import { compareQuotes, type Quote } from '../../../../../../shared/work-vendors';
import { useApp } from '../../../../state/store';
import { Lines, State } from '../../../kit/figures';
import { Btn, Part, Pick } from '../../../kit/parts';
import { cash } from '../pw/parts';
import { acceptQuote, openOne, type View } from './act';
import { quoteTone } from './tables';

const ANY = 'Any quotes';

export function Compare({ m }: { m: View }) {
  const canEdit = useApp((s) => s.canEdit);
  const byProject = useMemo(() => {
    const out = new Map<string, Quote[]>();
    for (const q of m.quotes) if (q.project) out.set(q.project, [...(out.get(q.project) ?? []), q]);
    const open = (l: Quote[]) => l.filter((q) => q.open).length;
    return [...out].filter(([, l]) => l.length > 1).sort((a, b) => open(b[1]) - open(a[1]) || a[0].localeCompare(b[0]));
  }, [m.quotes]);
  const [project, setProject] = useState(byProject[0]?.[0] ?? ANY);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const pool = byProject.find(([p]) => p === project)?.[1] ?? m.quotes;
  const live = pool.filter((q) => (picked ? picked.has(q.path) : q.open || q.state === 'Accepted'));
  const shown = live.length > 1 || picked ? live : pool.slice(0, 3);
  if (m.quotes.length < 2) return null;
  const c = compareQuotes(shown);
  const row = (name: string, cell: (q: Quote, i: number) => React.ReactNode) => <tr key={name}><td>{name}</td>{c.quotes.map((q, i) => <td key={q.path}>{cell(q, i)}</td>)}</tr>;
  return (
    <Part
      name="Side by side"
      acts={
        <>
          <Pick name="Which project" menu={() => [...byProject.map(([p]) => p), ANY].map((p) => ({ label: p, checked: p === project, run: () => (setProject(p), setPicked(null)) }))}>{project}</Pick>
          <Pick name="Which quotes" menu={() => pool.map((q) => ({ label: project === ANY && q.project ? `${q.vendor || q.name}, ${q.project}` : q.vendor || q.name, checked: shown.includes(q), run: () => setPicked(new Set(shown.includes(q) ? shown.flatMap((x) => (x === q ? [] : [x.path])) : [...shown.map((x) => x.path), q.path])) }))}>{shown.length} of {pool.length} quotes</Pick>
        </>
      }
    >
      {shown.length < 2 ? (
        <p className="d-said">Choose two or more quotes to see them side by side.</p>
      ) : (
        <>
          <Lines name="What each comes to" of={c.quotes.filter((q) => q.amount !== null).map((q) => ({ id: q.path, name: q.vendor || q.name, n: q.amount!, say: `${cash(q.amount, q.currency)}${c.cheapest === q.path ? ', the lowest' : c.over[q.path] ? `, ${cash(c.over[q.path], q.currency)} more` : ''}`, tone: c.cheapest === q.path ? 'ok' as const : undefined }))} onPick={(path) => openOne('quote', path)} />
          <div className="d-table-box">
          <table className="d-table pw-ledger pw-compare" aria-label="Quotes side by side">
            <thead><tr><th />{c.quotes.map((q) => <th key={q.path}><button type="button" className="pw-open" onClick={() => openOne('quote', q.path)}>{q.vendor || q.name}</button></th>)}</tr></thead>
            <tbody>
              {row('Good until', (q) => q.validUntil && dueWords(q.validUntil, m.today))}
              {row('Where it stands', (q) => <State of={quoteTone(q) ?? 'none'}>{q.state}</State>)}
              {c.rows.map((r) => row(r.item, (q, i) => { const x = r.cells[i]; return x ? <>{cash(x.total, q.currency)}{x.qty !== null && x.unit !== null && <small>{x.qty} at {cash(x.unit, q.currency)}</small>}</> : <span className="d-said">Not listed</span>; }))}
              {row('', (q) => q.state !== 'Accepted' && <Btn disabled={!canEdit} onClick={() => void acceptQuote(q)}>Accept this one</Btn>)}
            </tbody>
          </table>
          </div>
        </>
      )}
    </Part>
  );
}

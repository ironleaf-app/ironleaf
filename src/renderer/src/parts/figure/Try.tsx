// What's new: one made-up table, shown as whatever is pressed. The words under it never change.

import { useEffect, useRef, useState } from 'react';
import { PickOne } from '../../desk/kit/parts';
import { figureKind, waysToShow, type FigureKind } from '../../../../shared/figure';

const TABLE = '| Work | Start | End | Who |\n| --- | --- | --- | --- |\n| Survey | 1 Feb 2027 | 12 Feb 2027 | Priya |\n| Order the parts | 8 Feb 2027 | 5 Mar 2027 | Tom |\n| Fit the first two | 8 Mar 2027 | 26 Mar 2027 | Priya |\n| Fit the rest | 29 Mar 2027 | 30 Apr 2027 | Sam |\n| Old one off | 7 May 2027 |  | Tom |';
const WAYS = waysToShow(TABLE).slice(0, 4);

export function DrawTry() {
  const [kind, setKind] = useState<FigureKind>(WAYS[0]);
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fig = document.createElement('figure');
    fig.className = 'x-fig';
    at.current!.replaceChildren(fig);
    void import('./live').then((m) => m.live(fig, TABLE, kind));
  }, [kind]);
  return (
    <div className="x-fig-try">
      <PickOne name="Show the table as" value={kind} onChange={setKind} of={WAYS.map((id) => ({ id, label: figureKind(id).name }))} />
      <div ref={at} />
      <pre className="x-make-plain">{TABLE.split('\n').filter((_, i) => i !== 1).map((l) => l.slice(2, -2).split(' | ').map((c, i) => c.trim().padEnd([20, 14, 14, 6][i])).join('').trimEnd()).join('\n')}</pre>
    </div>
  );
}

// What was done to the house or the cars, wherever it was written: a ticked task, a day's note, a receipt, their own
// records. Each opens where it is said, and "Again" puts it on the list with the part that was used.

import { useState } from 'react';
import type { DiaryLine, DiaryOf } from '../../../../../shared/noticed/money/diary';
import { midDay, plainDay } from '../../../../../shared/noticed/say';
import { agoSaid } from '../../../../../shared/rewind';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { useReading } from '../../kit/reading';
import { Part, Word } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import { addFor } from '../today/add';
import { Ledger } from './ledger';

export function Diary({ of, today }: { of: DiaryOf; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const [added, setAdded] = useState<readonly string[]>([]);
  const lines = useReading(of, [revision], () => window.nv.noticed.ask<DiaryLine[]>('diary', of));
  if (!lines?.length) return null;
  const cars = new Set(lines.map((x) => x.car).filter(Boolean)).size > 1;
  const again = (x: DiaryLine) => {
    setAdded((had) => [...had, x.id]);
    void addFor(`${x.again}${x.part && !x.again.includes(x.part) ? `, ${x.part}` : ''}`, x.next && x.next > today ? x.next : null, today).then((did) => did || setAdded((had) => had.filter((id) => id !== x.id)));
  };
  const byNow = (x: DiaryLine) => !!x.every && x.next! <= today;
  const next = (x: DiaryLine, day = plainDay(x.next!, today)) => (byNow(x) ? 'Usually due by now' : x.every ? `${day} or so` : day);
  return (
    <Part name="What was done" count={lines.length}>
      <Ledger
        name="What was done"
        first="What"
        of={lines}
        cap={10}
        id={(x) => x.id}
        title={(x) => x.words}
        say={(x) => (x.own ? (cars && x.car) || 'in its own note' : `${cars && x.car ? `${x.car}, ` : ''}in “${saidTitle(x.from.title)}”`)}
        open={(x) => (x.from.line === undefined || x.own ? A.openPath(x.from.path, { where: 'current' }) : A.openAtLine(x.from.path, x.from.line, 'current'))}
        cols={[
          { name: 'When', w: 'minmax(150px, max-content)', by: (x) => x.day, cell: (x) => <>{plainDay(x.day, today)}<small className="mo-ago"> {agoSaid(x.day, today)}</small></> },
          { name: 'Part or size', from: 'm', under: 'part', w: 'minmax(90px, max-content)', by: (x) => x.part, cell: (x) => x.part },
          { name: 'Paid', n: true, from: 'm', by: (x) => Number(x.cost.replace(/[^\d.]/g, '')) || null, cell: (x) => x.cost },
          { name: 'Next', from: 'l', under: (x) => x.next && `${byNow(x) ? '' : 'next '}${next(x, midDay(plainDay(x.next, today)))}`, w: 'minmax(120px, max-content)', by: (x) => x.next, cell: (x) => x.next && <span title={x.every && `It has come round ${x.every}`}>{next(x)}</span> },
          ...(canEdit ? [{ name: 'Again', head: '', w: 'minmax(84px, max-content)', cell: (x: DiaryLine) => (!x.last || (x.own && x.next && !x.every) ? null : x.listed || added.includes(x.id) ? <span className="mo-listed">On your list</span> : <Word onClick={() => again(x)}>Again</Word>) }] : []),
        ]}
      />
    </Part>
  );
}

// The days an area has coming, on one line: the last day of each open project and the key dates there is room to read.

import { comingDates, fitOnLine } from '../../../../../shared/area-sums';
import { isoDay } from '../../../../../shared/timeline';
import * as A from '../../../state/actions';
import { Dates, useWidth } from '../../kit/figures';
import { Btn, Part } from '../../kit/parts';
import type { Card } from '../projects/cards';

export function Coming({ cards, today }: { cards: readonly Card[]; today: number }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const all = comingDates(cards, today);
  const shown = width ? fitOnLine(all, today, width) : [];
  const more = all.length - shown.length;
  const open = (id: string) => {
    const [path, key] = id.split('#');
    if (key === 'due') A.openPath(path, { mode: 'page' });
    else A.openProjectAt(path, 'key-dates');
  };
  if (all.length < 2) return null;
  return (
    <Part name="Coming up" acts={<Btn kind="quiet" onClick={() => A.openTimeline()}>{more ? `${more} more, over time` : 'Over time'}</Btn>}>
      <div ref={box} className="pl-coming">{shown.length > 0 && <Dates of={shown} today={isoDay(today)} name="What is coming" onOpen={open} />}</div>
    </Part>
  );
}

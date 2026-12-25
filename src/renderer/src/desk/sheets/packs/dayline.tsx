// Days on a line, as many as can be named in the room there is: the ones nearest today, and how many there are in all.

import type { ComponentProps } from 'react';
import { daysApart } from '../../../../../shared/hub';
import { nameable } from '../../../../../shared/pack-sums';
import { Dates, useWidth, wideAs } from '../../kit/figures';

export function DayLine({ of, today, ...rest }: ComponentProps<typeof Dates>) {
  const [box, width] = useWidth<HTMLDivElement>();
  const off = (iso: string) => Math.abs(daysApart(today, iso));
  const font = width ? `550 14px ${getComputedStyle(box.current!).getPropertyValue('--head')}` : '';
  const nearest = of.toSorted((a, b) => off(a.iso) - off(b.iso));
  const most = width ? nameable(nearest.map((d) => ({ iso: d.iso, wide: Math.min(250, Math.max(56, wideAs(d.name, font) + 8)) })), today, width, rest.start) : 0;
  const shown = nearest.slice(0, most);
  return (
    <div ref={box} className="pk-dayline">
      {width > 0 && (
        <>
          <Dates of={shown} today={today} {...rest} />
          {most < of.length && <p className="d-count">The {most} nearest today, of {of.length}</p>}
        </>
      )}
    </div>
  );
}

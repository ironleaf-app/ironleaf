// A dashboard as it stands now, small: the top of its page, drawn once it is near enough to be seen.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { DashQueryCache, DashSnapshot } from '../../../../../shared/dash-query';
import { EMPTY_DASH_FILTERS, type DashboardV2 } from '../../../../../shared/dash-widgets';
import { AsPicture } from './Figures';
import { Pieces } from './Pieces';

/** The rows of the page that fit in the picture. */
const TOP = 9;
const nothing = () => {};

export function Small({ v2, from, snapshot, cache }: { v2: DashboardV2; from: string; snapshot: DashSnapshot; cache: DashQueryCache }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && (setNear(true), watch.disconnect()), { rootMargin: '300px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const top = useMemo(() => v2.widgets.filter((w) => w.y < TOP), [v2]);
  return (
    <div ref={box} className="rc rc-small" inert>
      {near && <AsPicture value={true}><Pieces widgets={top} from={from} snapshot={snapshot} cache={cache} filters={v2.filters ?? EMPTY_DASH_FILTERS} onFound={nothing} onChanged={nothing} /></AsPicture>}
    </div>
  );
}

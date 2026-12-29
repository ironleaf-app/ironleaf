// The window, small, in one look: its real colours, letters, corners and cover, so it is chosen by sight.

import { memo, useMemo, type CSSProperties } from 'react';
import { pageColours } from '../../../../../shared/life-paper';
import { lookColours, lookShape, type LookParts } from '../../../../../shared/looks';

export const Small = memo(function Small({ parts, page, dark }: { parts: LookParts; /** The page alone in another's colours. */ page?: LookParts; dark: boolean }) {
  const worn = useMemo(() => ({ ...lookColours(parts, dark), ...lookShape(parts) }) as CSSProperties, [parts, dark]);
  const sheet = useMemo(() => page && (pageColours(page, dark) as CSSProperties), [page, dark]);
  return (
    <span className="lk-small" style={worn} data-room={parts.room} aria-hidden="true">
      <span className="lk-small-toc">
        <b>Today</b>
        <i>Tasks</i>
        <i>Notes</i>
        <i>People</i>
      </span>
      <span className="lk-small-sheet" style={sheet}>
        <small>Projects</small>
        <b>Winter blend</b>
        <span>Brazil for body, Huila for fruit.</span>
        <span className="lk-small-task"><i />Ring the roaster</span>
        <span className="lk-small-task" data-done=""><i />Order the bags</span>
      </span>
    </span>
  );
});

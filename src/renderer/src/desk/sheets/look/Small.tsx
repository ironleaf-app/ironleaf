// The window, small, in one look: its real colours, letters, corners and cover, so it is chosen by sight.

import { memo, useMemo, type CSSProperties } from 'react';
import { lookColours, lookShape, type LookParts } from '../../../../../shared/looks';

export const Small = memo(function Small({ parts, dark }: { parts: LookParts; dark: boolean }) {
  const worn = useMemo(() => ({ ...lookColours(parts, dark), ...lookShape(parts) }) as CSSProperties, [parts, dark]);
  return (
    <span className="lk-small" style={worn} data-room={parts.room} aria-hidden="true">
      <span className="lk-small-toc">
        <b>Today</b>
        <i>Tasks</i>
        <i>Notes</i>
        <i>People</i>
      </span>
      <span className="lk-small-sheet">
        <small>Projects</small>
        <b>Winter blend</b>
        <span>Brazil for body, Huila for fruit. Cup it again on Friday.</span>
        <span className="lk-small-task"><i />Ring the roaster</span>
        <span className="lk-small-task" data-done=""><i />Order the bags</span>
        <em>Keep</em>
      </span>
    </span>
  );
});

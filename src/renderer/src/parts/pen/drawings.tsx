// The small drawings on the pen's bar: tools and shapes in one weight of line, and each pen as a stroke of itself.

import { strokePath } from '../../../../shared/ink-outline';
import type { Dot } from '../../../../shared/note-ink';
import type { ShapeKind } from '../../../../shared/tidy-shape';
import type { Nib } from './pen';

const LINES = {
  rubber: 'M8.5 18.5 4 14a1.6 1.6 0 0 1 0-2.3L11.7 4a1.6 1.6 0 0 1 2.3 0l5 5a1.6 1.6 0 0 1 0 2.3l-7.2 7.2zM7.6 8.1l7.3 7.3M8.5 18.5H20',
  lasso: 'M12 4c5 0 8.5 2.4 8.5 5.7S17 15.4 12 15.4 3.5 13 3.5 9.7 7 4 12 4M7.6 14.6c-1.5.3-2.3 1.3-1.9 2.4.4 1.2 2 1.2 2.4.1.3-.9-.1-1.9-.6-2.5M7.5 18c.2 1.3-.4 2.3-1.7 2.9',
  line: 'M5 19 19 5',
  arrow: 'M5 19 18.5 5.5M10 5.5h8.5V14',
  oval: 'M12 5.5c4.7 0 8 2.7 8 6.5s-3.3 6.5-8 6.5S4 15.8 4 12s3.3-6.5 8-6.5z',
  box: 'M4 6h16v12H4z',
  triangle: 'M12 5 20.5 19h-17z',
  tick: 'M4.5 13 9.5 18.5 20 5.5',
  bracket: 'M13 4H9v16h4',
  paper: 'M5 3.5h14v17H5zM5 8.5h14M5 12.5h14M5 16.5h14',
} as const satisfies Record<ShapeKind | 'rubber' | 'lasso' | 'paper', string>;

export const Line = ({ of, size = 17 }: { of: keyof typeof LINES; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={LINES[of]} />
  </svg>
);

/** A quick loop of the pen, thick and thin. */
const LOOP: Dot[] = [[6, 66, 0.3], [16, 34, 0.6], [30, 16, 0.8], [40, 26, 0.7], [34, 52, 0.55], [30, 70, 0.5], [44, 66, 0.6], [60, 40, 0.75], [74, 22, 0.7], [80, 34, 0.6], [74, 58, 0.55], [80, 70, 0.5], [96, 58, 0.4], [112, 40, 0.2]];

export const Stroke = ({ nib, marker }: { nib: Nib; marker?: boolean }) => (
  <svg className="x-pen-sample" width="28" height="20" viewBox="0 0 120 86" aria-hidden="true">
    {marker ? (
      <>
        <path d="M4 52H116" stroke={`var(--hi${nib.ink === 'yellow' ? '' : `-${nib.ink}`})`} strokeWidth={Math.min(66, nib.wide * 0.44)} />
        <path d="M22 62 36 28 50 62M27 51H45M66 62V28H78a9 9 0 0 1 0 17H66M78 45a9 9 0 0 1 2 17H66" fill="none" stroke="var(--ink)" strokeWidth="6" />
      </>
    ) : (
      <path d={strokePath(LOOP, 5 + nib.wide * 0.55)} fill={nib.ink === 'ink' ? 'var(--ink)' : `var(--tx-${nib.ink})`} />
    )}
  </svg>
);

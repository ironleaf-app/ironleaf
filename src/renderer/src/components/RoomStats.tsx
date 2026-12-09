// A room's signals (3.1, 9 Dec 2026): a short row of big numbers beside a room's title, each with a coloured mark for
// the kind of attention it wants and, when there is somewhere to go, a way in. Drawn in PageHead's stats slot; the
// look is styles/premium-31-rooms.css (.rm31-stats). Zero reads quiet, never alarming.

import type { ReactNode } from 'react';

export type RoomTone = 'late' | 'due' | 'risk' | 'meet' | 'wait' | 'ok' | 'note' | 'none';

export interface RoomStat {
  n: ReactNode;
  label: string;
  tone?: RoomTone;
  /** What a click does; without it the tile is a plain figure. */
  run?(): void;
  title?: string;
  /** A tile that filters the page below says whether its filter is on (3.1.1, 10 Dec 2026): left out, it is a plain way in. */
  pressed?: boolean;
}

export function RoomStats({ items, label }: { items: (RoomStat | null | false | undefined)[]; label: string }) {
  const shown = items.filter((s): s is RoomStat => !!s);
  if (!shown.length) return null;
  return (
    <div className="rm31-stats" role="group" aria-label={label}>
      {shown.map((s) => {
        const zero = s.n === 0 || s.n === '0';
        // A fact in words ("0 runbooks · 0 logins not yet kept") reads at card size, not as a big number (3.1 final).
        const words = typeof s.n === 'string' && s.n.length > 12;
        const cls = `rm31-stat tone-${s.tone ?? 'none'}${zero ? ' is-zero' : ''}${words ? ' is-words' : ''}${s.run ? ' is-link' : ''}`;
        const body = (
          <>
            <span className="rm31-stat-n">{s.n}</span>
            <span className="rm31-stat-label">{s.label}</span>
          </>
        );
        return s.run ? (
          <button key={s.label} type="button" className={cls} title={s.title} aria-pressed={s.pressed === undefined ? undefined : s.pressed} onClick={s.run}>
            {body}
          </button>
        ) : (
          <div key={s.label} className={cls} title={s.title}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

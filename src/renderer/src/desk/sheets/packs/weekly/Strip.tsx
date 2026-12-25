// The weeks in a row, each with how its parts stood and whether it went. One pressed is opened.

import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { dayShort, Shape, useWidth, walk } from '../../../kit/figures';
import { openWeek, shapeOf, weekName, type WeeklyView } from './week';

/** The most there are in a row, and the room each needs. */
const WEEKS = 10;
const EACH = 78;

export function WeekStrip({ view, week }: { view: WeeklyView; week: string }) {
  const all = [...new Set([...view.updates.map((u) => u.week), view.thisWeek])].sort();
  return all.length > 1 && <Strip all={all} view={view} week={week} />;
}

function Strip({ all, view, week }: { all: string[]; view: WeeklyView; week: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const fit = width ? Math.max(1, Math.min(WEEKS, Math.floor(width / EACH))) : WEEKS;
  const from = Math.max(0, Math.min(all.indexOf(week), all.length - fit));
  return (
    <div ref={box} className="ph-strip" role="group" aria-label="Every week" onKeyDown={(e) => walk(e)}>
      {all.slice(from, from + fit).map((w) => {
        const u = view.updates.find((x) => x.week === w);
        const how = !u ? 'Not started' : u.status === 'Sent' ? 'Sent' : w === view.thisWeek ? 'A draft' : 'Never sent';
        const parts = u?.sections.filter((s) => s.flag) ?? [];
        return (
          <button key={w} type="button" aria-pressed={w === week} tabIndex={w === week ? 0 : -1} aria-label={`${weekName(w, view.today)}, ${how.toLowerCase()}, ${plural(parts.length, 'part')}`} title={parts.map((s) => `${s.name}: ${s.flag}`).join('\n') || how} onClick={(e) => openWeek(view, w, A.whereOf(e))}>
            <b>{dayShort(w)}</b>
            <span>{parts.map((s, i) => <Shape key={i} of={shapeOf(s.flag)} />)}</span>
            <small>{how}</small>
          </button>
        );
      })}
    </div>
  );
}

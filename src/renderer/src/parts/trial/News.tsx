// What has changed since something was put down: the pressing things first, each a press from its place.

import { useMemo, useState, type MouseEvent } from 'react';
import type { News as Item, Since } from '../../../../shared/put-down-news';
import { todayDay, readDay } from '../../../../shared/timeline';
import { isoOf } from '../../../../shared/hub';
import { clockWords } from '../../../../shared/clock';
import { dayName } from '../../../../shared/trial';
import * as A from '../../state/actions';
import type { Where } from '../../state/workspace';
import { Btn } from '../../desk/kit/parts';

const RANK = { gone: 0, late: 1 } as const;
export const allNews = (since: Record<string, Since>): Item[] =>
  Object.values(since).flatMap((s) => s.news).sort((a, b) => (a.tone ? RANK[a.tone] : 2) - (b.tone ? RANK[b.tone] : 2));

export const clock = (at: Date): string => clockWords(`${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`);
/** "9:41 am" today, else "Thu 10 Dec". */
export function sinceWords(at: string): string {
  const then = new Date(at);
  const [day, today] = [readDay(isoOf(then))!, todayDay()];
  return day === today ? clock(then) : dayName(day, today);
}

export function News({ since, most, where }: { since: Record<string, Since>; most: number; where: Where }) {
  const news = useMemo(() => allNews(since), [since]);
  const [all, setAll] = useState(false);
  // From the page it opens beside; from a sheet's own strip, where that note already lies.
  const at = (e: MouseEvent): Where => ((asked) => (asked === 'current' ? where : asked))(A.whereOf(e));
  const shown = all || news.length <= most + 1 ? news : news.slice(0, most);
  return (
    <ul className="x-trial-news">
      {shown.map((n, i) => (
        <li key={i} data-tone={n.tone}>
          {n.path ? <button type="button" onClick={(e) => (n.line === undefined ? A.openPath(n.path!, { where: at(e) }) : A.openAtLine(n.path!, n.line, at(e)))}>{n.words}</button> : n.words}
        </li>
      ))}
      {shown.length < news.length && <li><Btn kind="quiet" onClick={() => setAll(true)}>And {news.length - shown.length} more</Btn></li>}
    </ul>
  );
}

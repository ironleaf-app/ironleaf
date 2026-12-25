// How far a goal has got: its ring with where it should be today, its pace in words, and its line so far.

import { amountIn, ofTarget, type Goal } from '../../../../../../shared/goals';
import { aheadBy, goalLine } from '../../../../../../shared/pack-sums';
import { timeGone } from '../../../../../../shared/pace';
import { plural } from '../../../../../../shared/words';
import { Climb, Ring, type Stands, type Tone } from '../../../kit/figures';
import { dayShort } from '../self/days';

const wants = (g: Goal) => (g.pace === 'Behind' || g.status === 'At risk') && !g.closed;
export const toneOf = (g: Goal): Tone => (g.closed ? 'none' : wants(g) ? 'warn' : g.status === 'Not started' ? 'none' : 'ok');
export const standsAt = (g: Goal): Stands => (g.status === 'Achieved' ? 'done' : g.closed ? 'hold' : toneOf(g));

export const GoalRing = ({ g, today, size }: { g: Goal; today: string; size: number }) => <Ring part={g.progress} due={g.closed || g.progressFrom === 'habits' ? null : timeGone(g.started, g.by, today)} tone={toneOf(g)} size={size} />;

/** What it counts: "9 of 40 runs", "1 of 4 milestones". */
export const countOf = (g: Goal): string => ofTarget(g) || (g.milestones.length ? `${g.milestones.filter((m) => m.done).length} of ${plural(g.milestones.length, 'milestone')}` : g.progressFrom === 'habits' ? `${Math.round(g.progress! * 100)}% of this week’s ticks for it` : 'Nothing to count yet');

/** Its pace, in what it counts: "6 runs ahead". Nothing when that can't be known. */
export function paceWords(g: Goal, today: string): string {
  const by = aheadBy(g, today);
  if (by === null) return '';
  const n = Math.round(Math.abs(by));
  if (g.pace === 'On pace' || !n) return 'On pace';
  return `${g.progressFrom === 'value' ? amountIn(n, g.unit) : plural(n, 'milestone')} ${by > 0 ? 'ahead' : 'behind'}`;
}

export const leftWords = (g: Goal): string => (g.daysLeft === null || g.closed ? '' : g.daysLeft < 0 ? `${plural(-g.daysLeft, 'day')} late` : g.daysLeft === 0 ? 'Today' : `${plural(g.daysLeft, 'day')} left`);

export function GoalFar({ g, today }: { g: Goal; today: string }) {
  const far = goalLine(g, today);
  const pace = paceWords(g, today);
  if (g.progress === null) return null;
  return (
    <div className="gl-far" data-alone={!far || undefined}>
      <div>
        <GoalRing g={g} today={today} size={132} />
        <div>
          <b>{countOf(g)}</b>
          {pace && <p data-tone={wants(g) ? 'warn' : undefined}>{pace === 'On pace' ? 'Where it should be today' : `${pace} of where it should be`.replace('behind of', 'behind')}</p>}
          {leftWords(g) && <p>{leftWords(g)}</p>}
          {far?.leads && <p>At this pace it is there by {dayShort(far.leads, today)}</p>}
        </div>
      </div>
      {far && <Climb line={far.line} of={far.of} today={today} due={g.by} leads={far.leads} finished={far.finished} name={`${countOf(g)} since ${dayShort(g.started!, today)}`} />}
    </div>
  );
}

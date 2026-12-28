// A habit as a card: its last weeks as squares, each day ticked or taken back where it stands, the run it is on, the
// best it has had, and how often it has been done.

import type { ComponentProps, ReactNode } from 'react';
import { plural } from '../../../../../shared/words';
import { type Square, Squares } from '../../kit/figures';
import { Card } from './card';

/** How many weeks of squares a card has room for. */
export const WEEKS = 17;

export function KeptCard({ called, days, today, run, best, total, unit = 'day', onDay, ...card }: Pick<ComponentProps<typeof Card>, 'name' | 'stand' | 'near' | 'menu' | 'onOpen'> & { called: string; days: readonly Square[]; today: string; run: number; best: number; total: number; unit?: string; onDay?(iso: string): void }) {
  const by = (n: ReactNode, words: string) => <span className="gl-by"><b>{n}</b><small>{words}</small></span>;
  return (
    <Card {...card} foot={<>{by(run ? plural(run, unit) : 'None', 'in a row now')}{by(best ? plural(best, unit) : 'None yet', 'the best run')}{by(total, total === 1 ? 'time done' : 'times done')}</>}>
      <Squares name={`${called}, day by day`} of={days} today={today} onPick={onDay} />
    </Card>
  );
}

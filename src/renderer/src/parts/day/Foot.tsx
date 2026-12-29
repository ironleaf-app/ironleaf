// What the day puts at the foot of the desk: the week while it is read out.

import { lazy, Suspense } from 'react';
import { useWeekSaid } from './week';

const ReadWeek = lazy(() => import('./ReadWeek').then((m) => ({ default: m.ReadWeek })));

export function DayFoot() {
  const week = useWeekSaid();
  return week && <Suspense fallback={null}><ReadWeek of={week} /></Suspense>;
}

// Drawn once over the desk; the slip itself is loaded when one is first opened.

import { lazy, Suspense } from 'react';
import { useBefore } from './open';

const Slip = lazy(() => import('./Slip'));
export function BeforeSlip() {
  const open = useBefore();
  return open && <Suspense><Slip key={open.path} path={open.path} /></Suspense>;
}

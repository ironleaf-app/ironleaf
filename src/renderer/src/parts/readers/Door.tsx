// Drawn once over the desk; the slip itself is loaded when it is first opened.

import { lazy, Suspense } from 'react';
import { useOneFor } from './open';

const Slip = lazy(() => import('./Slip'));
export function OneForSlip() {
  const path = useOneFor();
  return path && <Suspense><Slip key={path} path={path} /></Suspense>;
}

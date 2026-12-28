// Put down, in the band along the top: the one place that is there whatever is on the desk. The slip it opens is loaded
// when it is first asked for.

import { lazy, Suspense } from 'react';
import { Icon } from '../../components/Icon';
import { runCommand } from '../../state/commands';
import { useAsking } from './downs';

const Slip = lazy(() => import('./PutDownSlip'));

export function PutDownDoor() {
  const asking = useAsking();
  return (
    <>
      <button type="button" className="d-new x-trial-door" title="Put down what you are doing, to pick up later (Ctrl+Alt+P)" onClick={() => runCommand('put-down')}>
        <Icon name="pause" size={14} />
        <span>Put down</span>
      </button>
      {asking && <Suspense fallback={null}><Slip /></Suspense>}
    </>
  );
}

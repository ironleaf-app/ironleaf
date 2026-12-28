// On a project's page: the way to try a change, which says so when some are waiting.

import { plural } from '../../../../shared/words';
import { Btn } from '../../desk/kit/parts';
import { openTrial } from './open';
import { useTries } from './tries';

export function TryButton({ path }: { path: string }) {
  const n = useTries(path)?.length ?? 0;
  return <Btn kind="quiet" title="Move its days and money about and see what that does, before anything is changed" onClick={() => openTrial(path)}>{n ? `${plural(n, 'try', 'tries')} in pencil` : 'Try it in pencil'}</Btn>;
}

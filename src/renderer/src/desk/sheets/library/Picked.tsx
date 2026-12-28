// The bar for a few notes picked together.

import * as A from '../../../state/actions';
import { Btn } from '../../kit/parts';
import { binThese, moveThese, tagThese } from './acts';
import { setPins, usePins } from './pins';

export function Picked({ paths, all, canEdit, onAll, onDone }: { paths: readonly string[]; all: number; canEdit: boolean; onAll(): void; onDone(): void }) {
  const pinned = usePins();
  const off = paths.filter((p) => !pinned.includes(p));
  const then = (work: Promise<unknown>) => void work.then(onDone);
  return (
    <div className="d-bar" role="toolbar" aria-label={`${paths.length} selected`} data-picked>
      <b>{paths.length} selected</b>
      <Btn kind="quiet" onClick={() => paths.forEach((p) => A.openPath(p, { where: 'tab' }))}>Open</Btn>
      <Btn kind="quiet" disabled={!canEdit} onClick={() => then(tagThese(paths))}>Tag</Btn>
      <Btn kind="quiet" disabled={!canEdit} onClick={() => then(moveThese(paths))}>Move</Btn>
      <Btn kind="quiet" onClick={() => (setPins(off.length ? [...pinned, ...off] : pinned.filter((p) => !paths.includes(p))), onDone())}>{off.length ? 'Keep at the top' : 'Take off the top'}</Btn>
      <Btn kind="quiet" disabled={!canEdit} onClick={() => then(binThese(paths))}>Delete</Btn>
      <span className="d-gap" />
      <Btn kind="quiet" onClick={onAll}>All {all}</Btn>
      <Btn kind="quiet" onClick={onDone}>None</Btn>
    </div>
  );
}

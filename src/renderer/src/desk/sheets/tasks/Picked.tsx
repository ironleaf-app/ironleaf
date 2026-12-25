// Several tasks at once: what can be done to them all stands at the foot of the page while any are chosen.

import { openMenu, type MenuItem } from '../../../components/Menu';
import { Btn } from '../../kit/parts';
import type { Job, JobsApi } from '../../work/jobs';

export function Picked({ pile, of, api, moveTo, onPick }: { pile: Job[]; of: readonly Job[]; api: JobsApi; /** The columns of the board they can go to. */ moveTo?: () => MenuItem[]; onPick(keys: string[]): void }) {
  const tasks = pile.map((j) => j.t);
  const then = (run?: () => unknown) => () => {
    void run?.();
    onPick([]);
  };
  // Choosing from a menu does it to all of them and lets go of the pile.
  const done = (items: MenuItem[]): MenuItem[] => items.map((i) => ('run' in i ? { ...i, run: then(i.run) } : i));
  const act = (label: string, items: () => MenuItem[]) => <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, done(items()))}>{label}</Btn>;
  return (
    <div className="tk-picked" role="toolbar" aria-label={`${pile.length} selected`}>
      <b>{pile.length} selected</b>
      <Btn kind="quiet" onClick={then(() => api.tickAll(tasks))}>Done</Btn>
      {act('Another day', () => api.days(tasks))}
      {act('Who does it', () => api.whoMenu(pile))}
      {act('How pressing', () => api.pressingMenu(pile))}
      {act('How far along', () => api.stepMenu(pile))}
      {moveTo && act('Move to', moveTo)}
      <span className="d-gap" />
      <Btn kind="quiet" onClick={() => onPick(of.map((j) => j.t.key))}>All {of.length}</Btn>
      <Btn kind="quiet" onClick={() => onPick([])}>None</Btn>
    </div>
  );
}

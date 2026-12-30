// What leaning back adds to a note's sheet: the page that folds and the headings at its top edge, a button by the note's
// tools, and its names in the note's menu.

import type { MenuItem } from '../../components/Menu';
import { Tool } from '../../desk/kit/parts';
import { isFree } from '../../state/notebooks';
import type { NotePart, NotePlace } from '../types';
import { LeanOver } from './Over';
import { leaningOf, leanTo, useLeaning } from './state';

/** Shorter than this there is nothing to fold (about a hundred words). */
const ENOUGH = 600;

function LeanButton({ tabId, path, mode, text, free }: NotePlace) {
  const on = useLeaning(tabId)?.path === path;
  if (mode === 'source' || free || (text.length < ENOUGH && !on)) return null;
  const press = { 'aria-pressed': on, onClick: () => leanTo(tabId, path, on ? 0 : 1) };
  const say = on ? 'Back to every word (Esc)' : 'Fold this note down to its key lines (Alt+-, or hold Alt and turn the wheel)';
  return (
    <span className="x-lean-open">
      <button type="button" className="d-word" title={say} {...press}>Lean back</button>
      <Tool icon="collapse" name={on ? 'Back to every word' : 'Lean back'} {...press} />
    </span>
  );
}

const run = (id: string) => () => void import('../../state/commands').then((c) => c.runCommand(id));

export const leanNote: NotePart = {
  Over: LeanOver,
  Head: LeanButton,
  menu: ({ path, tabId, canEdit }) => {
    if (isFree(path)) return {};
    const on = (leaningOf(tabId)?.level ?? 0) > 0;
    const view: MenuItem[] = [on ? { label: 'Lean in, every word', icon: 'expand', hotkey: 'Alt+=', run: run('lean-all') } : { label: 'Lean back', icon: 'collapse', hotkey: 'Alt+-', run: run('lean-back') }];
    const put: MenuItem[] = [{ label: 'Put the short version at the top', icon: 'pin', disabled: !canEdit, run: run('lean-top') }];
    return { view, put };
  },
};

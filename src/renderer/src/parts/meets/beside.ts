// The page two notes are laid side by side on: its address is both their paths, and how it is opened from anywhere.

import { isPrivatePath } from '../../../../shared/private';
import * as A from '../../state/actions';
import { setWorkspace } from '../../state/layout';
import { getState, showError } from '../../state/store';
import { open, type TabState, type Where } from '../../state/workspace';

/** A path never holds a line break. */
export const pairOf = (tab: Pick<TabState, 'path'>): [string, string] | null => { const [a, b] = tab.path?.split('\n') ?? []; return a && b ? [a, b] : null; };

const may = (path: string | undefined): path is string => !!path && /\.md$/i.test(path) && !isPrivatePath(path);
export function openBeside(a: string, b: string, where: Where = 'beside'): void {
  if (may(a) && may(b) && a !== b) setWorkspace((ws) => open(ws, { type: 'beside', path: `${a}\n${b}` }, where));
}
/** Asks which notes, or which other one, and lays them out. */
export async function askBeside(first?: string, where: Where = 'beside'): Promise<void> {
  const { pickFile } = await import('../../components/Pickers');
  const from = (not?: string) => getState().notes.filter((n) => may(n.path) && n.path !== not && !/^templates\//i.test(n.path)).map((n) => n.path);
  try {
    const a = may(first) ? first : await pickFile('Which note?', from(), A.titleOf);
    const b = a && (await pickFile(`Which note beside “${A.titleOf(a)}”?`, from(a), A.titleOf));
    if (a && b) openBeside(a, b, where);
  } catch (e) {
    showError(e);
  }
}

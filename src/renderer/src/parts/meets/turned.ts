// "How this changed": asked of a line, of words picked out in it, of what was looked for, or of words typed for it.

import { isPrivatePath } from '../../../../shared/private';
import { plainText } from '../../../../shared/plain-text';
import type { MenuItem } from '../../components/Menu';
import { prompt } from '../../components/Dialogs';
import { openSlip } from '../noticed/open';
import { placeIn } from '../story/state';
import { lineHere, wordsOf } from '../story/where';

/** `path`: the note it was asked in; '' asks every note. */
export function openTurned(subject: string, path: string): void {
  const words = plainText(subject).replace(/^(?:agreed|decided|decision|settled)\s*:\s*/i, '').trim();
  if (words) openSlip({ key: `turned ${words}`, by: 'turned', words: 'How this changed', rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: 'How this changed', slip: 'turned', with: { subject: words, path } }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
}
/** The words picked out, when they are a few of one line. */
function picked(): string {
  const words = document.getSelection()?.toString().trim() ?? '';
  return words.length > 2 && words.length < 240 && !words.includes('\n') ? words : '';
}
const lineOf = (tab: string, line: number): { words: string; path: string } | null => {
  const at = placeIn(tab);
  if (!at || isPrivatePath(at.path)) return null;
  const words = plainText(wordsOf(at).split(/\r?\n/)[line] ?? '');
  return words.length > 2 ? { words, path: at.path } : null;
};
export function turnedItem(tab: string, line: number): MenuItem[] {
  const at = lineOf(tab, line);
  return at ? [{ label: 'How this changed', icon: 'history', run: () => openTurned(picked() || at.words, at.path) }] : [];
}
export async function askTurned(tab: string | null): Promise<void> {
  const place = tab ? placeIn(tab) : undefined;
  const line = place && lineHere(place);
  const at = tab && line !== null && line !== undefined ? lineOf(tab, line) : null;
  const words = picked() || at?.words;
  if (words) return openTurned(words, place?.path ?? '');
  const said = await prompt('What do you want to see change?', { placeholder: 'the back door paint', ok: 'Show me' });
  if (said) openTurned(said, '');
}

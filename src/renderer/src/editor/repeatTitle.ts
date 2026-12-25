// Where a note's repeated title line sits in Live Preview (kept apart from editor/live-preview.ts so it can be tested
// on its own). Live hides a first heading that only repeats the page title; the caret is moved past it.

import type { Text } from '@codemirror/state';
import { firstRepeatLine } from '../../../shared/notes-list';
import { friendlyPeriodLine } from '../../../shared/periodic';

/** Where a note's repeated title line sits (with the blank line after it), when Live hides it. */
export function repeatTitleRange(doc: Text, path: string): { from: number; to: number } | null {
  const title = path.split('/').pop()!.replace(/\.md$/i, '');
  const text = doc.sliceString(0, Math.min(doc.length, 50000));
  // 3.2: a period note's friendly first heading hides too, under its friendly title (the page head says it once).
  const at = firstRepeatLine(text, title) ?? firstRepeatLine(text, title.replace(/^\d{4}-\d{2}-\d{2}\s+/, '')) ?? friendlyPeriodLine(text, title)?.line ?? null;
  if (at === null || at >= doc.lines) return null;
  const line = doc.line(at + 1);
  const next = at + 1 < doc.lines ? doc.line(at + 2) : null;
  const to = next && !next.text.trim() ? next.to : line.to;
  // The caret needs somewhere after it to go (3.1 review, 9 Dec 2026): a blank last line stays to type on, and a
  // note that is only its title shows it rather than typing into a line nobody can see.
  if (to < doc.length) return { from: line.from, to };
  return line.to < doc.length ? { from: line.from, to: line.to } : null;
}

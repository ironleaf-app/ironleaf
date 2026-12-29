// What a meeting's lines say against what was settled, as its page knows it: read a moment after the hand stops, and what
// can be done about each.

import { useSyncExternalStore } from 'react';
import { decisionsIn } from '../../../../shared/decided';
import { ACTION_HEADING, DECISION_HEADING } from '../../../../shared/meetings';
import { changedOurMinds, type Against } from '../../../../shared/meets/against';
import { insteadOf } from '../../../../shared/meets/instead';
import { midDay, plainDay } from '../../../../shared/hub';
import { addToSection } from '../../../../shared/work-meetings';
import { showError, toast } from '../../state/store';
import { today } from '../days/known';

let all: ReadonlyMap<string, readonly Against[]> = new Map();
const heard = new Set<() => void>();
const NONE: readonly Against[] = [];
function set(path: string, of: readonly Against[]): void {
  const was = all.get(path) ?? NONE;
  if (was.length === of.length && was.every((a, i) => a.key === of[i].key && a.line === of[i].line && a.words === of[i].words)) return;
  all = new Map(all).set(path, of);
  heard.forEach((h) => h());
}
export const useAgainst = (path: string): readonly Against[] => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => all.get(path) ?? NONE);

/** "on Tue 1 Dec", "yesterday". */
export const onDay = (iso: string): string => midDay(plainDay(iso, today())).replace(/^(?=\p{Lu})/u, 'on ');

const turn = new Map<string, number>();
/** Reads a meeting's words again; what only an AI can tell comes a moment after. */
export async function readAgainst(path: string, text: string): Promise<void> {
  const mine = (turn.get(path) ?? 0) + 1;
  turn.set(path, mine);
  const now = () => turn.get(path) === mine;
  const got = await window.nv.meets.against(path, text).catch(() => null);
  if (!got || !now()) return;
  set(path, got.of);
  if (got.ask && (await window.nv.meets.judge(path, text).catch(() => false)) && now()) {
    const more = await window.nv.meets.against(path, text).catch(() => null);
    if (more && now()) set(path, more.of);
  }
}

/** The note as it is once this is what is settled. */
export function changedMinds(text: string, a: Against): string {
  const own = new Set(decisionsIn({ path: '', title: '', text, day: '', with: [] }).map((d) => d.line));
  const base = a.decision.path.split('/').pop()!.replace(/\.md$/i, '');
  return changedOurMinds(text, a, insteadOf(a.decision.words, onDay(a.decision.day), base), (line) => own.has(line), (t, line) => addToSection(t, DECISION_HEADING, 'Decisions', line, [/^questions?/i, ACTION_HEADING, /^transcript$/i]));
}
export const CHANGED = 'Written down as what is settled now, in place of the older one.';

export function notSame(path: string, a: Against, again: () => void): void {
  set(path, (all.get(path) ?? NONE).filter((x) => x.key !== a.key));
  void window.nv.meets.notSame(a.key).then(() => toast('Those two won’t be held against each other again.', { label: 'Undo', run: () => void window.nv.meets.notSame(a.key, true).then(again, showError) }), showError);
}

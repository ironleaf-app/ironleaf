// The weekly review as the person has it: the week drafted from the project files, read again when a note changes, with
// their ticks, changed words, additions and what they left out laid over it. Leaving the page loses none of it; finishing
// the week clears it, and undoing that brings it back.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LeftOut } from '../../../../../shared/ai-jobs';
import { daysApart } from '../../../../../shared/hub';
import { asMine, type Well } from '../../../../../shared/noticed/day/went-well';
import { changeKey, withMine, type Mine } from '../../../../../shared/review-weeks';
import type { ReviewDraft, ReviewItem, ReviewOutcome, ReviewProposal } from '../../../../../shared/weekly-review';
import { plural } from '../../../../../shared/words';
import { aiReadyOrSay } from '../../../components/AiSetup';
import { errorMessage } from '../../../lib/errors';
import { refreshReviewStanding } from '../../../state/reviews';
import { getState, showError, toast, useApp } from '../../../state/store';

export type Step = 'back' | 'right' | 'next';
export type Draft = ReviewDraft & { last: number | null };
export interface Finished {
  words: string;
  note: string;
  id: string;
  outcomes: ReviewOutcome[];
}
interface Kept extends Mine {
  root: string;
  /** The day it was drafted. */
  day: string;
  step: Step;
  been: readonly Step[];
  /** What stays out of the week's note, by project and words. */
  left: readonly string[];
  /** What the assistant said when it was asked for a second look. */
  note: string;
}
const nothing = (root = '', day = ''): Kept => ({ root, day, step: 'back', been: [], changed: {}, added: {}, left: [], note: '' });
let kept = nothing();
let own = 0;

export const leftKey = (path: string, i: Pick<ReviewItem, 'words'>): string => `${path}\n${i.words}`;

export function useReview() {
  const revision = useApp((s) => s.revision);
  const root = useApp((s) => s.vault?.path ?? '');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState<'' | 'apply' | 'look'>('');
  const [done, setDone] = useState<Finished | null>(null);
  const [mine, setMine] = useState(kept);
  const change = useCallback((to: Partial<Kept> | ((was: Kept) => Partial<Kept>)) => setMine((kept = { ...kept, ...(typeof to === 'function' ? to(kept) : to) })), []);

  const read = useRef(-1);
  const load = useCallback(async () => {
    read.current = getState().revision;
    try {
      const d = await window.nv.reviews.draft();
      // Work on a review left lying for days belongs to a week that is over.
      if (kept.root !== root || !kept.day || Math.abs(daysApart(kept.day, d.to)) > 2) change(nothing(root, d.to));
      setFailed('');
      setDraft(d);
    } catch (e) {
      setFailed(errorMessage(e));
    }
  }, [root, change]);
  // What lies on each day changes as it is put there: the look back is read again on the way back to it.
  const due = !done && !busy && read.current !== revision && !(draft && mine.step === 'next');
  useEffect(() => {
    if (!due) return;
    const wait = setTimeout(() => void load(), draft ? 1200 : 0);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, revision, load]);

  const all = useMemo(() => (draft ? withMine(draft, mine) : null), [draft, mine]);
  const left = useMemo(() => new Set(mine.left), [mine.left]);

  const set = (path: string, x: ReviewProposal, next: Partial<ReviewProposal>) =>
    change((k) => {
      const added = k.added[path];
      if (added?.some((y) => y.id === x.id)) return { added: { ...k.added, [path]: added.map((y) => (y.id === x.id ? { ...y, ...next } : y)) } };
      const key = changeKey(path, x);
      return { changed: { ...k.changed, [key]: { ...k.changed[key], ...next } } };
    });
  const add = (path: string, kind: 'next' | 'update', value: string) =>
    change((k) => ({ added: { ...k.added, [path]: [...(k.added[path] ?? []), { id: `own-${++own}`, kind, value, words: kind === 'next' ? `New next step: ${value}` : 'Add this week’s update', accept: true, by: 'review' }] } }));
  const drop = (path: string, id: string) => change((k) => ({ added: { ...k.added, [path]: (k.added[path] ?? []).filter((x) => x.id !== id) } }));
  const tickAll = (on: boolean) => {
    for (const p of all?.projects ?? []) for (const x of p.proposals) if (x.accept !== on) set(p.path, x, { accept: on });
  };
  const leave = (path: string, items: readonly ReviewItem[]) =>
    change((k) => {
      const keys = items.map((i) => leftKey(path, i));
      return { left: keys.every((x) => k.left.includes(x)) ? k.left.filter((x) => !keys.includes(x)) : [...new Set([...k.left, ...keys])] };
    });
  const go = (step: Step) => step !== mine.step && change((k) => ({ step, been: [...new Set([...k.been, k.step])] }));

  const attempt = async (what: 'apply' | 'look', run: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    await run().catch(showError);
    setBusy('');
  };
  const lookOver = () =>
    aiReadyOrSay() &&
    attempt('look', async () => {
      const r: { draft: ReviewDraft; error?: string; added: number; left?: LeftOut } = await window.nv.reviews.lookOver(all!);
      if (r.error) return change({ note: r.error });
      const added: Mine['added'] = {};
      for (const p of r.draft.projects) {
        const now = [...(kept.added[p.path] ?? []).filter((x) => x.by !== 'assistant'), ...p.proposals.filter((x) => x.by === 'assistant')];
        if (now.length) added[p.path] = now;
      }
      change({ added, note: `${r.added ? `The assistant suggested ${plural(r.added, 'change')}. Each is marked, and off until you tick it.` : 'The assistant had nothing to add.'}${r.left ? ` ${r.left.words}` : ''}` });
      go('right');
    });

  const before = useRef(kept);
  const apply = () =>
    attempt('apply', async () => {
      const keep = (path: string, list: ReviewItem[]) => list.filter((i) => !left.has(leftKey(path, i)));
      const { from, to, title, projects } = all!;
      const well = await window.nv.noticed.ask<Well[]>('well', from).catch(() => null);
      const did = await window.nv.reviews.apply({ from, to, title, ...(well?.length && { well: well.map((w) => asMine(w.words)) }), projects: projects.map((p) => ({ ...p, changed: keep(p.path, p.changed), slipped: keep(p.path, p.slipped), chase: keep(p.path, p.chase) })) });
      before.current = kept;
      change(nothing(root, to));
      setDone(did);
      void refreshReviewStanding();
    });
  const undo = () =>
    void window.nv.reviews.undo(done!.id).then((words) => {
      toast(words);
      void refreshReviewStanding();
      change(before.current);
      setDraft(null);
      setDone(null);
      read.current = -1;
    }, showError);
  /** From the start: nothing ticked, changed, added or left out. */
  const again = () => {
    change(nothing(root));
    setDraft(null);
    setDone(null);
    setFailed('');
    read.current = -1;
  };

  return { draft: all, failed, busy, done, step: mine.step, been: mine.been, note: mine.note, left, set, add, drop, tickAll, leave, go, lookOver, apply, undo, again };
}
export type ReviewApi = ReturnType<typeof useReview>;

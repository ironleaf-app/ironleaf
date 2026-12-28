// A pencilled plan kept: the project edits that write it, made one after another on a copy so each lands where the last
// left it. They go to the project as one change, with one Undo. What can't be written is said, never dropped quietly.

import { sectionText, removeRunSheetItem, setRunSheetItem } from './layouts';
import { applyProjectEdit, type Project, type ProjectEdit } from './project-file';
import { rescheduleEdit, type ItemRef } from './project-hub';
import { setLength, setStart } from './task-plan';
import { readDay } from './timeline';
import { withAmounts } from './trial-money';
import type { Thing, TrialChange, TrialPlan } from './trial';

/** A line's words with a mark set by `how`, which works on whole task lines. */
const marked = (words: string, how: (line: string) => string) => how(`- [ ] ${words}`).slice(6);
const lineAt = (p: Project, ref: Extract<ItemRef, { kind: 'run' }>) => /^\s*[-*+]\s+\[[^\]]\]\s+(.*)$/.exec(sectionText(p, ref.section).split(/\r?\n/)[ref.line] ?? '')?.[1] ?? null;
const lineSet = (p: Project, ref: Extract<ItemRef, { kind: 'run' }>, words: string): ProjectEdit => {
  const lines = sectionText(p, ref.section).split(/\r?\n/);
  lines[ref.line] = lines[ref.line].replace(/^(\s*[-*+]\s+\[[^\]]\]\s+).*$/, (_, box: string) => box + words);
  return { kind: 'section', heading: ref.section, body: lines.join('\n') };
};

function write(p: Project, t: Thing, c: TrialChange, today: number): (ProjectEdit | null)[] {
  const ref = t.ref!;
  const step = ref.kind === 'next' ? p.next[ref.index] : null;
  const line = ref.kind === 'run' ? lineAt(p, ref) : null;
  if (c.kind === 'move') {
    const day = c.to.day === null ? null : readDay(c.to.day);
    const edits: (ProjectEdit | null)[] = [];
    if (c.to.start !== c.was.start) edits.push(step && ref.kind === 'next' ? { kind: 'change', list: 'next', index: ref.index, item: { start: c.to.start } } : line !== null && ref.kind === 'run' ? lineSet(p, ref, marked(line, (l) => setStart(l, c.to.start))) : null);
    if (c.to.day !== c.was.day && day !== null) edits.push(rescheduleEdit(p, ref, day, today));
    return edits;
  }
  if (c.kind === 'who') return [step && ref.kind === 'next' ? { kind: 'change', list: 'next', index: ref.index, item: { who: c.to } } : ref.kind === 'run' ? { kind: 'section', heading: ref.section, body: setRunSheetItem(sectionText(p, ref.section), ref.line, { who: c.to }) } : null];
  if (c.kind === 'hours') {
    // Its length is changed where it stands: a few write it after the name.
    const inWho = /⏱/u.test(step?.who ?? '');
    const say = (words: string) => marked(words, (l) => setLength(l, c.to));
    return [step && ref.kind === 'next' ? { kind: 'change', list: 'next', index: ref.index, item: inWho ? { who: say(step.who!) } : { what: say(step.what) } } : line !== null && ref.kind === 'run' ? lineSet(p, ref, say(line)) : null];
  }
  if (c.kind === 'drop') return [ref.kind === 'next' ? { kind: 'remove', list: 'next', index: ref.index } : ref.kind === 'date' ? { kind: 'remove', list: 'dates', index: ref.index } : ref.kind === 'due' ? { kind: 'set', field: 'due', value: null } : ref.kind === 'run' ? { kind: 'section', heading: ref.section, body: removeRunSheetItem(sectionText(p, ref.section), ref.line) } : null];
  return [];
}

const place = (t: Thing) => (t.ref?.kind === 'next' || t.ref?.kind === 'date' ? t.ref.index : t.ref?.kind === 'run' ? t.ref.line : 0);

/** The edits that write these changes, in the order they must go; and what of them has no place to be written. */
export function keepEdits(project: Project, plan: TrialPlan, changes: readonly TrialChange[]): { edits: ProjectEdit[]; left: TrialChange[] } {
  const p = structuredClone(project);
  const edits: ProjectEdit[] = [];
  const left: TrialChange[] = [];
  const by = new Map(plan.things.map((t) => [t.key, t]));
  const put = (e: ProjectEdit) => (applyProjectEdit(p, e), edits.push(e));
  const known = changes.flatMap((c) => (c.kind === 'add' || c.kind === 'money' ? [] : [{ c, t: by.get(c.key) }]));
  // Lines are taken out last and from the bottom, so every other line is still where the plan found it.
  const inOrder = [...known.filter((x) => x.c.kind !== 'drop'), ...known.filter((x) => x.c.kind === 'drop').sort((a, b) => (a.t && b.t ? place(b.t) - place(a.t) : 0))];
  for (const { c, t } of inOrder) {
    const these = t?.ref ? write(p, t, c, plan.today) : [null];
    if (!these.length || these.some((e) => !e)) left.push(c);
    for (const e of these) if (e) put(e);
  }
  const costs = changes.flatMap((c) => (c.kind === 'money' ? [c] : []));
  const money = costs.length ? withAmounts(p, costs) : null;
  if (money) put({ kind: 'section', ...money });
  else left.push(...costs);
  for (const c of changes) {
    if (c.kind !== 'add') continue;
    if (c.is === 'date') put({ kind: 'add', list: 'dates', item: { what: c.what, when: c.day ?? '' } });
    else {
      const what = marked(marked(c.what, (l) => setStart(l, c.start)), (l) => setLength(l, c.minutes));
      put({ kind: 'add', list: 'next', item: { what, ...(c.who ? { who: c.who } : {}), ...(c.day ? { when: c.day } : {}) } });
    }
  }
  return { edits, left };
}

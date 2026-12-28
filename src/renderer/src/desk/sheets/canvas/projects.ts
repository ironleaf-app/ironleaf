// A canvas drawn from a project, a document or every project at once: read again when the notes change, followed without
// moving what the person arranged, and written back to the project's own file when its cards are changed here.

import {
  applyItemEdit, closeUpColumn, columnAt, columnsFor, columnValue, itemWords, layoutPortfolio, parseItem, placeInGroup, RISK_LEVELS, tidyKept, withWords,
  type ItemEdit, type PortfolioGroupBy,
} from '../../../../../shared/project-canvas';
import { openProjectTasks, wantsDone } from '../../../../../shared/project-close';
import type { Project } from '../../../../../shared/project-file';
import { confirm, prompt } from '../../../components/Dialogs';
import { openMenu } from '../../../components/Menu';
import { loadPortfolio } from '../../../views/canvas/projectBoards';
import { showError, toast } from '../../../state/store';
import type { Canvas } from './board';
import type { Board, CNode } from './look';

type Field = 'status' | 'health' | 'progress';
export type Addable = 'next' | 'dates' | 'risks' | 'people';
export const ADDABLE: Record<Addable, string> = { next: 'Add a next step', dates: 'Add a key date', risks: 'Add a risk or issue', people: 'Add a person' };
const ADD_HINT: Record<Addable, string> = { next: 'What needs doing: who, by when', dates: 'When: what happens', risks: 'What could go wrong', people: 'Name: their role' };
export const sentence = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

export const projectOf = (c: Canvas) => (c.board?.neuralvault?.kind === 'project' ? c.board.neuralvault.project : undefined);
export const groupedBy = (b: Board | null): PortfolioGroupBy => (b?.neuralvault?.kind === 'portfolio' ? b.neuralvault.groupBy : 'status');

/** Reads the projects behind the canvas again and brings its cards into step. */
export function follow(c: Canvas): () => void {
  const m = c.board?.neuralvault;
  if (m?.kind !== 'project' && m?.kind !== 'portfolio') return () => {};
  let alive = true;
  const apply = () => {
    if (!alive || !c.board) return;
    const next = c.inStep(c.board);
    if (JSON.stringify(next) !== JSON.stringify(c.board)) c.commit(next, false);
  };
  const timer = setTimeout(() => {
    if (m.kind === 'project')
      window.nv.projects.view(m.project).then((v) => {
        if (!alive) return;
        c.project = v.project;
        c.set({ project: v });
        apply();
      }, () => alive && c.set({ project: null }));
    else
      loadPortfolio().then((entries) => {
        if (!alive) return;
        c.set({ entries });
        apply();
      }, showError);
  }, 120);
  return () => {
    alive = false;
    clearTimeout(timer);
  };
}

const showProject = (c: Canvas, p: Project) => {
  c.project = p;
  if (c.state.project) c.set({ project: { ...c.state.project, project: p } });
  if (c.board) c.commit(c.board, false);
};

/** A change to the project behind the canvas: shown at once, written to its file, put back if that fails. */
export function editProject(c: Canvas, edit: ItemEdit) {
  const path = projectOf(c);
  const was = c.project;
  if (!was || !path || !c.canEdit) return;
  const next = structuredClone(was);
  try {
    applyItemEdit(next, edit);
  } catch (e) {
    return showError(e);
  }
  showProject(c, next);
  window.nv.projects.canvasEdit(path, edit).then(
    (v) => {
      c.project = v.project;
      c.set({ project: v });
    },
    (e) => {
      showError(e);
      showProject(c, was);
    },
  );
}

export function itemOf(node: CNode) {
  const b = node.neuralvault;
  if (b?.part !== 'item') return null;
  const item = parseItem(b.section, node.text ?? '');
  return item ? { b, item } : null;
}
/** The words a card drawn from a project lets you change, if it has any. */
export function editableWords(node: CNode): string | null {
  if (node.neuralvault?.part === 'notes') return node.text ?? '';
  const x = itemOf(node);
  return x ? itemWords(x.b.section, x.item) : null;
}
/** Drawn from a project (a document's cards are ordinary file cards). */
export const isBoundCard = (n: CNode) => !!n.neuralvault && n.type !== 'group' && !['doc', 'section', 'task'].includes(n.neuralvault.part);

const replace = (c: Canvas, node: CNode, patch: object) => {
  const x = itemOf(node);
  if (x) editProject(c, { op: 'replace', section: x.b.section, key: x.b.key, index: x.b.index, item: { ...x.item, ...patch } as typeof x.item });
};
export const toggleStep = (c: Canvas, node: CNode) => replace(c, node, { done: !(itemOf(node)?.item as { done?: boolean })?.done });

export function pickLevel(c: Canvas, node: CNode, at: HTMLElement) {
  const now = (itemOf(node)?.item as { level?: string } | undefined)?.level;
  openMenu(at, [{ heading: 'How much it matters' }, ...RISK_LEVELS.map((l) => ({ label: sentence(l), checked: now === l, run: () => replace(c, node, { level: l }) })), { label: 'No level', checked: !now, run: () => replace(c, node, { level: undefined }) }]);
}

/** Words changed on a card drawn from the project. */
export function finishBound(c: Canvas, node: CNode, words: string) {
  if (node.neuralvault?.part === 'notes') {
    if (words !== (node.text ?? '')) editProject(c, { op: 'notes', text: words });
    return;
  }
  const x = itemOf(node);
  if (!x) return;
  const next = withWords(x.b.section, x.item, words);
  if (!next) return toast('A card can’t be left without words. To take it off the canvas, press Delete.');
  if (JSON.stringify(next) !== JSON.stringify(x.item)) editProject(c, { op: 'replace', section: x.b.section, key: x.b.key, index: x.b.index, item: next });
}

export async function addToSection(c: Canvas, section: Addable) {
  const words = await prompt(ADDABLE[section], { placeholder: ADD_HINT[section], ok: 'Add' });
  const blank = section === 'next' ? { done: false, what: '' } : section === 'dates' ? { when: '', what: '' } : section === 'people' ? { name: '' } : { what: '' };
  const item = words?.trim() ? withWords(section, blank, words) : null;
  if (item) editProject(c, { op: 'add', section, item });
}

export async function takeOut(c: Canvas, node: CNode) {
  const x = itemOf(node);
  if (!x || !(await confirm('Take it out of the project?', { message: 'It goes from the project file and its page, as well as this canvas.', ok: 'Take it out', danger: true }))) return;
  editProject(c, { op: 'remove', section: x.b.section, key: x.b.key, index: x.b.index });
}

const patchEntry = (c: Canvas, path: string, field: Field, value: unknown) => {
  const entries = c.state.entries?.map((e) => (e.path === path ? { ...e, project: { ...e.project, [field]: value === null || value === '' ? undefined : value } } : e));
  if (entries) c.set({ entries });
  if (c.project && path === projectOf(c)) c.project = { ...c.project, [field]: value === null || value === '' ? undefined : value };
  if (c.project && c.state.project) c.set({ project: { ...c.state.project, project: c.project } });
};
/** A project's health, status or progress, shown at once and written. Resolves to whether it was. */
function write(c: Canvas, path: string, field: Field, value: string | number | null): Promise<boolean> {
  patchEntry(c, path, field, value);
  return window.nv.projects.edit(path, { kind: 'set', field, value }).then(() => true, (e) => (showError(e), false));
}
function setField(c: Canvas, path: string, field: Field, value: string | number | null): Promise<boolean> {
  if (field === 'status' && wantsDone({ kind: 'set', field, value: value ?? '' })) {
    c.askDone(path);
    return Promise.resolve(false);
  }
  return write(c, path, field, value);
}

export function pickField(c: Canvas, path: string, field: Field, at: HTMLElement) {
  const p = path === projectOf(c) ? c.project : c.state.entries?.find((e) => e.path === path)?.project;
  const values = field === 'progress' ? [0, 10, 25, 50, 75, 90, 100] : field === 'health' ? ['on track', 'at risk', 'off track'] : ['idea', 'planning', 'active', 'on hold', 'done'];
  openMenu(at, values.map((v) => ({
    label: typeof v === 'number' ? `${v}%` : sentence(v),
    checked: p?.[field] === v,
    run: () => {
      const after = () => c.board && c.commit(c.board, false);
      void setField(c, path, field, v).then(after);
      after();
    },
  })));
}

/** Lays a bound canvas out afresh: the person's own cards stay, and what they took off stays off. */
export function tidy(c: Canvas, by?: PortfolioGroupBy) {
  const b = c.board;
  if (!b || !c.canEdit) return;
  const m = b.neuralvault;
  if (m?.kind === 'portfolio') {
    if (!c.state.entries || by === m.groupBy) return;
    c.commit(layoutPortfolio(c.state.entries, by ?? m.groupBy, by ? b : tidyKept(b)));
  } else c.commit(tidyKept(b));
  requestAnimationFrame(() => c.board && c.view.fit(c.board.nodes, true));
}

/** Projects dropped in another column take its status or health. Resolves to whether the board may settle as `final`. */
export async function settleColumns(c: Canvas, from: Board, final: Board, moved: Set<string>): Promise<boolean> {
  if (final.neuralvault?.kind !== 'portfolio') return true;
  const by = final.neuralvault.groupBy;
  const entries = c.state.entries ?? [];
  const writes: Promise<boolean>[] = [];
  const changed: { name: string; label: string; path: string; before: string | null }[] = [];
  for (const n of final.nodes) {
    const pb = n.neuralvault;
    if (pb?.part !== 'portfolio-project' || !moved.has(n.id)) continue;
    const orig = from.nodes.find((x) => x.id === n.id)!;
    const was = columnAt(from, orig);
    const now = columnAt(final, n);
    if (!now || now === was) continue;
    const p = entries.find((x) => x.path === pb.project)?.project;
    const value = columnValue(now);
    if (by === 'status' && value !== null && wantsDone({ kind: 'set', field: 'status', value })) {
      const project = p ?? (await window.nv.projects.view(pb.project).then((v) => v.project, () => null));
      if (project && openProjectTasks(project).length) {
        // It stays where it was until its open tasks are answered for.
        c.askDone(pb.project);
        final.nodes = final.nodes.map((x) => (x.id === n.id ? { ...x, x: orig.x, y: orig.y } : x));
        continue;
      }
    }
    writes.push(write(c, pb.project, by, value));
    const column = final.nodes.find((x) => x.neuralvault?.part === 'column' && x.neuralvault.key === now);
    if (column) {
      const spot = placeInGroup(final.nodes.filter((x) => x.id !== n.id), column, n.width, n.height);
      final.nodes = final.nodes.map((x) => (x.id === n.id ? { ...n, x: spot.x, y: spot.y } : x.id === column.id ? spot.group : x));
    }
    if (was) final.nodes = closeUpColumn(final.nodes, was);
    changed.push({ name: p?.name ?? 'The project', label: columnsFor(by, entries).find((x) => x.key === now)?.label ?? now, path: pb.project, before: (by === 'health' ? p?.health : p?.status) ?? null });
  }
  if ((await Promise.all(writes)).some((ok) => !ok)) {
    for (const m of changed) patchEntry(c, m.path, by, m.before);
    return false;
  }
  for (const m of changed) toast(`${m.name} is now ${m.label.toLowerCase()}.`, { label: 'Undo', run: () => void write(c, m.path, by, m.before).then(() => c.board && c.commit(c.board, false)) });
  return true;
}

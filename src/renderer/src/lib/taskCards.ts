// Live task cards on a canvas (3.1 links3, 10 Dec 2026): a task dragged from the Tasks view, its board or a query block
// lands as a card that stays the task. The card is an ordinary JSON Canvas text card ("- [ ] Call Sam [[Note]]", so
// other readers still see the task) carrying a `neuralvault` binding to where the task is written; Ironleaf draws it
// live from the task list and ticks it through the one task write (window.nv.tasks.tick).

export const TASK_CARD_MIME = 'application/x-nv-task-card';

export interface DraggedTask {
  path: string;
  line: number;
  /** The words after the box, as written (finds the line again when lines move). */
  text: string;
  /** The words to show. */
  words: string;
  done?: boolean;
}

/** A task put on a drag: the card's own kind, and the task line as plain words for anywhere else. */
export function setTaskDrag(dt: DataTransfer, t: DraggedTask): void {
  dt.setData(TASK_CARD_MIME, JSON.stringify({ path: t.path, line: t.line, text: t.text, words: t.words, done: !!t.done }));
  dt.setData('text/plain', `- [${t.done ? 'x' : ' '}] ${t.words}`);
  dt.effectAllowed = 'copyMove';
}

/** An element (a query block's task row) that carries its task when dragged. */
export function taskDraggable(el: HTMLElement, t: DraggedTask): void {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => e.dataTransfer && setTaskDrag(e.dataTransfer, t));
}

/** The task on a drop, checked; null when it carries none. */
export function readTaskDrag(dt: DataTransfer): DraggedTask | null {
  try {
    const raw = JSON.parse(dt.getData(TASK_CARD_MIME) || 'null') as Partial<DraggedTask> | null;
    if (!raw || typeof raw.path !== 'string' || !raw.path || typeof raw.text !== 'string') return null;
    return { path: raw.path.slice(0, 1000), line: Number.isInteger(raw.line) && raw.line! >= 0 ? raw.line! : 0, text: raw.text.slice(0, 2000), words: typeof raw.words === 'string' ? raw.words.slice(0, 500) : raw.text.slice(0, 500), done: raw.done === true };
  } catch {
    return null;
  }
}

/** The card for a task, centred where it was dropped. */
export function taskCardNode(t: DraggedTask, at: { x: number; y: number }): { type: 'text'; text: string; x: number; y: number; width: number; height: number; neuralvault: { part: 'task'; path: string; line: number; text: string } } {
  const note = t.path.replace(/\.md$/i, '');
  return {
    type: 'text',
    text: `- [${t.done ? 'x' : ' '}] ${t.words} [[${note}]]`,
    x: Math.round(at.x - 170),
    y: Math.round(at.y - 50),
    width: 340,
    height: 116,
    neuralvault: { part: 'task', path: t.path, line: t.line, text: t.text },
  };
}

/** The task a card stands for, in today's task list: the same words in the same note first, then the same line. */
export function findCardTask<T extends { path: string; line: number; text: string }>(tasks: readonly T[], b: { path: string; line: number; text: string }): T | null {
  const inNote = tasks.filter((t) => t.path === b.path);
  return inNote.find((t) => t.text === b.text && t.line === b.line) ?? inNote.find((t) => t.text === b.text) ?? inNote.find((t) => t.line === b.line && t.text.slice(0, 24) === b.text.slice(0, 24)) ?? null;
}

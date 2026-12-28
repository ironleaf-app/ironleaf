// A ```tasks block drawn as a live list (3.1, 9 Dec 2026; src/shared/task-query.ts): in Live Preview
// (editor/widgets.ts TaskBlockWidget) and Reading (lib/hydrate.ts), the same rows. The tasks come from the app's task
// index (window.nv.tasks.view(), the Tasks view's own), ticking goes through the same task write, and the note's name
// opens the note. Nothing is copied into the note: the block's words stay its query.

import { parseTaskQuery, rowDay, runTaskQuery } from '../../../shared/task-query';
import type { TasksView } from '../../../main/tasks';
import { openPath } from '../state/actions';
import { getState, showError, toast } from '../state/store';

let kept: { at: number; view: Promise<TasksView> } | null = null;
/** The task index, asked once for every block drawn at the same moment. */
function tasksNow(fresh = false): Promise<TasksView> {
  if (!fresh && kept && Date.now() - kept.at < 4000) return kept.view;
  const view = window.nv.tasks.view();
  kept = { at: Date.now(), view };
  view.catch(() => (kept = null));
  return view;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** Fills a box with the block's list (a heading line, the rows, and any lines not understood). */
export async function fillTaskBlock(box: HTMLElement, source: string, fresh = false): Promise<void> {
  box.classList.add('tq-block');
  box.dataset.src = source;
  let view: TasksView;
  try {
    view = await tasksNow(fresh);
  } catch {
    box.replaceChildren(el('p', 'tq-none', 'The tasks couldn’t be read just now.'));
    return;
  }
  if (box.dataset.src !== source) return;
  const q = parseTaskQuery(source, view.today);
  const { tasks, total } = runTaskQuery(view.tasks, q, view.today);
  const head = el('div', 'tq-head');
  const title = el('span', 'tq-title', 'Tasks');
  const count = el('span', 'tq-count', String(total));
  const said = el('span', 'tq-query', source.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join(', ') || 'Every task');
  head.append(title, count, said);
  const out: HTMLElement[] = [head];
  if (!tasks.length) out.push(el('p', 'tq-none', q.rules.length ? 'No tasks match.' : 'No tasks yet.'));
  else {
    const list = el('ul', 'tq-list');
    list.setAttribute('role', 'list');
    const canEdit = getState().canEdit;
    for (const t of tasks) {
      const row = el('li', `tq-row${t.done ? ' is-done' : ''}`);
      const box2 = el('input', 'tq-check');
      box2.type = 'checkbox';
      box2.checked = t.done;
      box2.disabled = !canEdit;
      box2.setAttribute('aria-label', `${t.done ? 'Not done' : 'Done'}: ${t.words}`);
      box2.addEventListener('mousedown', (e) => e.stopPropagation());
      box2.addEventListener('click', (e) => {
        e.stopPropagation();
        box2.disabled = true;
        void window.nv.tasks
          .tick(t.path, t.line, t.text, box2.checked)
          .then((r) => {
            toast(r.words);
            return fillTaskBlock(box, source, true);
          })
          .catch((err) => {
            box2.checked = !box2.checked;
            box2.disabled = false;
            showError(err);
          });
      });
      const words = el('span', 'tq-words', t.words);
      const note = el('button', 'tq-note', t.projectName ?? t.title);
      note.type = 'button';
      note.title = `Open ${t.path}`;
      note.addEventListener('mousedown', (e) => e.stopPropagation());
      note.addEventListener('click', (e) => {
        e.stopPropagation();
        openPath(t.path);
      });
      const day = rowDay(t.due, view.today);
      row.append(box2, words, note);
      if (day.words) row.append(el('span', `tq-day is-${day.tone}`, day.words));
      list.append(row);
    }
    out.push(list);
    if (total > tasks.length) out.push(el('p', 'tq-more', `${total - tasks.length} more not shown. Add “limit 100” to see more.`));
  }
  if (q.unread.length) out.push(el('p', 'tq-unread', `Not understood: ${q.unread.join(', ')}. Try “not done”, “due before tomorrow”, “path includes Projects”, “tag #client” or “sort by due”.`));
  box.replaceChildren(...out);
}

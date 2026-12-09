// A live task card on a canvas (3.1 links3, 10 Dec 2026; lib/taskCards.ts): the task as it is now in its note, its
// box ticked here through the one task write, its due day, and a link to the note it is written in. A task gone from its
// note says so, and the card keeps its last words.

import { useEffect, useState } from 'react';
import type { VaultTask } from '../../../../shared/tasks';
import { findCardTask } from '../../lib/taskCards';
import { dueDayWords } from '../../../../shared/hub';
import { Icon } from '../../components/Icon';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';

// One task list for every card on every board, read again when the notes change.
let kept: { revision: number; at: Promise<{ today: string; tasks: VaultTask[] }> } | null = null;
function taskList(revision: number): Promise<{ today: string; tasks: VaultTask[] }> {
  if (!kept || kept.revision !== revision) kept = { revision, at: window.nv.tasks.view().then((v) => ({ today: v.today, tasks: v.tasks }), () => ({ today: '', tasks: [] })) };
  return kept.at;
}

export function TaskCardFace({ binding, fallback, canEdit }: { binding: { path: string; line: number; text: string }; fallback: string; canEdit: boolean }) {
  const revision = useApp((s) => s.revision);
  const [state, setState] = useState<{ task: VaultTask | null; today: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void taskList(revision).then((l) => live && setState({ task: findCardTask(l.tasks, binding), today: l.today }));
    return () => void (live = false);
  }, [revision, binding.path, binding.line, binding.text]);
  const t = state?.task ?? null;
  const words = t?.words ?? fallback.replace(/^\s*-\s*\[[^\]]\]\s*/, '').replace(/\s*\[\[[^\]]*\]\]\s*$/, '');
  const note = A.titleOf(binding.path);
  const done = !!t?.done;
  const tick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!t || busy) return;
    setBusy(true);
    void window.nv.tasks
      .tick(t.path, t.line, t.text, !done)
      .then((r) => {
        kept = null;
        setState((s) => (s && s.task ? { ...s, task: { ...s.task, done: !done } } : s));
        toast(r.words || (done ? 'Not done.' : 'Done.'));
      }, showError)
      .finally(() => setBusy(false));
  };
  const late = !!t && !done && !!t.due && !!state?.today && t.due < state.today;
  return (
    <div className={`tc-card${done ? ' is-done' : ''}${state && !t ? ' is-gone' : ''}`}>
      <div className="tc-top">
        <button type="button" className={`check tc-check${done ? ' done' : ''}`} role="checkbox" aria-checked={done} aria-label={done ? `Mark “${words}” not done` : `Mark “${words}” done`} title={!t ? 'This task isn’t in its note any more' : done ? 'Not done' : 'Done'} disabled={!canEdit || !t || busy} onPointerDown={(e) => e.stopPropagation()} onClick={tick}>
          {done ? <Icon name="check" size={12} /> : null}
        </button>
        <span className="tc-words">{words}</span>
      </div>
      <div className="tc-foot">
        <button type="button" className="tc-note" title={`Open ${note} at the task`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), A.openPath(binding.path, { line: t?.line ?? binding.line, span: 0, where: e.ctrlKey || e.metaKey ? 'tab' : 'current' }))}>
          <Icon name="file" size={11} />
          <span>{note}</span>
        </button>
        {state && !t && <span className="tc-chip is-gone">Not in its note now</span>}
        {t?.due && !done && <span className={`tc-chip${late ? ' is-late' : ''}`}>{dueDayWords(t.due, state!.today)}</span>}
        {t?.projectName && <span className="tc-chip is-project">{t.projectName}</span>}
        <span className="tc-kind" aria-hidden="true">
          <Icon name="task" size={11} /> Task
        </span>
      </div>
    </div>
  );
}

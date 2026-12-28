// What is behind a figure: the tasks or notes it counts, or a chart's own figures in a table.

import { useState } from 'react';
import { friendlyRelativeDate, type DashDrillItem } from '../../../../../shared/dash-query';
import { plural } from '../../../../../shared/words';
import { isoOf } from '../../../../../shared/hub';
import * as A from '../../../state/actions';
import { showError, useApp } from '../../../state/store';
import { Btn, None, Row, Rows, Slip, Tick } from '../../kit/parts';
import { useStep } from '../view/Lines';
import { nameOf } from '../view/values';

export interface Found {
  name: string;
  items: DashDrillItem[];
  /** A chart's figures: a line for each point, its items one press away. */
  figures?: { heads: string[]; lines: { label: string; cells: string[]; items: DashDrillItem[] }[] };
}

/** Ticking off a task seen on a dashboard, with Undo. */
export async function tickTask(t: { path: string; line?: number; taskText?: string; done?: boolean; title: string }, done: boolean, after: () => void): Promise<void> {
  if (t.line === undefined || !t.taskText) return;
  try {
    await window.nv.tasks.tick(t.path, t.line, t.taskText, done);
    after();
  } catch (err) {
    showError(err);
  }
}

export function FoundSlip({ found, onClose, onChanged }: { found: Found; onClose(): void; onChanged(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [line, setLine] = useState<{ label: string; items: DashDrillItem[] } | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const items = line?.items ?? found.items;
  const [n, more] = useStep(items.length);
  const figures = line ? undefined : found.figures;
  const noun = items.length && items.every((i) => i.kind === 'task') ? 'task' : 'note';
  return (
    <Slip wide onClose={onClose} name={found.name}>
      <div className="d-slip-in">
        <h2>{line ? line.label : found.name}</h2>
        <p className="d-slip-say">{figures ? 'Every figure in the chart. Press a name for what it counts.' : `${plural(items.length, noun)} behind this.`}</p>
        {figures ? (
          <table className="d-table rc-figures">
            <thead><tr>{figures.heads.map((h, i) => <th key={h} scope="col" data-n={i > 0 || undefined}>{h}</th>)}</tr></thead>
            <tbody>{figures.lines.map((l) => <tr key={l.label}><th scope="row"><button type="button" className="d-link" onClick={() => setLine(l)}>{l.label}</button></th>{l.cells.map((c, i) => <td key={i} data-n>{c}</td>)}</tr>)}</tbody>
          </table>
        ) : items.length ? (
          <Rows name={found.name}>
            {items.slice(0, n).map((t) => {
              const done = ticked[t.id] ?? !!t.done;
              return (
                <Row
                  key={t.id}
                  name={nameOf(t.title, !!t.due)}
                  say={[t.project, t.owner].filter(Boolean).join(', ')}
                  aside={t.due ? friendlyRelativeDate(t.due) : undefined}
                  late={!done && !!t.due && t.due < isoOf(new Date())}
                  done={done}
                  tick={t.kind === 'task' && <Tick on={done} name={t.title} disabled={!canEdit} onChange={(on) => (setTicked((x) => ({ ...x, [t.id]: on })), void tickTask(t, on, onChanged))} />}
                  onOpen={(e) => (A.openPath(t.path, { where: A.whereOf(e), line: t.line, reuse: true }), onClose())}
                />
              );
            })}
          </Rows>
        ) : <None title="Nothing is behind this yet." />}
        {!figures && more}
        <div className="d-slip-acts">
          {line && <Btn kind="quiet" onClick={() => setLine(null)}>Back to the figures</Btn>}
          <span className="d-gap" />
          <Btn onClick={onClose}>Close</Btn>
        </div>
      </div>
    </Slip>
  );
}

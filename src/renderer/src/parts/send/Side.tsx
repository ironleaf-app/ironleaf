// Everyone's answers side by side: one table, to look at here or to put in a note.

import { useState } from 'react';
import { shapeFor, sideBySide, sideTable, type SideShape } from '../../../../shared/send-say';
import { Btn, PickOne, Slip } from '../../desk/kit/parts';
import { newNote, openPath } from '../../state/actions';
import { docs } from '../../state/docs';
import { editorsOf } from '../../state/layout';
import { getState, showError, toast } from '../../state/store';
import { sentNote } from './laid';
import { useSend } from './state';

export function Side({ id, onClose }: { id: string; onClose(): void }) {
  const r = useSend(id);
  const [shape, setShape] = useState<SideShape>(() => (r ? shapeFor(sentNote(r)) : 'people'));
  if (!r) return null;
  const side = sideBySide(sentNote(r), r.back, shape);
  const [head, ...rows] = side.rows;
  const words = `## Answers side by side\n\n${sideTable(side)}\n`;
  const here = async (): Promise<void> => {
    try {
      const was = await docs.acquire(r.note);
      try {
        const text = docs.text(r.note) ?? was;
        const lineEnd = text.includes('\r\n') ? '\r\n' : '\n';
        const insert = `${text.trim() ? (/\n\s*\n$/.test(text) ? '' : /\n$/.test(text) ? '\n' : '\n\n') : ''}${words}`.replace(/\n/g, lineEnd);
        const view = editorsOf(r.note)[0]?.view();
        const end = view?.state.doc.length ?? 0;
        if (view) view.dispatch({ changes: { from: end, insert: insert.replace(/\r\n/g, '\n') }, selection: { anchor: end + insert.length - insert.trimStart().length }, scrollIntoView: true, userEvent: 'input' });
        else docs.update(r.note, text + insert, 'answer');
        await docs.flush(r.note);
      } finally {
        docs.release(r.note);
      }
      onClose();
      openPath(r.note);
      toast('The table is at the end of the note.');
    } catch (err) {
      showError(err);
    }
  };
  const apart = (): void => {
    onClose();
    void newNote(undefined, 'tab', `# ${r.title}: answers side by side\n\n${sideTable(side)}\n`, `${r.title} answers`);
  };
  return (
    <Slip wide onClose={onClose} name="Answers side by side" className="x-send-side">
      <div className="d-slip-in">
        <h2>Answers to “{r.title}”</h2>
        <PickOne name="Down the side" value={shape} of={[{ id: 'people', label: 'A row for each person' }, { id: 'questions', label: 'A row for each question' }]} onChange={setShape} />
        <div className="x-send-table" tabIndex={0} role="region" aria-label="The table">
          <table data-sums={side.sums ?? undefined}>
            <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
            <tbody>{rows.map((row, y) => <tr key={y}>{row.map((cell, x) => (x ? <td key={x}>{cell}</td> : <th key={x} scope="row">{cell}</th>))}</tr>)}</tbody>
          </table>
        </div>
        {side.unsaid.length > 0 && <p className="x-send-unsaid">Nobody has answered {side.unsaid.slice(0, 6).map((q) => `“${q}”`).join(', ')}{side.unsaid.length > 6 && ` and ${side.unsaid.length - 6} more`}.</p>}
        <div className="d-slip-acts">
          <Btn onClick={onClose}>Close</Btn>
          {getState().canEdit && <Btn onClick={apart}>Make a new note of it</Btn>}
          {getState().canEdit && <Btn kind="main" onClick={() => void here()}>Put it in the note</Btn>}
        </div>
      </div>
    </Slip>
  );
}

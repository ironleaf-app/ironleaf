// A project's log (notes of type: log), as its last days in a table, and a slip to write today's.

import { useState } from 'react';
import { entriesOf, formFields, keyLabel, type LogNote } from '../../../../../shared/layouts';
import { addLogEntry } from '../../../state/layoutLogs';
import { Btn, Field, Part, Slip, Tool } from '../../kit/parts';
import * as A from '../../../state/actions';
import { dayWords } from './say';

export function Log({ logs, project, path, today, canEdit }: { logs: LogNote[]; project: string; path: string; today: number; canEdit: boolean }) {
  const [writing, setWriting] = useState(false);
  const [all, setAll] = useState(false);
  const fields = formFields(logs[0]);
  const days = entriesOf(logs).reverse();
  const shown = all ? days : days.slice(0, 7);
  const value = (e: (typeof days)[number], name: string) => Object.entries(e.values).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
  return (
    <Part name="Log" count={days.length || undefined} acts={<>{canEdit && <Tool icon="plus" name="Write today’s" onClick={() => setWriting(true)} />}{logs[0].path && <Tool icon="forward" name="Open the log" onClick={(e) => A.openPath(logs[0].path!, { where: A.whereOf(e) })} />}</>}>
      {days.length ? (
        <div className="d-table-box">
          <table className="d-table">
            <thead><tr><th>Day</th>{fields.map((f) => <th key={f.name} data-n={f.kind === 'number' || undefined}>{keyLabel(f.name)}</th>)}</tr></thead>
            <tbody>{shown.map((e) => <tr key={e.date}><td>{e.label || dayWords(e.date, today)}</td>{fields.map((f) => { const v = value(e, f.name); return <td key={f.name} data-n={f.kind === 'number' || undefined}>{v ? (v.kind === 'yes' ? (v.yes ? 'Yes' : 'No') : v.text) : ''}</td>; })}</tr>)}</tbody>
          </table>
        </div>
      ) : <p className="d-said">Nothing written in it yet.</p>}
      {shown.length < days.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {days.length}</Btn>}
      {writing && (
        <Slip onClose={() => setWriting(false)} name="Write today’s">
          <form className="d-slip-in" onSubmit={(e) => {
            e.preventDefault();
            const values = Object.fromEntries([...new FormData(e.currentTarget).entries()].map(([k, v]) => [k, String(v)]).filter(([, v]) => v.trim()));
            void addLogEntry({ project, projectPath: path, log: logs[0].path, entry: { values } }).then((ok) => ok && setWriting(false));
          }}>
            <h2>Today in {project}</h2>
            <div className="d-form">
              {fields.map((f, i) => (
                <Field key={f.name} name={`${keyLabel(f.name)}${f.unit ? `, ${f.unit}` : ''}`}>
                  {f.kind === 'yes' ? <select className="d-box" name={f.name} defaultValue=""><option value="">Not said</option><option value="Y">Yes</option><option value="N">No</option></select> : <input className="d-box" name={f.name} inputMode={f.kind === 'number' ? 'decimal' : undefined} autoFocus={i === 0} />}
                </Field>
              ))}
            </div>
            <div className="d-slip-acts"><Btn kind="quiet" onClick={() => setWriting(false)}>Cancel</Btn><Btn kind="main" type="submit">Keep it</Btn></div>
          </form>
        </Slip>
      )}
    </Part>
  );
}

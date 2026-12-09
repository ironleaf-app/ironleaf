// Settings › Home › Rules (3.1 wave B, #4; src/shared/rules.ts): the off switch, the rules in plain words with Remove,
// two ways to add one, and what they did lately. Kept in the vault (main/rules.ts). Local only, no AI step.

import { useEffect, useState } from 'react';
import { ruleWords, type Rule, type RulesFile } from '../../../shared/rules';
import { choose, form } from './Dialogs';
import { showError, toast } from '../state/store';
import { Row, Toggle } from './Settings';

export function RulesRows() {
  const [r, setR] = useState<RulesFile | null>(null);
  useEffect(() => {
    window.nv.waveB.rules().then(setR, () => undefined);
  }, []);
  if (!r) return null;
  const save = (patch: Partial<RulesFile>) => void window.nv.waveB.rulesSave(patch).then(setR, showError);
  const add = async () => {
    const kind = await choose('Add a rule', [
      { id: 'task-ticked', label: 'When a tagged task is ticked…', primary: true },
      { id: 'note-made', label: 'When a note is made in a folder…' },
    ]);
    if (!kind) return;
    const id = Math.random().toString(36).slice(2, 8);
    let rule: Rule | null = null;
    if (kind === 'task-ticked') {
      const a = await form('When a tagged task is ticked', { message: 'Add a line to a note. {{task}}, {{date}} and {{note}} are filled in.', fields: [{ id: 'tag', label: 'Tag', placeholder: 'invoice' }, { id: 'note', label: 'Add a line to', placeholder: 'Money log' }, { id: 'line', label: 'The line', value: '- {{task}} ({{date}}, from {{note}})' }], ok: 'Add the rule' });
      if (a?.values.tag && a.values.note) rule = { id, when: 'task-ticked', tag: a.values.tag, then: 'add-line', note: a.values.note, line: a.values.line || '- {{task}} ({{date}})' };
    } else {
      const a = await form('When a note is made in a folder', { message: 'Apply a template while the new note is still empty.', fields: [{ id: 'folder', label: 'Folder', placeholder: 'Meetings' }, { id: 'template', label: 'Template', placeholder: 'Notes/Meeting notes' }], ok: 'Add the rule' });
      if (a?.values.folder && a.values.template) rule = { id, when: 'note-made', folder: a.values.folder, then: 'apply-template', template: a.values.template };
    }
    if (!rule) return;
    save({ rules: [...r.rules, rule] });
    toast('Rule added.');
  };
  return (
    <>
      <h3>Rules</h3>
      <Row title="Rules" hint="Small rules that run on this PC when you tick a task or make a note. Each run is listed below.">
        <Toggle label="Rules" value={r.on} onChange={(on) => save({ on })} />
      </Row>
      <Row title="Your rules" stacked hint={r.rules.length ? undefined : 'None yet. For example: when a task tagged #invoice is ticked, add a line to “Money log”.'}>
        <div className="wb-rules">
          {r.rules.map((x) => (
            <div key={x.id} className={`wb-rule${r.on ? '' : ' is-off'}`}>
              <span className="wb-rule-words">{ruleWords(x)}</span>
              <button type="button" className="btn quiet small" onClick={() => save({ rules: r.rules.filter((y) => y.id !== x.id) })}>
                Remove
              </button>
            </div>
          ))}
          <button type="button" className="btn small wb-rule-add" onClick={() => void add()}>
            Add a rule…
          </button>
        </div>
      </Row>
      {r.log.length > 0 && (
        <Row title="Rules activity" stacked hint="What the rules did lately, newest first.">
          <ul className="wb-rule-log">
            {r.log.toReversed().slice(0, 12).map((l, i) => (
              <li key={`${l.at}-${i}`}>
                <time>{new Date(l.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>
                <span>{l.words}</span>
              </li>
            ))}
          </ul>
        </Row>
      )}
    </>
  );
}

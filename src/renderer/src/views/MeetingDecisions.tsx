import { isEnterKey } from '../lib/enterKey';
import { useMeetingDraft } from './meeting/useMeetingDraft';
// The meeting note's Decisions (t248, 12 Nov 2026): beside its Tasks and Questions, the same rows
// the Meetings room reads, logged in one wording ("Log decision", as the project page says it).
import { Icon } from '../components/Icon';
import * as A from '../state/actions';
import { workCall, workDid } from '../state/workModules';
import { useMeetingModel } from './meeting/useMeetingModel';

export function MeetingDecisions({ path, text, canEdit }: { path: string; text: string; canEdit: boolean }) {
  const { ctx, model } = useMeetingModel(path, text);
  const { value: adding, setValue: setAdding, save } = useMeetingDraft();
  if (!ctx) return null;
  if (!ctx.meeting) return null;
  if (!model) return null;
  const decisions = model.decisions;
  const projectPath = model.projectPath ?? A.projectPathByName(model.project);
  const add = () => save((t) => workDid(workCall('meetings', 'add-item', path, 'decision', t)));
  return (
    <section className="mt-panel open" aria-label="Decisions in this note">
      <div className="mt-head" aria-hidden="true">
        <span className="mt-head-icon">
          <Icon name="check" size={14} />
        </span>
        <span className="mt-head-words">
          <strong>Decisions · {decisions.length}</strong>
        </span>
      </div>
      <div className="mt-body">
        {decisions.length ? (
          <div style={{ padding: '6px 14px 6px 12px' }}>
            {decisions.map((x) => (
              <div key={`${x.line}:${x.text}`} className="drow">
                <span className="check done" aria-hidden="true">✓</span>
                {/* Each decision opens at its line (3.1 links); Ctrl or Cmd in a new tab. */}
                <button type="button" className="ln-link" style={{ minWidth: 0, overflowWrap: 'break-word' }} title="Go to it in the note" onClick={(e) => A.openAtLine(path, x.line, A.whereOf(e))}>{x.text}</button>
              </div>
            ))}
          </div>
        ) : null}
        {/* The project's whole list, one step away (3.1 links). */}
        {projectPath && (
          <p className="vsub" style={{ margin: '0 14px 6px 42px' }}>
            <button type="button" className="ln-link" title="Ctrl+click: in a new tab" onClick={(e) => A.openProjectAt(projectPath, 'decisions', A.whereOf(e))}>
              All decisions in {model.project}
            </button>
          </p>
        )}
        {decisions.length ? null : (
          <p className="vsub" style={{ margin: '6px 14px 6px 42px' }}>No decisions yet. They land here as you make them.</p>
        )}
        {canEdit && (
          <div className="mt-foot">
            <div className="w2b-add" style={{ marginTop: 0, flex: '1 1 100%' }}>
              <Icon name="plus" size={12} />
              <input value={adding} placeholder="Log decision" aria-label="Log decision" onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => isEnterKey(e) && (e.preventDefault(), void add())} onBlur={() => void add()} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

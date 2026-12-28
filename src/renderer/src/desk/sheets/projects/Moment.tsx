// What a project asks for now and then: what its notes say that its page doesn't yet, and the few checks of the stage it
// is at, with the report that closes it.

import { useMemo, useState } from 'react';
import { capProposals, type CatchProposal } from '../../../../../shared/project-checks';
import { checklistEdit, closeOutName, closeOutReport, STAGE_LINES, STAGE_WORDS, STAGES, stageChecklists, stageKey, stageOf, type Stage as At } from '../../../../../shared/project-hub';
import * as A from '../../../state/actions';
import { askInChat } from '../../../state/chat';
import { docs } from '../../../state/docs';
import { useDismissedKeys, useProjectCheckState } from '../../../state/projectChecks';
import { loadNotes, showError, toast, useApp } from '../../../state/store';
import { Legs } from '../../kit/figures';
import { Btn, Part, Row, Rows, Tick, Tool } from '../../kit/parts';
import { saidName } from '../../work/notes';
import { AddLine, Entry, plain } from './edit';
import { heldBy } from './held';
import { dayWords } from './say';
import type { ProjectApi } from './useProject';
import { useAi } from '../../../state/ai';

/** Words as they are compared: no marks, no capitals, no stop at the end. */
export const alike = (words: string) => plain(words).toLowerCase().replace(/[.\s]+$/, '');

export function Found({ api, path, told }: { api: ProjectApi; path: string; told: ReadonlySet<string> }) {
  const state = useProjectCheckState(path, api.view!.version);
  const left = useDismissedKeys(path);
  const waiting = (state?.proposals ?? []).filter((p) => !left.has(p.key) && !told.has(alike(p.what)));
  const { shown, more } = capProposals(waiting);
  if (!waiting.length || !api.canEdit) return null;
  const add = (p: CatchProposal) => void api.edit(p.kind === 'decision' ? { kind: 'add', list: 'decisions', item: { what: p.what } } : { kind: 'add', list: 'next', item: { what: p.what, ...(p.who ? { who: p.who } : {}), ...(p.when ? { when: p.when } : {}) } });
  const drop = (keys: string[]) => {
    left.dismissAll(keys);
    toast(keys.length === 1 ? 'Left as it is.' : 'All left as they are.', { label: 'Undo', run: () => left.restore(keys) });
  };
  return (
    <Part name="In its notes, not here yet" count={waiting.length} acts={<Btn kind="quiet" onClick={() => drop(waiting.map((p) => p.key))}>Leave them all</Btn>}>
      <Rows name="In its notes, not here yet" className="pj-found">
        {shown.map((p) => (
          <Row
            key={p.key}
            name={plain(p.what)}
            facts={<><span>{p.kind === 'decision' ? 'A decision' : 'A step'}</span>{p.who && <span>{p.who}</span>}{p.when && <span>By {dayWords(p.when, api.today, false)}</span>}<button type="button" className="d-who" onClick={(e) => A.openPath(p.path, { where: A.whereOf(e) })}>From {saidName({ title: p.from })}</button></>}
            aside={<><Btn kind="quiet" onClick={() => add(p)}>Add it</Btn><Btn kind="quiet" onClick={() => drop([p.key])}>Leave it</Btn></>}
          />
        ))}
      </Rows>
      {more > 0 && <p className="d-said">{more} more after these.</p>}
    </Part>
  );
}

/** A stage as the board and the rest of the app say it. */
const SAID: Record<At, string> = { ...STAGE_WORDS, active: 'Under way' };

/** The five stages along the top of the page, and how much of what each asks is done. */
export function StageLine({ api, value, onPick }: { api: ProjectApi; value: At | null; onPick(stage: At): void }) {
  const { project: p, props } = api.view!;
  const now = STAGES.indexOf(stageOf(props, p));
  const lists = useMemo(() => stageChecklists(p), [p]);
  return (
    <Legs
      name="The stage it is at"
      value={value ?? undefined}
      onPick={onPick}
      of={lists.map((l, i) => {
        const done = l.items.filter((x) => x.done).length;
        // Checks nobody has written down or ticked say nothing about a stage that is over.
        const say = !l.items.length || (!l.written && i < now) ? '' : done ? `${done} of ${l.items.length} checks` : `${l.items.length} ${l.items.length === 1 ? 'check' : 'checks'}`;
        return { id: l.stage, name: SAID[l.stage], is: i < now || STAGES[now] === 'done' ? 'done' : i === now ? 'now' : 'next', part: l.items.length ? done / l.items.length : 0, say };
      })}
    />
  );
}

/** What a stage asks, ticked where it stands: the stage the project is at, or the one pressed on the line above. */
export function Stage({ api, path, of, onShut }: { api: ProjectApi; path: string; of?: At | null; onShut?(): void }) {
  const { view, files, canEdit, edit, today, agents } = api;
  const p = view!.project;
  const byPath = useApp((s) => s.byPath);
  const vault = useApp((s) => s.files);
  const [adding, setAdding] = useState(false);
  const at = stageOf(view!.props, p);
  const stage = of ?? at;
  const list = useMemo(() => stageChecklists(p).find((l) => l.stage === stage)!, [p, stage]);
  const next: At | undefined = stage === at ? STAGES[STAGES.indexOf(at) + 1] : stage;
  const move = canEdit && next && <Btn kind="quiet" onClick={() => void edit({ kind: 'stage', stage: next, key: stageKey(view!.props) })}>{stage === at ? 'Move to' : 'Move it to'} {SAID[next].toLowerCase()}</Btn>;
  const shut = onShut && <Tool icon="close" name="Put it away" onClick={onShut} />;
  const report = view!.notes.find((n) => /close-out report$/i.test(n.title));
  const run = (change: Parameters<typeof checklistEdit>[1]) => {
    const e = checklistEdit(p, change);
    if (e) void edit(e);
  };
  const write = async () => {
    try {
      const all = heldBy(view!, files, vault.map((f) => f.rel), agents?.delivered ?? [], byPath);
      const held = [...all.files, ...all.notes];
      const text = closeOutReport({ project: p, props: view!.props, today, files: held.map((h) => ({ path: h.path ?? h.rel, name: h.name, modified: h.at || undefined, ...(h.pinned ? { pinned: true } : {}), ...(h.path && !h.rel ? { note: true } : {}) })) });
      if (report) await docs.flush(report.path);
      const made = report ? (await window.nv.notes.write(report.path, text), report.path) : await window.nv.files.create(A.folderOf(path), closeOutName(p.name), '.md', text);
      await loadNotes();
      A.openPath(made, { where: 'tab' });
      toast('Written from the project. Check it, and add what you learned.');
    } catch (err) {
      showError(err);
    }
  };
  const ai = useAi();
  const polish = () => report && askInChat(`Read the close-out report [[${report.title}]] for the project [[${p.name}]] and improve its wording so it reads well for a manager: keep every fact, date and name exactly as written, add nothing that isn't in the project, and fill "What went well" and "What we would do differently" only from what the project's own notes say. Show me the changes before making them.`, report.path);
  const closing = (stage === 'closing' || stage === 'done') && (
    <div className="pj-ask">
      <p>{report ? 'Its close-out report is written.' : 'A close-out report says what was delivered, what was decided and what is left, written from this page.'}</p>
      {report && <Btn onClick={(e) => A.openPath(report.path, { where: A.whereOf(e) })}>Open the report</Btn>}
      {canEdit && <Btn kind={report ? 'quiet' : undefined} onClick={() => void write()}>{report ? 'Write it again' : 'Write the report'}</Btn>}
      {ai && report && canEdit && <Btn kind="quiet" onClick={polish}>Polish the words</Btn>}
    </div>
  );
  if (stage === 'done') return <Part name="Closing it off" acts={<>{at !== 'done' && move}{shut}</>}>{closing}</Part>;
  return (
    <Part name={stage === 'active' ? 'Regular checks' : `${SAID[stage]} checks`} count={`${list.items.filter((i) => i.done).length} of ${list.items.length}`} acts={<>{move}{canEdit && <Tool icon="plus" name="Add a check" onClick={() => setAdding(true)} />}{shut}</>}>
      <p className="d-said">{STAGE_LINES[stage]}</p>
      <Rows name={`${SAID[stage]} checks`} className="pj-words pj-checks">
        {list.items.map((it, index) => (
          <Entry
            key={`${index}${it.what}`}
            at={`stage:${index}`}
            name="Check"
            from={path}
            words={it.what}
            done={it.done}
            tick={<Tick on={it.done} name={it.what} disabled={!canEdit} onChange={() => run({ kind: 'toggle', stage, index })} />}
            onWords={canEdit ? (what) => run({ kind: 'rename', stage, index, what }) : undefined}
            menu={canEdit ? () => [{ label: 'Take it out', icon: 'trash', danger: true, run: () => run({ kind: 'remove', stage, index }) }] : undefined}
          />
        ))}
      </Rows>
      {adding && <AddLine open say={stage === 'active' ? 'Something to check now and then' : `Something to check before leaving ${SAID[stage].toLowerCase()}`} onShut={() => setAdding(false)} onAdd={(what) => run({ kind: 'add', stage, what })} />}
      {closing}
    </Part>
  );
}

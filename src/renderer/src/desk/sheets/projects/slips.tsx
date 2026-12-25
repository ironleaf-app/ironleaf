// The slips a project's menu opens: what changed lately, tidying it up, and exporting it.

import { useEffect, useState } from 'react';
import type { AgentsState } from '../../../../../shared/agent-access';
import { changedWords } from '../../../../../shared/notes-list';
import type { PortableProgress } from '../../../../../shared/portable-export';
import type { TidyPreview } from '../../../../../shared/types';
import { sizeWords } from '../../../../../shared/vault-place';
import { authorWords } from '../../../../../shared/versions';
import { plural } from '../../../../../shared/words';
import { errorMessage } from '../../../lib/errors';
import { showError, toast } from '../../../state/store';
import { Btn, Meter, Row, Rows, Slip, Wait } from '../../kit/parts';
import { plain, Some } from './edit';

export function Changed({ path, name, agents, onClose }: { path: string; name: string; agents: AgentsState | null; onClose(): void }) {
  const [made, setMade] = useState<{ time: number; by?: string; words: string[] }[] | null>(null);
  useEffect(() => void window.nv.projects.changes(path).then(setMade, () => setMade([])), [path]);
  const rows = [
    ...(made ?? []).map((c) => ({ at: c.time, words: c.words[0] ?? 'Changed', more: c.words.slice(1), by: c.by ? authorWords(c.by) : '' })),
    ...(agents?.activity ?? []).filter((a) => a.project?.path === path).map((a) => ({ at: a.at, words: a.words, more: a.undone ? ['Undone since'] : [], by: a.agentName })),
  ].sort((a, b) => b.at - a.at);
  return (
    <Slip wide onClose={onClose} name="What changed lately">
      <div className="d-slip-in">
        <h2>What changed lately in {name}</h2>
        {!made ? <Wait lines={4} name="Reading its history" /> : rows.length ? (
          <div className="pj-slip-list pj-words">
            <Some of={rows} limit={12} name="Changes">{(r) => <Row key={`${r.at}${r.words}`} name={plain(r.words)} say={r.more.length ? r.more.map(plain).join(' ') : undefined} facts={r.by ? <span>{r.by}</span> : undefined} aside={changedWords(r.at)} />}</Some>
          </div>
        ) : <p className="d-slip-say">Nothing has changed on its page yet.</p>}
        <div className="d-slip-acts"><Btn kind="main" onClick={onClose}>Close</Btn></div>
      </div>
    </Slip>
  );
}

/** What only the person can settle, as Tidy words it. */
const Left = ({ said }: { said: { name?: string; text: string }[] }) =>
  said.length > 0 && (
    <div className="pj-slip-list pj-words">
      <h3 className="d-sub">Only you can settle these</h3>
      <Some of={said} limit={5} name="Only you can settle these">{(s) => <Row key={`${s.name}${s.text}`} name={plain(s.text.replace(/^(Dates to confirm|Too long to scan|These say the same thing): /, ''))} facts={s.name ? <span>{s.name}</span> : undefined} />}</Some>
    </div>
  );

/** Tidying: what is done and past moves to the project's History note, after a look at what that is. */
export function TidyUp({ path, onClose, onDone }: { path: string; onClose(): void; onDone(): void }) {
  const [plan, setPlan] = useState<TidyPreview | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void window.nv.projects.tidyPreview(path).then(setPlan, (e) => (showError(e), onClose())), [path]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true);
    try {
      const r = await window.nv.projects.tidy(path, plan!.version);
      toast(r.words, { label: 'Undo', run: () => void window.nv.projects.tidyUndo(path).then((u) => (toast(u.words), onDone()), showError) });
      onDone();
      onClose();
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  };
  return (
    <Slip wide onClose={onClose} name="Tidy it up">
      <div className="d-slip-in">
        <h2>Tidy it up</h2>
        <p className="d-slip-say">What is done and past moves to its History note, newest first. Nothing is deleted, and it can all be undone.</p>
        {!plan ? <Wait lines={4} name="Looking at what could move" /> : (
          <>
            {plan.moves.length ? (
              <div className="pj-slip-list pj-words">
                <Some of={plan.moves.map((m, i) => ({ ...m, i }))} limit={6} name="What moves">{(m) => <Row key={m.i} name={plain(m.words)} say={m.kind === 'merged' ? plain(m.text) : undefined} />}</Some>
              </div>
            ) : <p className="d-said">Nothing needs to move just now.</p>}
            <Left said={plan.said.map((text) => ({ text }))} />
          </>
        )}
        <div className="d-slip-acts">
          <Btn onClick={onClose}>{plan && !plan.moves.length ? 'Close' : 'Cancel'}</Btn>
          {(!plan || plan.moves.length > 0) && <Btn kind="main" disabled={!plan || busy} onClick={() => void go()}>Tidy it up</Btn>}
        </div>
      </div>
    </Slip>
  );
}

/** Every project that could be tidied, in one go. */
export function TidyAll({ onClose, onDone }: { onClose(): void; onDone(): void }) {
  const [plans, setPlans] = useState<TidyPreview[] | null>(null);
  const [busy, setBusy] = useState(false);
  const read = () => void window.nv.projects.tidyAllPreview().then(setPlans, (e) => (showError(e), onClose()));
  useEffect(read, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true);
    const did: string[] = [];
    try {
      for (const p of plans!) did.push((await window.nv.projects.tidy(p.path, p.version)).view.path);
      onClose();
    } catch (err) {
      showError(err);
      read();
      setBusy(false);
    }
    if (did.length) toast(`Tidied ${plural(did.length, 'project')}.`, { label: 'Undo', run: () => void Promise.all(did.map((p) => window.nv.projects.tidyUndo(p))).then(() => (toast('Put back as they were.'), onDone()), showError) });
    onDone();
  };
  return (
    <Slip wide onClose={onClose} name="Tidy the projects">
      <div className="d-slip-in">
        <h2>Tidy the projects</h2>
        <p className="d-slip-say">What is done and past moves to each project’s History note. Nothing is deleted, and it can all be undone.</p>
        {!plans ? <Wait lines={4} name="Looking at your projects" /> : (
          <>
            {plans.length ? <Rows name="Projects">{plans.map((p) => <Row key={p.path} name={p.name} aside={`${plural(p.moves.length, 'thing')} to move`} />)}</Rows> : <p className="d-said">Every project is tidy.</p>}
            <Left said={plans.flatMap((p) => p.said.map((text) => ({ name: p.name, text })))} />
          </>
        )}
        <div className="d-slip-acts">
          <Btn onClick={onClose}>{plans && !plans.length ? 'Close' : 'Cancel'}</Btn>
          {(!plans || plans.length > 0) && <Btn kind="main" disabled={!plans || busy} onClick={() => void go()}>Tidy them all</Btn>}
        </div>
      </div>
    </Slip>
  );
}

/** One zip of the project: its notes, files and tables, saved where the person chooses. */
export function Exported({ path, name, onClose }: { path: string; name: string; onClose(): void }) {
  const [list, setList] = useState<{ entries: string[]; token: string } | null>(null);
  const [far, setFar] = useState<PortableProgress | null>(null);
  const [state, setState] = useState<{ busy?: boolean; words?: string; file?: string; wrong?: boolean }>({});
  useEffect(() => void window.nv.portable.previewProject(path).then(setList, (e) => setState({ words: errorMessage(e), wrong: true })), [path]);
  useEffect(() => window.nv.portable.onProgress(setFar), []);
  const go = async () => {
    setFar(null);
    setState({ busy: true });
    try {
      const did = await window.nv.portable.exportProject(path, { expectedPreview: list!.token });
      setState(did ? { words: did.words, file: did.file } : {});
    } catch (err) {
      const words = errorMessage(err);
      setState(words === 'Export cancelled' ? { words: 'Cancelled. Nothing was saved.' } : { words, wrong: true });
    }
  };
  return (
    <Slip wide onClose={() => !state.busy && onClose()} name={`Export ${name}`}>
      <div className="d-slip-in">
        <h2>Export {name}</h2>
        <p className={`d-slip-say${state.wrong ? ' d-late' : ''}`}>{state.words ?? 'One zip file with its notes, files and tables. Private notes, secrets and health records stay out.'}</p>
        {state.busy ? <Meter done={far?.done ?? 0} of={far?.total ?? 0} say={far?.total ? `${sizeWords(far.done)} of ${sizeWords(far.total)}` : 'Listing its notes'} /> : !state.words && (list ? <details className="pj-fold"><summary>What goes in it <span className="d-count">{plural(list.entries.length, 'file')}</span></summary><ul className="pj-entries">{list.entries.map((e) => <li key={e}>{e}</li>)}</ul></details> : <Wait lines={3} name="Listing its files" />)}
        <div className="d-slip-acts">
          {state.busy ? <Btn onClick={() => void window.nv.portable.cancel().catch(() => undefined)}>Stop</Btn> : state.file ? (
            <>
              <Btn onClick={() => void window.nv.exports.reveal(state.file!).catch(showError)}>Show it in its folder</Btn>
              <Btn kind="main" onClick={onClose}>Done</Btn>
            </>
          ) : (
            <>
              <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
              <Btn kind="main" disabled={!list} onClick={() => void go()}>Choose where to save it</Btn>
            </>
          )}
        </div>
      </div>
    </Slip>
  );
}

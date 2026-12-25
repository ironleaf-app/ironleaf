// Finishing a project that still has tasks open: each is ticked, dropped or handed to another project first, so none is
// lost. Asked from anywhere a project can be finished; several at once ask one after another.

import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { lineOf } from '../../../../../shared/capture';
import { closeAskLead, dropDecisionItem, openProjectTasks, type LooseTask } from '../../../../../shared/project-close';
import type { ProjectEdit } from '../../../../../shared/project-file';
import { todayDay } from '../../../../../shared/timeline';
import { openMenu } from '../../../components/Menu';
import { loadFiles, loadNotes, showError, toast } from '../../../state/store';
import { Btn, Row, Rows, Slip } from '../../kit/parts';
import { many } from '../today/say';
import { plain } from './edit';
import { dayWords } from './say';

const FINISH: ProjectEdit[] = [{ kind: 'set', field: 'status', value: 'done' }];
interface Ask {
  path: string;
  name: string;
  tasks: LooseTask[];
  /** Open tasks of its kept in its notes, not on its page. */
  elsewhere: number;
  others: { path: string; name: string }[];
  /** What finishing writes; null when it is finished already and only its loose ends are asked about. */
  finish: ProjectEdit[] | null;
}

const readAgain = () => Promise.all([loadNotes(), loadFiles()]);
async function write(path: string, edits: readonly ProjectEdit[]): Promise<{ path: string; words: string }> {
  let at = path;
  let words = '';
  for (const e of edits) {
    const r = await window.nv.projects.edit(at, e);
    at = r.view.path;
    words = r.words;
  }
  return { path: at, words };
}
async function back(path: string, n: number): Promise<void> {
  let at = path;
  for (let i = 0; i < n; i++) at = (await window.nv.projects.undo(at)).view.path;
  await readAgain();
}

export function useProjectCloser(): { closer: ReactNode; requestDone(path: string, finish?: ProjectEdit[]): void; looseEnds(path: string): void } {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const line = useRef<{ path: string; finish: ProjectEdit[] | null }[]>([]);
  const now = useRef<string | null>(null);

  const next = () => {
    now.current = null;
    setAsk(null);
    const one = line.current.shift();
    if (one) void read(one.path, one.finish);
  };
  /** The tasks as the file has them now: none left finishes it. */
  const read = async (path: string, finish: ProjectEdit[] | null) => {
    now.current = path;
    try {
      const [v, cards, all] = await Promise.all([window.nv.projects.view(path), window.nv.projects.list(), window.nv.tasks.view()]);
      const tasks = openProjectTasks(v.project);
      if (tasks.length) return setAsk({ path: v.path, name: v.project.name, tasks, elsewhere: all.tasks.filter((t) => t.project === v.path && t.path !== v.path && !t.done).length, others: cards.filter((c) => c.path !== v.path).map((c) => ({ path: c.path, name: c.name })), finish });
      if (finish) {
        const did = await write(v.path, finish);
        await readAgain();
        toast(did.words, { label: 'Undo', run: () => void back(did.path, finish.length).catch(showError) });
      }
    } catch (err) {
      showError(err);
    }
    next();
  };
  const start = (path: string, finish: ProjectEdit[] | null) => {
    if (now.current === path || line.current.some((x) => x.path === path)) return;
    if (now.current) line.current.push({ path, finish });
    else void read(path, finish);
  };
  /** One thing done from the slip, then what is left. */
  const act = (did: (a: Ask) => Promise<void>, after = true) => {
    if (!ask || busy) return;
    setBusy(true);
    void did(ask)
      .then(() => (after ? read(ask.path, ask.finish) : undefined), (err) => (showError(err), read(ask.path, ask.finish)))
      .finally(() => setBusy(false));
  };
  const said = (words: string, undo: () => Promise<unknown>) => toast(words, { label: 'Undo', run: () => void undo().catch(showError) });

  const tick = (t: LooseTask) =>
    act(async (a) => {
      const did = await write(a.path, [{ kind: 'change', list: 'next', index: t.index, item: { done: true } }]);
      said(did.words, () => back(did.path, 1));
    });
  const drop = (t: LooseTask) =>
    act(async (a) => {
      const did = await write(a.path, [{ kind: 'remove', list: 'next', index: t.index }, { kind: 'add', list: 'decisions', item: dropDecisionItem(t.what, lineOf(new Date())) }]);
      said(`Dropped “${plain(t.what)}”. It is kept under Decisions.`, () => back(did.path, 2));
    });
  const move = (t: LooseTask, to: { path: string; name: string }) =>
    act(async (a) => {
      await write(to.path, [{ kind: 'add', list: 'next', item: { what: t.what, ...(t.who ? { who: t.who } : {}), ...(t.when ? { when: t.when } : {}) } }]);
      const did = await write(a.path, [{ kind: 'remove', list: 'next', index: t.index }]);
      said(`“${plain(t.what)}” is in ${to.name} now.`, () => back(to.path, 1).then(() => back(did.path, 1)));
    });
  const all = () =>
    act(async (a) => {
      const edits: ProjectEdit[] = [...a.tasks.map((t): ProjectEdit => ({ kind: 'change', list: 'next', index: t.index, item: { done: true } })), ...(a.finish ?? [])];
      const did = await write(a.path, edits);
      await readAgain();
      said(a.finish ? `${a.name} is finished, and every task on it.` : 'Every task is done.', () => back(did.path, edits.length));
      next();
    }, false);

  const closer = ask && createPortal(
    <Slip onClose={next} name={ask.finish ? `Finish ${ask.name}` : `${ask.name}: loose ends`} wide>
      <div className="d-slip-in">
        <h2>{ask.finish ? `Finish ${ask.name}?` : `Loose ends in ${ask.name}`}</h2>
        <p className="d-slip-say">{closeAskLead(ask.tasks)} A task you drop is kept under Decisions, with today’s date.{ask.elsewhere > 0 && ` ${many(ask.elsewhere, true)} more ${ask.elsewhere === 1 ? 'is' : 'are'} in its notes, and ${ask.elsewhere === 1 ? 'stays' : 'stay'} there.`}</p>
        <Rows name="Tasks still open" className="pj-ends">
          {ask.tasks.map((t) => (
            <Row
              key={t.index}
              name={plain(t.what)}
              facts={(t.who || t.when) && <>{t.who && <span>{plain(t.who)}</span>}{t.when && <span>By {dayWords(t.when, todayDay(), false)}</span>}</>}
              aside={
                <>
                  <Btn kind="quiet" disabled={busy} onClick={() => tick(t)}>Done</Btn>
                  <Btn kind="quiet" disabled={busy} onClick={() => drop(t)}>Drop</Btn>
                  <Btn kind="quiet" disabled={busy || !ask.others.length} title={ask.others.length ? undefined : 'There is no other project to move it to'} onClick={(e) => openMenu(e.currentTarget, ask.others.map((o) => ({ label: o.name, run: () => move(t, o) })))}>Move</Btn>
                </>
              }
            />
          ))}
        </Rows>
        <div className="d-slip-acts">
          <Btn onClick={next}>{ask.finish ? 'Keep it open' : 'Close'}</Btn>
          <Btn kind="main" disabled={busy} onClick={all}>{ask.finish ? 'All done, finish it' : 'All done'}</Btn>
        </div>
      </div>
    </Slip>,
    document.getElementById('root') ?? document.body,
  );
  return { closer, requestDone: (path, finish = FINISH) => start(path, finish), looseEnds: (path) => start(path, null) };
}

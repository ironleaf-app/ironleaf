// Arrange: a note as the parts it is made of. They can be moved, renamed, shown another way, added to, taken off, sent to
// other notes or made notes of their own, and the whole page made into another kind of page. The words are moved as they
// are written; nothing is changed in the note until it is kept, and keeping is one step to undo. An AI can do any of it
// from a sentence, by the same steps.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import { plural } from '../../../../shared/words';
import { jobOf, jobSays, lookOver, lostFrom, readSteps, take, type Draft, type Step } from '../../../../shared/mould';
import { saidStep } from '../../../../shared/mould/said';
import type { MenuItem } from '../../components/Menu';
import { pickFile } from '../../components/Pickers';
import { errorMessage } from '../../lib/errors';
import * as A from '../../state/actions';
import { useAi } from '../../state/ai';
import { docs } from '../../state/docs';
import { setWorkspace } from '../../state/layout';
import { getState, showError, toast, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import { ViewHeader } from '../../views/ViewHeader';
import { Lately } from '../kit/Begin';
import { Btn, Pick, PickOne, SheetPage, Tool, Wait, Word } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { saidTitle } from '../work/notes';
import { Card } from './arrange/Card';
import { around, finished, linksInto, reread, useKept } from './arrange/kept';
import { Ask, Into, Look, Ready } from './arrange/Side';
import { pageOf, SIDE } from './arrange/tab';

const VIEW = 'nv-arrange-view';
/** The board's rows and the space between cards, as arrange.css has them. */
const ROW = 4;
const GAP = 16;
type Lifted = { part: string } | { ready: string };

const others = (not: string): string[] => getState().notes.filter((n) => !isPrivatePath(n.path) && n.path !== not).toSorted((a, b) => b.mtime - a.mtime).map((n) => n.path);
const nameOf = (p: string): string => saidTitle(getState().byPath.get(p)?.title ?? A.titleOf(p));
const readNote = async (p: string): Promise<string> => (await docs.settle(), window.nv.notes.read(p));

type Side = 'add' | 'into' | 'look';
const sideKept = (): Side => (['into', 'look'] as const).find((x) => x === localStorage.getItem(SIDE)) ?? 'add';
/** Everything a look over finds put right, one after another: each is found again on what the one before left. */
function allOf(from: Draft): Step[] {
  const steps: Step[] = [];
  let d = from;
  for (let n = 0; n < 60; n++) {
    const next = lookOver(d.page).flatMap((f) => {
      const after = f.steps.reduce<Draft | null>((x, s) => x && take(x, s, around()), d);
      return after ? [{ f, after }] : [];
    })[0];
    if (!next) break;
    steps.push(...next.f.steps);
    d = next.after;
  }
  return steps;
}

export function ArrangeSheet({ tab }: SheetProps) {
  const path = pageOf(tab);
  const note = useApp((s) => (path ? s.byPath.get(path) : undefined));
  const to = (p: string) => setWorkspace((ws) => W.updateTab(ws, tab.id, { path: `arrange:${p}` }));
  if (!path || !note)
    return (
      <SheetPage tab={tab} room="wide" title="Arrange" lede="Take a note apart and put it back together: move its parts, show a table as a timeline, add a risk list, make the whole of it a project. Its words are moved as they are written.">
        <Lately name="Which note?" most={24} onOpen={(p) => to(p)} />
      </SheetPage>
    );
  return <Bench key={path} tab={tab} path={path} name={saidTitle(note.title, note.label)} onNote={() => void pickFile('Which note?', others(path), nameOf).then((p) => p && to(p))} />;
}

function Bench({ tab, path, name, onNote }: { tab: W.TabState; path: string; name: string; onNote(): void }) {
  const kept = useKept(path);
  const canEdit = useApp((s) => s.canEdit);
  const withAi = useAi();
  const ready = useApp((s) => s.settings?.ai.ready !== false);
  const [lines, setLines] = useState(() => localStorage.getItem(VIEW) === 'lines');
  const [side, setSide] = useState<Side>(() => sideKept());
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [ai, setAi] = useState({ busy: false, wrong: '', said: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; made: string[] } | null>(null);
  const [before, setBefore] = useState<{ id: string; at: number; said: string }[]>([]);
  const request = useRef('');
  const board = useRef<HTMLDivElement>(null);
  const recall = useCallback(() => void window.nv.arrange.jobs(path).then(setBefore, () => setBefore([])), [path]);
  useEffect(recall, [recall]);
  useEffect(() => () => void (request.current && window.nv.arrange.cancel(request.current)), []);

  // Notes elsewhere with a link into a part that has gone: they follow it when it is kept.
  const [links, setLinks] = useState(0);
  const now = kept?.draft;
  useEffect(() => {
    let on = true;
    void (now ? linksInto(now) : Promise.resolve([])).then((of) => on && setLinks(of.length), () => undefined);
    return () => void (on = false);
  }, [now]);

  // Each card takes the rows its words need, so a short part leaves no empty box beside a long one.
  useLayoutEffect(() => {
    const at = board.current;
    if (!at || lines) return;
    const watch = new ResizeObserver((all) => {
      for (const { target } of all) (target.parentElement as HTMLElement).style.gridRowEnd = `span ${Math.ceil(((target as HTMLElement).offsetHeight + GAP) / ROW)}`;
    });
    for (const c of at.querySelectorAll('.ar-slot > .ar-card')) watch.observe(c);
    return () => watch.disconnect();
  });

  if (!kept) return (<><ViewHeader tab={tab} hideName /><div className="dn-bench"><div className="ar-board d-scroll"><Wait lines={8} name="Reading its parts" /></div></div></>);
  const { draft } = kept;
  const { parts } = draft.page;
  const top = draft.page.top.join('\n').trim();
  const job = jobOf(draft);
  const finds = lookOver(draft.page);
  const changed = job.files.length > 0 || job.bin.length > 0;
  const lost = changed ? lostFrom(draft) : [];
  const go = (...steps: Step[]): void => {
    setDone(null);
    setAi((a) => ({ ...a, said: '', wrong: '' }));
    if (!kept.go(...steps)) return toast('It can’t be done to this part as it is.');
    const last = steps.at(-1)!;
    setFresh('id' in last ? last.id : null);
  };
  /** The part after which it goes, as the one it goes before. */
  const placed = (id: string, after: boolean): string | null => (after ? parts[parts.findIndex((p) => p.id === id) + 1]?.id ?? null : id);
  const add = (step: Extract<Step, { op: 'add' | 'new' | 'bring' }>) => {
    const had = new Set(parts.map((p) => p.id));
    go(step);
    requestAnimationFrame(() => {
      const card = [...(board.current?.querySelectorAll<HTMLElement>('.ar-card[data-id]') ?? [])].find((c) => !had.has(c.dataset.id!));
      if (card) setFresh(card.dataset.id!);
    });
  };
  const drop = () => {
    if (lifted && over) {
      const at = placed(over.id, over.after);
      if ('ready' in lifted) add({ op: 'add', part: lifted.ready, before: at });
      else if (lifted.part !== over.id && at !== lifted.part) go({ op: 'move', id: lifted.part, before: at });
    } else if (lifted && 'ready' in lifted) add({ op: 'add', part: lifted.ready, before: null });
    setLifted(null);
    setOver(null);
  };
  const step = (id: string, by: 1 | -1) => {
    const i = parts.findIndex((p) => p.id === id);
    const at = i + by;
    if (at < 0 || at >= parts.length) return;
    go({ op: 'move', id, before: by < 0 ? parts[at].id : parts[at + 1]?.id ?? null });
    requestAnimationFrame(() => board.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .ar-name`)?.focus());
  };
  const send = async (id: string, leave: boolean) => {
    const p = await pickFile('Move it to which note?', others(path), nameOf);
    if (p) go({ op: 'send', id, to: p, text: await readNote(p), leave });
  };
  const bring = async () => {
    const p = await pickFile('Which note should come in?', others(path), nameOf);
    if (p) add({ op: 'bring', from: p, title: nameOf(p), text: await readNote(p), before: null });
  };
  const like = async () => {
    const p = await pickFile('Set it out like which note?', others(path), nameOf);
    if (p) go({ op: 'like', text: await readNote(p) });
  };
  const menuOf = (id: string, i: number): MenuItem[] => {
    const inner = /^#{2,6}\s/m.test(parts[i].body.join('\n'));
    return [
      { label: 'Put it first', disabled: i === 0, run: () => go({ op: 'move', id, before: parts[0].id }) },
      { label: 'Back one', hotkey: 'Alt+Up', disabled: i === 0, run: () => step(id, -1) },
      { label: 'On one', hotkey: 'Alt+Down', disabled: i === parts.length - 1, run: () => step(id, 1) },
      { label: 'Put it last', disabled: i === parts.length - 1, run: () => go({ op: 'move', id, before: null }) },
      { separator: true },
      { label: i ? `Put it inside “${parts[i - 1].title}”` : 'Put it inside the one before', disabled: i === 0, run: () => go({ op: 'under', id }) },
      { label: 'Make its sections parts of their own', disabled: !inner, run: () => go({ op: 'apart', id }) },
      { separator: true },
      { label: 'Make it a note of its own', icon: 'file', run: () => go({ op: 'own', id }) },
      { label: 'Make it a project of its own', icon: 'layers', run: () => go({ op: 'own', id, project: true }) },
      { label: 'Move it to another note…', run: () => void send(id, false) },
      { label: 'Move it, and leave a link here…', run: () => void send(id, true) },
      { separator: true },
      { label: 'Take it off', icon: 'trash', danger: true, run: () => go({ op: 'drop', id }) },
    ];
  };
  const suggest = async (words: string) => {
    if (ai.busy) return;
    const id = `arrange-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    request.current = id;
    setDone(null);
    setAi({ busy: true, wrong: '', said: '' });
    try {
      const got = await window.nv.arrange.suggest(id, path, draft.page, words);
      if (request.current !== id) return;
      const told = readSteps(got.answer, draft, around(), words);
      if (told?.steps.length) kept.put(told.draft, told.steps);
      const out = told?.dropped && told.steps.length ? ` ${told.dropped === 1 ? 'One thing it wanted was' : `${told.dropped} things it wanted were`} left out: ${told.dropped === 1 ? 'it' : 'they'} couldn’t be done, or said something the note doesn’t.` : '';
      setAi({ busy: false, wrong: '', said: `${told?.say || (told?.steps.length ? 'Done.' : 'It is already like that.')}${out}${got.left ? ` ${got.left.words}` : ''}` });
    } catch (err) {
      if (request.current === id) setAi({ busy: false, wrong: /^Stopped\.?$/.test(errorMessage(err)) ? '' : errorMessage(err), said: '' });
    }
    if (request.current === id) request.current = '';
  };
  const keep = async () => {
    setBusy(true);
    const names = new Map(parts.map((p) => [p.id, p.title]));
    const said = [...new Set(kept.steps.map((s) => saidStep(s, (id) => names.get(id) ?? 'A part')))].slice(0, 4).join(', ');
    try {
      await docs.settle();
      const got = await window.nv.arrange.keep({ ...job, links: await linksInto(draft), said });
      finished(path);
      await reread(path);
      setDone({ id: got.id, made: got.made });
      setAi({ busy: false, wrong: '', said: '' });
      recall();
    } catch (err) {
      showError(err);
      // Something moved underneath: the same steps over how it all is now, for another look before it is kept.
      await reread(path, true).catch(() => undefined);
    }
    setBusy(false);
  };
  const undoJob = async (id: string) => {
    try {
      await docs.settle();
      const got = await window.nv.arrange.undo(id);
      toast(got.words);
      setDone(null);
      finished(path);
      await reread(path);
    } catch (err) {
      showError(err);
    }
    recall();
  };
  const onOver = (id: string) => (e: React.DragEvent<HTMLElement>) => {
    if (!lifted || id === 'top') return;
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    // Beside it where the cards stand in a row, above or below it where there is one to a line.
    const wide = (board.current?.clientWidth ?? 0) > r.width * 1.5;
    const after = wide ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
    setOver((o) => (o?.id === id && o.after === after ? o : { id, after }));
  };
  const card = (p: (typeof parts)[number], i: number) => (
    <Card
      part={p}
      n={i + 1}
      path={path}
      fresh={fresh === p.id}
      lines={lines}
      held={!!lifted && 'part' in lifted && lifted.part === p.id}
      over={over?.id === p.id ? (over.after ? 'after' : 'before') : undefined}
      menu={() => menuOf(p.id, i)}
      onTurn={(shape) => go({ op: 'turn', id: p.id, to: shape })}
      onName={(title) => go({ op: 'rename', id: p.id, title })}
      onWrite={(text) => go({ op: 'write', id: p.id, text })}
      onLift={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.title); setLifted({ part: p.id }); }}
      onOver={onOver(p.id)}
      onStep={(by) => step(p.id, by)}
    />
  );
  return (
    <>
      <ViewHeader tab={tab} hideName>
        <Tool icon="undo" name="Undo" disabled={!kept.canUndo} onClick={kept.undo} />
        <Tool icon="redo" name="Do it again" disabled={!kept.canRedo} onClick={kept.redo} />
        <PickOne name="How much of each part shows" value={lines ? 'lines' : 'cards'} onChange={(v) => (localStorage.setItem(VIEW, v), setLines(v === 'lines'))} of={[{ id: 'cards', label: 'Whole parts' }, { id: 'lines', label: 'Headings' }]} />
        {before.length > 0 && <Pick name="What was done before" menu={() => [{ heading: 'Put it back as it was before' }, ...before.map((j) => ({ label: j.said || 'Rearranged', hint: new Date(j.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), run: () => void undoJob(j.id) }))]}>Before</Pick>}
      </ViewHeader>
      <div
        className="dn-bench"
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).closest('textarea, input')) return;
          const key = e.key.toLowerCase();
          const back = key === 'z' && !e.shiftKey;
          if (!back && key !== 'y' && !(key === 'z' && e.shiftKey)) return;
          e.preventDefault();
          e.stopPropagation();
          (back ? kept.undo : kept.redo)();
        }}
      >
        <div ref={board} className="ar-board d-scroll" data-page-scroll data-lines={lines || undefined} tabIndex={-1} onDragOver={(e) => lifted && e.preventDefault()} onDrop={(e) => lifted && (e.preventDefault(), drop())} onDragEnd={() => (setLifted(null), setOver(null))}>
          {top && (
            <div className="ar-slot">
              <Card part={{ id: 'top', title: '', level: 1, body: draft.page.top }} n={0} path={path} top lines={lines} held={false} menu={() => []} onTurn={(shape) => go({ op: 'turn', id: 'top', to: shape })} onName={() => undefined} onWrite={(text) => go({ op: 'write', id: 'top', text })} onLift={() => undefined} onOver={onOver('top')} onStep={() => undefined} />
            </div>
          )}
          {parts.map((p, i) => <div key={p.id} className="ar-slot" data-id={p.id}>{card(p, i)}</div>)}
          {!parts.length && <p className="ar-none">This note has no headings, so it is all one part. Add one from the side, make the whole of it something, or say what it should be.</p>}
        </div>
        <aside className="dn-side d-scroll" aria-label="What can be done with it">
          <header>
            <h1 className="d-title">Arrange</h1>
            <p><Pick name="Which note" menu={() => []} onClick={onNote}>{name}</Pick></p>
          </header>
          {withAi && <Ask ai={{ ready, ...ai, ask: (w) => void suggest(w), stop: () => void window.nv.arrange.cancel(request.current) }} onUndo={() => (kept.undo(), setAi({ busy: false, wrong: '', said: '' }))} />}
          <PickOne name="What to do" value={side} onChange={(v) => (localStorage.setItem(SIDE, v), setSide(v))} of={[{ id: 'add', label: 'Add a part' }, { id: 'into', label: 'Make it into' }, { id: 'look', label: finds.length ? `Look over (${finds.length})` : 'Look over' }]} />
          {side === 'look' ? (
            <Look
              finds={finds}
              onDo={(f) => go(...f.steps)}
              onAll={() => go(...allOf(draft))}
              onSee={(id) => {
                const at = board.current?.querySelector(`[data-id="${CSS.escape(id)}"]`) ?? board.current?.firstElementChild;
                at?.scrollIntoView({ block: 'center' });
                setFresh(id);
              }}
            />
          ) : side === 'add'
            ? <Ready draft={draft} onAdd={(id) => add({ op: 'add', part: id, before: null })} onOwn={(title) => add({ op: 'new', title, text: '', before: null })} onBring={() => void bring()} onLift={(id, e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setLifted({ ready: id }); }} onDone={() => (setLifted(null), setOver(null))} />
            : <Into draft={draft} onWhole={(id) => go({ op: 'whole', to: id })} onLike={() => void like()} onScatter={() => go({ op: 'scatter' })} />}
          <footer>
            {done && !changed ? (
              <p className="dn-said" role="status">
                Kept. <Word onClick={() => void undoJob(done.id)}>Undo it</Word>
                {done.made.length > 0 && <> Made {done.made.map((p, i) => <span key={p}>{i ? ', ' : ''}<Word onClick={() => A.openPath(p, { where: 'beside' })}>{A.titleOf(p)}</Word></span>)}.</>}
              </p>
            ) : (
              <p className="dn-check">
                {!changed ? 'Nothing is changed yet. What you do here is written only when you keep it.' : (
                  <>
                    {plural(kept.steps.length, 'change')}{jobSays(job, links) ? `, ${jobSays(job, links)}` : ''}. {lost.length ? <><Pick name="What is gone" menu={() => [{ heading: 'No longer said anywhere' }, ...lost.slice(0, 20).map((l) => ({ label: l.slice(0, 120), run: () => void 0 }))]}>{plural(lost.length, 'line')}</Pick> {lost.length === 1 ? 'says' : 'say'} something else now.</> : 'Every word is still here.'}
                  </>
                )}
                {job.unfree && ' This is a free page: kept like this it becomes an ordinary one, its boxes one under the other.'}
                {kept.missed > 0 && ` The note changed while this was open, and ${kept.missed === 1 ? 'one step no longer fits it' : `${kept.missed} steps no longer fit it`}.`}
              </p>
            )}
            {changed && (
              <p className="dn-saves">
                <Btn kind="main" disabled={busy || !canEdit} onClick={() => void keep()}>{busy ? 'Keeping it' : 'Keep it'}</Btn>
                <Btn disabled={busy} onClick={kept.drop}>Put it back</Btn>
              </p>
            )}
          </footer>
        </aside>
      </div>
    </>
  );
}

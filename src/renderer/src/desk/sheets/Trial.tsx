// Try it in pencil: a project's plan in ink, a try laid over it, and what that does. Nothing is written into the project
// until Keep this; the tries themselves wait on this PC (parts/trial/tries.ts).

import { useEffect, useMemo, useRef, useState } from 'react';
import { isProjectProps } from '../../../../shared/project-file';
import { change, changeMoney, dayName, fit, inInk, move, pencilled, slip, comesAfter, type Follow, type Trial, type TrialChange } from '../../../../shared/trial';
import { effects } from '../../../../shared/trial-effects';
import { MOST_TRIES } from '../../../../shared/trial-file';
import { keepEdits } from '../../../../shared/trial-keep';
import { newlyOff, tryName } from '../../../../shared/trial-say';
import { workingDay } from '../../../../shared/holidays';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { Does, InShort } from '../../parts/trial/Does';
import { Drawing, type Placed } from '../../parts/trial/Drawing';
import { Add, Facts, Gone, Lose } from '../../parts/trial/Facts';
import { KeepSlip } from '../../parts/trial/KeepSlip';
import { Purses } from '../../parts/trial/Purses';
import { SideBySide } from '../../parts/trial/SideBySide';
import { newTry, saveTries, takeAskedTry, useTries } from '../../parts/trial/tries';
import { usePlan, type Read } from '../../parts/trial/usePlan';
import { cutDown } from '../../parts/ways/commands';
import * as A from '../../state/actions';
import { setWorkspace } from '../../state/layout';
import { showError, toast, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import { Crumbs } from '../../views/ViewHeader';
import { Btn, None, Part, PickOne, Row, Rows, SheetPage, Tool, usePageKeys, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';

export function TrialSheet({ tab, focused }: SheetProps) {
  return tab.path ? <One key={tab.path} tab={tab} focused={focused} path={tab.path} /> : <Which tab={tab} />;
}

/** No project was in front: which one? */
function Which({ tab }: { tab: W.TabState }) {
  const notes = useApp((s) => s.notes);
  const projects = notes.filter((n) => isProjectProps(n.props)).sort((a, b) => a.title.localeCompare(b.title));
  return (
    <SheetPage tab={tab} room="narrow" title="Try it in pencil" lede="Push a project’s days and money about and see what it does, before anything is changed.">
      {projects.length ? (
        <Part name="Which project?"><Rows name="Projects">{projects.map((n) => <Row key={n.path} name={n.title} onOpen={(e) => setWorkspace((w) => W.open(w, { type: 'trial', path: n.path }, A.whereOf(e)))} />)}</Rows></Part>
      ) : (
        <None title="No projects yet" act={<Btn onClick={() => A.openProjects()}>Open Projects</Btn>}>A project with a few dated steps is all this needs.</None>
      )}
    </SheetPage>
  );
}

function One({ tab, focused, path }: SheetProps & { path: string }) {
  const { read, error, edit, undo } = usePlan(path);
  const tries = useTries(path);
  const title = A.titleOf(path);
  const crumb = <Crumbs trail={[{ key: 'projects', label: 'Projects', onClick: () => A.openProjects() }, { key: 'project', label: title, onClick: () => A.openPath(path, { reuse: true }) }]} />;
  if (error) return <SheetPage tab={tab} crumb={crumb} title={title}><None title="This project can’t be read">{error}</None></SheetPage>;
  if (!read || !tries) return <SheetPage tab={tab} crumb={crumb} title={`${title} in pencil`}><Wait /></SheetPage>;
  return <Desk tab={tab} focused={focused} read={read} tries={tries} crumb={crumb} edit={edit} undo={undo} />;
}

type Live = { key: string; to: Placed } | null;

function Desk({ tab, focused, read, tries, crumb, edit, undo }: SheetProps & { read: Read; tries: Trial[]; crumb: React.ReactNode; edit: ReturnType<typeof usePlan>['edit']; undo(): Promise<void> }) {
  const { path, plan, project, elsewhere } = read;
  const canEdit = useApp((s) => s.canEdit);
  const [at, setAt] = useState<string | null>(() => tries.at(-1)?.id ?? null);
  const [live, setLive] = useState<Live>(null);
  const [open, setOpen] = useState('');
  // One made elsewhere (a plan cut down) is the one to look at, though the sheet was open already.
  useEffect(() => { const id = takeAskedTry(tries); if (id) setAt(id); }, [tries]);
  const [form, setForm] = useState<'' | 'lose' | 'add'>('');
  const [keeping, setKeeping] = useState(false);
  const [follow, setFollow] = useState<Follow>(() => (plan.things.some((t) => t.after.length) ? 'waits' : 'just'));
  /** Things that come after the last one moved, and stayed where they were. */
  const [stayed, setStayed] = useState<{ by: number; of: string[] } | null>(null);
  const steps = useRef<{ past: Trial[][]; ahead: Trial[][] }>({ past: [], ahead: [] });

  const one = tries.find((t) => t.id === at) ?? null;
  const { changes, misfits } = useMemo(() => fit(plan, one?.changes ?? []), [plan, one]);
  const pencil = useMemo(() => pencilled(plan, live ? move(plan, changes, live.key, live.to, follow) : changes), [plan, changes, live, follow]);
  const does = useMemo(() => effects(plan, pencil, elsewhere), [plan, pencil, elsewhere]);
  const keep = useMemo(() => (keeping ? keepEdits(project, plan, changes) : null), [keeping, project, plan, changes]);

  const put = (next: Trial[], then = at) => {
    steps.current = { past: [...steps.current.past.slice(-60), tries], ahead: [] };
    saveTries(path, next);
    setAt(then);
    setStayed(null);
  };
  const step = (way: 'past' | 'ahead') => {
    const { past, ahead } = steps.current;
    const next = (way === 'past' ? past : ahead).pop();
    if (!next) return;
    (way === 'past' ? ahead : past).push(tries);
    saveTries(path, next);
    if (!next.some((t) => t.id === at)) setAt(next.at(-1)?.id ?? null);
    setStayed(null);
  };
  const begin = (t: Trial) => {
    if (tries.length >= MOST_TRIES) return void toast(`${MOST_TRIES} tries is the most a project can have. Rub one out first.`);
    put([...tries, t], t.id);
  };
  /** The first thing changed on the real plan begins a try of its own. */
  const write = (next: TrialChange[], called = '') => {
    setLive(null);
    if (!one) {
      if (next.length) begin({ ...newTry(next), name: called });
    } else put(tries.map((t) => (t === one ? { ...t, name: t.name || (t.changes.length ? '' : called), changes: next } : t)));
  };
  const place = (key: string, to: Placed) => {
    const now = pencilled(plan, changes);
    const was = now.things.find((t) => t.key === key);
    const by = was?.day != null && to.day !== null ? to.day - was.day : 0;
    const came = follow === 'waits' ? comesAfter(now, key, 'waits') : [];
    const more = by && follow !== 'later' ? comesAfter(now, key, 'later').filter((t) => !came.includes(t)) : [];
    write(move(plan, changes, key, to, follow));
    if (more.length) setStayed({ by, of: more.map((t) => t.key) });
  };
  const moveStayed = () => {
    if (!stayed) return;
    let next = changes;
    for (const key of stayed.of) {
      const t = pencilled(plan, next).things.find((x) => x.key === key);
      if (t?.day != null) next = change(plan, next, key, { days: { start: t.start === null ? null : t.start + stayed.by, day: t.day + stayed.by } });
    }
    write(next);
  };
  const toWorkingDays = () => {
    let next = changes;
    for (const { thing } of newlyOff(does)) {
      const t = pencilled(plan, next).things.find((x) => x.key === thing.key);
      if (t?.day == null) continue;
      const start = t.start === null ? null : workingDay(t.start);
      next = move(plan, next, t.key, { start, day: workingDay(Math.max(t.day, start ?? t.day)) }, 'just');
    }
    write(next);
  };
  const rubOut = (t: Trial) => {
    const had = tries;
    put(tries.filter((x) => x !== t), tries.filter((x) => x !== t).at(-1)?.id ?? null);
    toast(`Rubbed out ‘${tryName(t)}’.`, { label: 'Undo', run: () => (saveTries(path, had), setAt(t.id)) });
  };
  const rename = async (t: Trial) => {
    const name = await prompt('What is this try called?', { value: tryName(t), message: 'If the tiler is late, say.', ok: 'Name it' });
    if (name?.trim()) put(tries.map((x) => (x.id === t.id ? { ...x, name: name.trim().slice(0, 80) } : x)), t.id);
  };
  const another = (from?: Trial) => begin({ ...newTry(from?.changes), name: from ? `${tryName(from)}, again` : '' });
  const doKeep = async () => {
    if (!keep || !one) return;
    const had = tries;
    setKeeping(false);
    try {
      const n = changes.length - keep.left.length;
      await edit(keep.edits);
      put(tries.filter((t) => t !== one), null);
      toast(`Kept: ${plural(n, 'change')} written into ${plan.name}.`, { label: 'Undo', run: () => void undo().then(() => (saveTries(path, had), setAt(one.id)), showError) });
    } catch (e) {
      showError(e);
    }
  };

  const page = usePageKeys(focused, (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key) && !(e.target as Element).closest('input, textarea')) (e.preventDefault(), step(e.key.toLowerCase() === 'y' || e.shiftKey ? 'ahead' : 'past'));
  });
  const menuOf = (t: Trial): MenuItem[] => [
    { label: 'Rename', icon: 'pencil', run: () => void rename(t) },
    { label: 'Begin another from it', icon: 'copy', run: () => another(t) },
    { label: 'Rub it out', icon: 'trash', danger: true, run: () => rubOut(t) },
  ];
  const thing = pencil.things.find((t) => t.key === open);
  const gone = !thing && plan.things.find((t) => t.key === open);
  const dated = plan.things.some((t) => !t.done && t.day !== null);
  const under = thing ? (
    <Facts key={open} thing={thing} today={plan.today} people={pencil.people} pencilled={changes.some((c) => c.key === open && c.kind !== 'add')} onDays={(to) => place(open, to)} onChange={(to) => (write(change(plan, changes, open, to)), 'drop' in to && setOpen(''))} onInk={() => write(inInk(changes, open))} onShut={() => setOpen('')} />
  ) : gone ? <Gone what={gone.what} onInk={() => (write(inInk(changes, open)), setOpen(''))} /> : null;
  const said = !dated ? 'Nothing here has a day yet. Press a step to give it one in pencil.' : one ? '' : 'The real plan, in ink. Drag anything to begin a try; the plan itself stays as it is until you keep one.';

  return (
    <SheetPage
      tab={tab}
      room="wide"
      crumb={crumb}
      scroll={page}
      className="x-trial-page"
      title={one ? tryName({ ...one, changes }) : `${plan.name} in pencil`}
      lede={said || (changes.length ? `${plural(changes.length, 'change')} in pencil over ${plan.name}. Nothing is written until you keep it.` : `Nothing pencilled yet over ${plan.name}. Drag anything on the plan.`)}
      menu={() => [...(one ? menuOf(one) : []), { label: 'Another try', icon: 'plus', run: () => another() }, { separator: true }, { label: `Open ${plan.name}`, icon: 'forward', run: () => A.openPath(path, { reuse: true }) }]}
      tools={
        <>
          <Tool icon="undo" name="Undo the last pencil mark (Ctrl+Z)" disabled={!steps.current.past.length} onClick={() => step('past')} />
          <Tool icon="redo" name="Put it back (Ctrl+Shift+Z)" disabled={!steps.current.ahead.length} onClick={() => step('ahead')} />
        </>
      }
      acts={
        one ? (
          <>
            <Btn kind="quiet" onClick={() => void rename(one)}>Rename</Btn>
            <Btn kind="quiet" onClick={() => another()}>Another try</Btn>
            <Btn onClick={() => rubOut(one)}>Rub it out</Btn>
            <Btn kind="main" disabled={!canEdit || !changes.length} title={canEdit ? undefined : 'These notes are for reading only here'} onClick={() => setKeeping(true)}>Keep this</Btn>
          </>
        ) : undefined
      }
    >
      {misfits.length > 0 && one && (
        <div className="x-trial-since" role="status">
          <div><b>The real plan has changed since this was pencilled.</b><ul>{misfits.slice(0, 6).map((m, i) => <li key={i}>{m.words}</li>)}{misfits.length > 6 && <li>And {misfits.length - 6} more.</li>}</ul></div>
          <Btn onClick={() => write(changes)}>Right</Btn>
        </div>
      )}
      {tries.length > 1 && <SideBySide ink={plan} tries={tries} elsewhere={elsewhere} at={at} onPick={(id) => (setAt(id), setOpen(''), setStayed(null))} menu={menuOf} />}
      <InShort pencil={pencil} effects={does} />
      <div className="x-trial-body">
        <div className="x-trial-main">
          <div className="x-trial-tools">
            <span className="x-trial-follow"><span>When something moves</span><PickOne name="When something moves" value={follow} onChange={setFollow} of={[{ id: 'just', label: 'only it moves' }, { id: 'waits', label: 'so does what waits on it' }, { id: 'later', label: 'so does everything after it' }]} /></span>
            <span className="x-trial-more">
              <Btn kind="quiet" aria-expanded={form === 'lose'} onClick={() => setForm(form === 'lose' ? '' : 'lose')}>Lose days</Btn>
              <Btn kind="quiet" title="What could go, or be done smaller, when there is less time than it needs" onClick={() => cutDown(path)}>Cut it down</Btn>
              <Btn kind="quiet" aria-expanded={form === 'add'} onClick={() => setForm(form === 'add' ? '' : 'add')}>Add something</Btn>
            </span>
          </div>
          {form === 'lose' && <Lose today={plan.today} onLose={(from, by, dates) => write(slip(plan, changes, from, by, dates), by > 0 ? `${plural(by, 'day')} lost from ${dayName(from, plan.today)}` : `${plural(-by, 'day')} gained from ${dayName(from, plan.today)}`)} onShut={() => setForm('')} />}
          {form === 'add' && <Add people={pencil.people} onAdd={(c) => write([...changes, c])} onShut={() => setForm('')} />}
          {plan.things.some((t) => !t.done) || pencil.things.some((t) => t.isNew) ? (
            <Drawing ink={plan} pencil={pencil} onHold={(key, to) => setLive(to && { key, to })} onPlace={place} onOpen={(key) => setOpen(open === key ? '' : key)} onDrop={(key) => write(change(plan, changes, key, { drop: true }))} open={open} under={under} />
          ) : (
            <None title="Nothing is planned here yet" act={<Btn onClick={() => setForm('add')}>Add something in pencil</Btn>}>Steps and key dates in {plan.name} are drawn here.</None>
          )}
          <p className="x-trial-says" role="status">
            {stayed ? <>{plural(stayed.of.length, 'thing comes', 'things come')} after it in the same part and stayed where {stayed.of.length === 1 ? 'it was' : 'they were'}. <Btn kind="quiet" onClick={moveStayed}>Move {stayed.of.length === 1 ? 'it' : 'them'} too</Btn></> : 'Drag a bar, or its end to make it longer. The arrow keys move a day, with Shift a week, with Alt they change how long it is.'}
          </p>
          {plan.money && <Purses ink={plan} pencil={pencil} onSet={(line, part, to) => write(changeMoney(plan, changes, line, part, to))} />}
        </div>
        <aside className="x-trial-side" aria-label="What this does">
          <h2 className="d-sub">{one ? 'What this does' : 'As it stands'}</h2>
          <Does ink={plan} pencil={pencil} effects={does} elsewhere={elsewhere} onWorkingDays={toWorkingDays} />
        </aside>
      </div>
      {one && keep && <KeepSlip open={keeping} plan={plan} one={one} changes={changes} left={keep.left} onKeep={() => void doKeep()} onClose={() => setKeeping(false)} />}
    </SheetPage>
  );
}

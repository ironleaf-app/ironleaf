// Notes kept by area of life. First what the areas are, then where everything would go (read from what the notes already
// say, every choice the person's), then the move: a safety copy first, links brought along, and a way back. And the
// areas themselves, to rename, put in order or take off.

import { useEffect, useMemo, useState } from 'react';
import { SURE_WORDS, withChoices, type MigrationPlan, type UnitPlan } from '../../../../shared/area-migration';
import { AREA_COLORS, AREA_ICONS, addArea, areaFolderName, changeArea, defaultConfig, moveArea, removeArea, writeAreas, type Area, type AreaColor, type AreaIcon, type AreasConfig } from '../../../../shared/areas';
import type { MigrationApplied } from '../../../../shared/life-api';
import { plural } from '../../../../shared/words';
import { Btn, None, Part, Pick, Row, Rows, Slip, Tick, Wait } from '../../desk/kit/parts';
import { Ask } from '../../desk/sheets/places/Ask';
import { called, Saved } from '../../desk/sheets/places/parts';
import { some } from '../../desk/sheets/today/say';
import { isEnterKey } from '../../lib/enterKey';
import { changeAreas, loadAreas, openArea, renameArea, useAreas } from '../../state/areas';
import { lifeChanged, openLife } from '../../state/life';
import { loadNotes, savePrefs, showError, toast, useApp } from '../../state/store';
import { confirm } from '../Dialogs';
import type { MenuItem } from '../Menu';

const COLOURS: Record<AreaColor, string> = { stone: 'Stone', clay: 'Clay', slate: 'Slate', sky: 'Sky', ochre: 'Ochre', sage: 'Sage', plum: 'Plum', rose: 'Rose', teal: 'Teal' };

/** One to a line: its name, what it holds, and the rest in its menu. */
function List({ config, onChange, onRename, more, canEdit = true }: { config: AreasConfig; onChange(next: (c: AreasConfig) => AreasConfig): void; onRename(a: Area, name: string): void; more?(a: Area): MenuItem[]; canEdit?: boolean }) {
  const [name, setName] = useState('');
  const has = config.areas.some((a) => a.name.toLowerCase() === name.trim().toLowerCase());
  const add = () => {
    if (!name.trim() || has) return;
    onChange((c) => addArea(c, { name: name.trim() }).config);
    setName('');
  };
  const menu = (a: Area, i: number): MenuItem[] => [
    ...(more?.(a) ?? []),
    { label: 'Move up', icon: 'chevronUp', disabled: !canEdit || i === 0, run: () => onChange((c) => moveArea(c, a.id, -1)) },
    { label: 'Move down', icon: 'chevronDown', disabled: !canEdit || i === config.areas.length - 1, run: () => onChange((c) => moveArea(c, a.id, 1)) },
    { label: 'Colour', icon: 'palette', disabled: !canEdit, submenu: AREA_COLORS.map((color) => ({ label: COLOURS[color], checked: a.color === color, run: () => onChange((c) => changeArea(c, a.id, { color })) })) },
    { label: 'Mark', icon: a.icon, disabled: !canEdit, submenu: AREA_ICONS.map((icon: AreaIcon) => ({ label: icon.charAt(0).toLocaleUpperCase('en-AU') + icon.slice(1), icon, checked: a.icon === icon, run: () => onChange((c) => changeArea(c, a.id, { icon })) })) },
    { separator: true },
    { label: 'Keep it out of Today and search', checked: !!a.quiet, disabled: !canEdit, run: () => onChange((c) => changeArea(c, a.id, { quiet: !a.quiet })) },
    { label: 'Leave it out of lists of areas', checked: !!a.hidden, disabled: !canEdit, run: () => onChange((c) => changeArea(c, a.id, { hidden: !a.hidden })) },
    { separator: true },
    { label: 'Take it off the list', icon: 'close', disabled: !canEdit, run: () => onChange((c) => removeArea(c, a.id)) },
  ];
  return (
    <>
      <div className="sl-list d-scroll">
        <Rows name="Areas" className="sl-areas">
          {config.areas.map((a, i) => (
            <Row
              key={a.id}
              name={<Saved name="Its name" value={a.name} disabled={!canEdit} onSave={(v) => v && onRename(a, v)} />}
              say={<Saved name={`What ${a.name} holds`} value={a.about} placeholder="What it holds" disabled={!canEdit} onSave={(about) => onChange((c) => changeArea(c, a.id, { about }))} />}
              aside={a.hidden ? 'Hidden' : a.quiet ? 'Quiet' : undefined}
              menu={() => menu(a, i)}
            />
          ))}
        </Rows>
      </div>
      <p className="sl-chosen">
        <input className="d-box" value={name} placeholder="Another area: Home lab, Church, Sport" aria-label="A new area" disabled={!canEdit} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => isEnterKey(e) && name.trim() && (e.preventDefault(), add())} />
        <Btn disabled={!name.trim() || has || !canEdit} onClick={add}>Add it</Btn>
      </p>
    </>
  );
}

export function Areas({ onClose }: { onClose(): void }) {
  const config = useAreas();
  const canEdit = useApp((s) => s.canEdit);
  if (!config) return <Ask title="Your notes aren’t kept by area yet" say="Every project, note, person and file can have one home: the part of your life it belongs to." ok="Set up your areas" onGo={() => openLife({ kind: 'migration' })} onClose={onClose} />;
  const change = (next: (c: AreasConfig) => AreasConfig) => void changeAreas(next).catch(showError);
  return (
    <Ask title="Areas of life" say="A new name renames the folder too. Taking one off the list leaves its folder and notes where they are." no="Done" onClose={onClose}>
      <List config={config} canEdit={canEdit} onChange={change} onRename={(a, name) => void renameArea(a.id, name).catch(showError)} more={(a) => [{ label: `Open ${a.name}`, icon: 'forward', run: () => (onClose(), openArea(a.id)) }]} />
    </Ask>
  );
}

export function MoveIntoAreas({ onClose }: { onClose(): void }) {
  const had = useAreas();
  const canEdit = useApp((s) => s.canEdit);
  const unfiled = useApp((s) => s.settings?.prefs.captureNoProject);
  const [areas, setAreas] = useState<AreasConfig>(() => had ?? defaultConfig());
  const [step, setStep] = useState<'areas' | 'plan' | 'moving'>(had ? 'plan' : 'areas');
  const [plan, setPlan] = useState<MigrationPlan | null>(null);
  const [said, setSaid] = useState<Record<string, string>>({});
  const [done, setDone] = useState<MigrationApplied | null>(null);
  const [inbox, setInbox] = useState(true);
  useEffect(() => {
    if (step === 'plan' && !plan) window.nv.life.migration.plan(writeAreas(areas)).then((r) => setPlan(r.plan), (err) => (showError(err), setStep('areas')));
  }, [step, plan, areas]);
  const shown = useMemo(() => plan && withChoices(plan, said, areas.areas), [plan, said, areas]);
  const change = (next: (c: AreasConfig) => AreasConfig) => {
    try {
      setAreas(next(areas));
    } catch (err) {
      showError(err);
    }
  };
  const going = shown?.units.filter((u) => u.to) ?? [];

  if (done) {
    const finish = (then?: () => void) => {
      if (inbox && unfiled !== 'inbox') void savePrefs({ captureNoProject: 'inbox', captureNoProjectChosen: true }).catch(showError);
      onClose();
      then?.();
    };
    const undo = async () => {
      if (!(await confirm('Put everything back where it was?', { message: 'Every link comes back with it. The safety copy stays.', ok: 'Put it all back' }))) return;
      try {
        toast((await window.nv.life.migration.undo()).words);
        await loadNotes();
        onClose();
      } catch (err) {
        showError(err);
      }
    };
    const first = areas.areas.find((a) => going.some((u) => u.area === a.id));
    return (
      <Ask title="Everything has its place" say={`${some(done.moved, 'thing', 'things', true)} moved, and ${plural(done.linksUpdated + done.linksPinned, 'link')} came along. A copy of it all, as it was, is in ${done.safety}.`} ok={first ? `Open ${first.name}` : undefined} no="Done" onGo={() => finish(() => openArea(first!.id))} more={<Btn kind="quiet" onClick={() => void undo()}>Undo the move</Btn>} onClose={() => finish()}>
        {unfiled !== 'inbox' && <label className="sl-tick"><Tick on={inbox} name="Send what you jot down with no project to the Inbox" onChange={setInbox} /><span>Send what you jot down with no project to the Inbox, to file from there</span></label>}
        {done.problems.length > 0 && <Part name="Left where they were"><ul className="pl-names">{done.problems.map((p) => <li key={p}>{p}</li>)}</ul></Part>}
      </Ask>
    );
  }
  if (step === 'moving')
    return <Slip onClose={() => undefined} name="Moving"><div className="d-slip-in"><h2>Putting everything in its place</h2><p className="d-slip-say">A safety copy first, then each thing with every link to it.</p><Wait lines={3} name="Moving" /></div></Slip>;
  if (step === 'areas')
    return (
      <Ask title="What are the areas of your life?" say="Every project, note, person and file gets one home. Name them as you live them. Nothing moves yet." ok="See where everything goes" onGo={areas.areas.length ? () => (setPlan(null), setStep('plan')) : undefined} onClose={onClose}>
        <List config={areas} onChange={change} onRename={(a, name) => setAreas((c) => ({ ...c, areas: c.areas.map((x) => (x.id === a.id ? { ...x, name, folder: areaFolderName(name) } : x)) }))} />
      </Ask>
    );
  const move = async () => {
    setStep('moving');
    try {
      const r = await window.nv.life.migration.apply(said, writeAreas(areas));
      await Promise.all([loadAreas(true), loadNotes()]);
      lifeChanged();
      setDone(r);
    } catch (err) {
      setStep('plan');
      throw err;
    }
  };
  const rows = (of: UnitPlan[], name: string) => (
    <Rows name={name}>
      {of.map((u) => (
        <Row
          key={u.path}
          name={called(u.title.replace(/\.canvas$/, ''))}
          say={u.why.join('. ')}
          title={u.to ? `${u.path} to ${u.to}` : u.path}
          facts={[u.folder && u.files > 1 && plural(u.files, 'file'), u.to && u.sure !== 'sure' && SURE_WORDS[u.sure]].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
          aside={<Pick name={`Where ${u.title} goes`} menu={() => [...areas.areas.map((a) => ({ label: a.name, icon: a.icon, checked: u.area === a.id, run: () => setSaid((s) => ({ ...s, [u.path]: a.id })) })), { separator: true }, { label: 'Leave it where it is', checked: !u.to, run: () => setSaid((s) => ({ ...s, [u.path]: '' })) }]}>{u.to ? areas.areas.find((a) => a.id === u.area)?.name : 'Leave it'}</Pick>}
        />
      ))}
    </Rows>
  );
  const unsure = shown?.units.filter((u) => !u.to) ?? [];
  return (
    <Ask
      wide
      title="Where everything would go"
      say="Read from your tags, your links and who is named where. Change any of it. A safety copy is made first, and it can all be put back."
      ok={going.length ? `Move ${plural(going.length, 'thing')}` : 'Move them'}
      onGo={canEdit && going.length ? move : undefined}
      more={<Btn kind="quiet" onClick={() => setStep('areas')}>Change the areas</Btn>}
      onClose={onClose}
    >
      {!shown ? <Wait name="Reading your notes" /> : (
        <div className="sl-list d-scroll">
          {!shown.units.length && <None title="Everything has its place already." />}
          {unsure.length > 0 && <Part name="Where do these belong?" count={unsure.length}>{rows(unsure, 'Without an area')}</Part>}
          {areas.areas.map((a) => {
            const of = going.filter((u) => u.area === a.id);
            return of.length > 0 && <Part key={a.id} name={a.name} count={of.length}>{rows(of, a.name)}</Part>;
          })}
          {shown.stays.length > 0 && (
            <details className="pl-more">
              <summary>Staying where they are <span className="d-count">{shown.stays.length}</span></summary>
              <ul className="pl-names">{shown.stays.map((s) => <li key={s.path}>{s.path.replaceAll('/', ' / ')}<small>{s.why}</small></li>)}</ul>
            </details>
          )}
        </div>
      )}
    </Ask>
  );
}

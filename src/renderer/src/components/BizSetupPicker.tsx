// Set up for a business: pick the kind of work, read what it makes, name the folder. It is all ordinary notes, nothing
// already there is changed, and one press takes it back.

import { useMemo, useState, type FormEvent } from 'react';
import { BIZ_SETUPS, bizSetupById, planBizSetup, type BizSetupFile, type BizTeamSize } from '../../../shared/biz-setups';
import { cleanStarterFolder } from '../../../shared/starter-templates';
import { readView } from '../../../shared/views';
import { joinNames, plural } from '../../../shared/words';
import { Btn, Field, Find, Meter, PickOne, Row, Rows, Slip, Tick } from '../desk/kit/parts';
import { errorMessage } from '../lib/errors';
import * as A from '../state/actions';
import { startBizSetup, undoBizSetup, type BizSetupResult } from '../state/bizSetups';
import { todayIso } from '../state/starterTemplates';
import { useApp } from '../state/store';

const nameOf = (path: string) => path.split('/').pop()!.replace(/\.(view\.json|canvas|md)$/i, '');
const SIZES: readonly { id: BizTeamSize; label: string }[] = [
  { id: 'solo', label: 'Just me' },
  { id: 'small', label: 'Two to ten' },
  { id: 'growing', label: 'More than ten' },
];
const PARTS = [
  { id: 'boards', name: 'Boards and a calendar', of: (f: BizSetupFile) => f.path.endsWith('.view.json') },
  { id: 'templates', name: 'Templates to start from', of: (f: BizSetupFile) => f.path.includes('/Templates/') },
  { id: 'checklists', name: 'Checklists', of: (f: BizSetupFile) => f.path.endsWith('.md') && /checklist/i.test(f.path) },
  { id: 'dashboard', name: 'A dashboard', of: (f: BizSetupFile) => f.path.endsWith('.canvas') },
] as const;

/** What a part holds, named; a board with the steps on it. */
const holds = (files: BizSetupFile[]) =>
  joinNames(files.map((f) => {
    const steps = f.path.endsWith('.view.json') ? readView(f.text).def.groupOrder : [];
    const name = nameOf(f.path).replace(/ (template|checklist)$/i, '');
    return steps.length ? `${name} (${steps.join(', ')})` : name;
  }));

export function BizSetupPicker({ setup, onClose }: { setup?: string; onClose(): void }) {
  const notes = useApp((s) => s.notes);
  const files = useApp((s) => s.files);
  const [id, setId] = useState(bizSetupById(setup ?? '')?.id ?? BIZ_SETUPS[0].id);
  const [find, setFind] = useState('');
  const [business, setBusiness] = useState('');
  /** The folder as typed; until then it follows the business's name. */
  const [typed, setTyped] = useState<string | null>(null);
  const [size, setSize] = useState<BizTeamSize>('small');
  const [parts, setParts] = useState({ boards: true, templates: true, checklists: true, dashboard: true });
  const [examples, setExamples] = useState(false);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState('');
  const [result, setResult] = useState<BizSetupResult | null>(null);

  const kind = bizSetupById(id)!;
  const today = todayIso();
  const folder = typed ?? (business.trim() ? cleanStarterFolder(business, kind.folder) : kind.folder);
  const options = useMemo(() => ({ businessName: business.trim() || undefined, teamSize: size, parts }), [business, size, parts]);
  const have = useMemo(() => [...notes.map((n) => n.path), ...files.map((f) => f.rel)], [notes, files]);
  const plan = useMemo(() => (folder.trim() ? planBizSetup(id, folder, today, have, examples, options) : null), [id, folder, today, have, examples, options]);
  const whole = useMemo(() => planBizSetup(id, kind.folder, today, [], false, { teamSize: size }).files, [id, kind.folder, today, size]);
  const words = find.trim().toLowerCase();
  const shown = BIZ_SETUPS.filter((s) => `${s.name} ${s.category} ${s.words} ${s.highlights.join(' ')}`.toLowerCase().includes(words));

  const close = () => !busy && onClose();
  const open = (path: string) => {
    A.openPath(path, { where: 'tab' });
    onClose();
  };
  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (!plan?.files.length || busy) return;
    setFailed('');
    setBusy({ done: 0, total: plan.files.length });
    try {
      setResult(await startBizSetup(id, folder.trim(), examples, { options, openImmediately: false, onProgress: (done, total) => setBusy({ done, total }) }));
    } catch (err) {
      setFailed(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  if (result) {
    const doors = [
      [result.boardPath, 'Move each job along as it goes.'],
      [result.calendarPath, 'Every due date on one page.'],
      [result.dashboardPath, 'Counted from your notes as they change.'],
      [result.startHerePath, 'What is in the folder, and the first things to do.'],
    ] as const;
    return (
      <Slip name={`${result.businessName} is ready`} onClose={onClose}>
        <div className="d-slip-in">
          <h2>{result.businessName} is ready</h2>
          <p className="d-slip-say">{plural(result.made.length, 'file')} made in “{result.folder}”{result.skipped.length > 0 && `, and ${plural(result.skipped.length, 'file')} already there left alone`}.</p>
          <Rows name="Open">{doors.map(([path, say]) => path && <Row key={path} name={nameOf(path)} say={say} onOpen={() => open(path)} />)}</Rows>
          <div className="d-slip-acts">
            <Btn kind="quiet" onClick={() => void undoBizSetup(result.made).then((undone) => undone && onClose())}>Undo it all</Btn>
            <Btn kind="main" autoFocus onClick={onClose}>Done</Btn>
          </div>
        </div>
      </Slip>
    );
  }
  return (
    <Slip wide name="Set up for a business" className="tm-biz" onClose={close}>
      <form className="d-slip-in" onSubmit={(e) => void make(e)}>
        <h2>Set up for a business</h2>
        <p className="d-slip-say">Pick the kind of work. It makes a folder of ordinary notes, and touches nothing you have.</p>
        <div className="tm-biz-in">
          <div>
            <Find value={find} onChange={setFind} placeholder="Find your work" autoFocus />
            <Rows name="Kinds of work">{shown.map((s) => <Row key={s.id} name={s.name} on={s.id === id} onOpen={() => setId(s.id)} />)}</Rows>
            {!shown.length && <p className="d-said">Nothing goes by that name. General team suits most work.</p>}
          </div>
          <div className="tm-biz-this">
            <p className="d-said">{kind.words}</p>
            <ul className="tm-ticks">
              {PARTS.map((p) => <li key={p.id}><Tick on={parts[p.id]} name={p.name} onChange={(on) => setParts({ ...parts, [p.id]: on })} /><span><b>{p.name}</b><small>{holds(whole.filter(p.of))}</small></span></li>)}
              <li><Tick on={examples} name="Some made-up examples" onChange={setExamples} /><span><b>Some made-up examples</b><small>All in one folder, called Examples. Delete it when you have seen enough.</small></span></li>
            </ul>
            <div className="d-form">
              <Field name="Business name"><input className="d-box" value={business} placeholder={kind.name} onChange={(e) => setBusiness(e.target.value)} /></Field>
              <Field name="Folder"><input className="d-box" value={folder} spellCheck={false} onChange={(e) => setTyped(e.target.value)} /></Field>
              <div className="d-field" data-wide><span>How many people</span><PickOne<BizTeamSize> name="How many people" of={SIZES} value={size} onChange={setSize} /></div>
            </div>
          </div>
        </div>
        {failed ? <p className="tm-wrong" role="alert">{failed}</p> : plan && plan.skipped.length > 0 && <p className="d-said" role="status">{plan.files.length ? `“${plan.folder}” is there already: only what is missing is added.` : `All of this is in “${plan.folder}” already. Give the folder another name for a fresh copy.`}</p>}
        <div className="d-slip-acts">
          {busy && <Meter done={busy.done} of={busy.total} say={`${busy.done} of ${busy.total} files made`} />}
          <span className="d-gap" />
          <Btn kind="quiet" disabled={!!busy} onClick={close}>Cancel</Btn>
          <Btn type="submit" kind="main" disabled={!!busy || !plan?.files.length}>{busy ? 'Making it' : 'Set it up'}</Btn>
        </div>
      </form>
    </Slip>
  );
}

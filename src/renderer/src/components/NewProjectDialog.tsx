// A new project: its name, what kind it is, and which area it goes in. The kind gives it its first parts, all the
// person's to change. Where finished ones like it are known, their steps can be its first plan (parts/ways/FirstPlan).

import { useEffect, useState } from 'react';
import { homeArea } from '../../../shared/areas';
import { fitTypedName } from '../../../shared/paths';
import { isProjectProps, type ProjectEdit } from '../../../shared/project-file';
import { emptyWorkspace, KINDS, PROJECT_KINDS, writeWorkspace } from '../../../shared/project-workspace';
import type { TemplateInfo } from '../../../shared/templates';
import { joinNames, plural } from '../../../shared/words';
import { Btn, Field, Slip, Word } from '../desk/kit/parts';
import { useStill } from '../desk/kit/still';
import { FirstPlan, type FirstStep } from '../parts/ways/FirstPlan';
import { usePlanLike } from '../parts/ways/like';
import { inWords, quote } from '../../../shared/noticed/say';
import * as A from '../state/actions';
import { currentArea, getAreas, useAreas } from '../state/areas';
import { loadNotes, showError, toast, useApp } from '../state/store';
import { markTemplateUsed } from '../state/templateUsed';

export function startsWith(c?: TemplateInfo['counts']): string {
  if (!c || (!c.next && !c.dates && !c.risks)) return 'Just the name';
  return [c.next && plural(c.next, 'next step', 'next steps'), c.dates && plural(c.dates, 'date', 'dates'), c.risks && plural(c.risks, 'risk', 'risks')].filter(Boolean).join(', ');
}

const usable = (a?: { quiet?: boolean; hidden?: boolean }) => !!a && !a.quiet && !a.hidden;
const kindOfShape = (t?: TemplateInfo) => PROJECT_KINDS.find((k) => KINDS[k].template === t?.builtIn);

export function NewProjectDialog({ template, onClose }: { template?: string; onClose(): void }) {
  const [shapes, setShapes] = useState<TemplateInfo[]>([]);
  const [chosen, setChosen] = useState(template ?? '');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState('');
  /** Whether the steps of the finished ones are shown, and which of those not to go by. */
  const [planning, setPlanning] = useState(false);
  const [but, setBut] = useState<readonly string[]>([]);
  const like = usePlanLike(job.trim() || name, but);
  const found = useStill(like);
  const notes = useApp((s) => s.notes);
  const areas = useAreas()?.areas.filter(usable) ?? [];
  // The area the person is in, else where new things go.
  const [areaId, setAreaId] = useState(() => [currentArea(), homeArea(getAreas())].find(usable)?.id ?? '');
  useEffect(() => {
    window.nv.templates.list().then((r) => {
      const list = r.templates.filter((t) => t.kind === 'project');
      setShapes(list);
      if (!template) setChosen(list.find((t) => t.builtIn === 'project-blank')?.path ?? '');
    }, () => undefined);
  }, [template]);

  const fit = fitTypedName(name.trim() || (planning ? job : ''), 120, false);
  const clash = fit.name ? notes.find((n) => isProjectProps(n.props) && n.title.toLowerCase() === fit.name.toLowerCase()) : undefined;
  const kinds = shapes.flatMap((t) => { const k = kindOfShape(t); return k ? [{ path: t.path, name: k === 'plain' ? 'Simple' : KINDS[k].name, line: k === 'plain' ? 'Next steps, notes, files and people. Add more as it grows.' : KINDS[k].line, k }] : []; }).sort((a, b) => Number(b.k === 'plain') - Number(a.k === 'plain') || PROJECT_KINDS.indexOf(a.k) - PROJECT_KINDS.indexOf(b.k));
  const own = shapes.filter((t) => !kindOfShape(t));

  const open = (path: string) => (onClose(), A.openPath(path, { where: 'tab', mode: 'page' }));
  const make = async (first: readonly FirstStep[] = [], due = '') => {
    if (!fit.name || busy) return;
    if (clash) return open(clash.path);
    setBusy(true);
    try {
      const file = await window.nv.projects.create(fit.name, undefined, chosen || undefined, areas.find((a) => a.id === areaId)?.folder);
      if (fit.cut) toast('That name was shortened to fit.');
      if (chosen) markTemplateUsed(chosen);
      const kind = kindOfShape(shapes.find((t) => t.path === chosen));
      if (kind) await window.nv.workspace.save(file, writeWorkspace({ ...emptyWorkspace(file, kind), order: KINDS[kind].sections })).catch(showError);
      if (first.length) {
        // The one step a plain new page comes with is only there to be written over; a template's own steps stay.
        const { project } = await window.nv.projects.view(file);
        const over: ProjectEdit[] = project.next.length === 1 ? [{ kind: 'remove', list: 'next', index: 0 }] : [];
        const edits: ProjectEdit[] = [...over, ...first.map((item): ProjectEdit => ({ kind: 'add', list: 'next', item: { ...item } }))];
        await window.nv.projects.edit(file, due ? [{ kind: 'set', field: 'due', value: due }, ...edits] : edits);
        toast(`It begins with ${plural(first.length, 'step')} from how you did it before.`, { label: 'Take them out', run: () => void window.nv.projects.undo(file).then(() => toast('The steps are out again.'), showError) });
      }
      await loadNotes();
      open(file);
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  };
  const choice = (path: string, title: string, line?: string) => (
    <label key={path || 'none'}>
      <input type="radio" name="kind" checked={chosen === path} onChange={() => setChosen(path)} />
      <b>{title}</b>
      {line && <span>{line}</span>}
    </label>
  );

  const next = found?.steps.length ? found : null;
  if (planning && like) return (
    <Slip wide onClose={onClose} name="A first plan">
      <FirstPlan job={job.trim() || name.trim()} like={like} but={but} onBut={(path, out) => setBut((b) => (out ? [...b, path] : b.filter((x) => x !== path)))} busy={busy} onBack={() => setPlanning(false)} onMake={(steps, due) => void make(steps, due)} />
    </Slip>
  );

  return (
    <Slip wide onClose={onClose} name="New project">
      <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), void make())}>
        <h2>New project</h2>
        <Field name="What is it called?"><input className="d-box" autoFocus spellCheck={false} value={name} placeholder="Open the second shop" onChange={(e) => setName(e.target.value)} /></Field>
        {clash && <p className="d-slip-say">“{clash.title}” is already a project. <Word onClick={() => open(clash.path)}>Open it</Word></p>}
        {!!found?.past && (
          <div className="x-ways-job">
            <Field name="What is the job?"><input className="d-box" value={job} placeholder="In a few words, like paint the hall" onChange={(e) => setJob(e.target.value)} /></Field>
            <p aria-live="polite">
              <span>{next ? `You have done ${next.like.length === 1 ? 'one like it' : `${inWords(next.like.length)} like it`}: ${joinNames(next.like.map((p) => quote(p.name, 48)))}.` : 'When you have finished one like it, its steps can be the first plan.'}</span>
              {next && <Btn onClick={() => setPlanning(true)}>Start from how you did {next.like.length === 1 ? 'it' : 'them'}</Btn>}
            </p>
          </div>
        )}
        <fieldset className="pj-kinds">
          <legend className="d-vh">What kind of project is it?</legend>
          {!kinds.some((k) => k.k === 'plain') && choice('', 'Simple', 'Just the name. Write in the rest as you go.')}
          {kinds.map((k) => choice(k.path, k.name, k.line))}
          {own.map((t) => choice(t.path, t.name, t.description || `Starts with ${startsWith(t.counts).toLocaleLowerCase('en-AU')}`))}
        </fieldset>
        {areas.length > 0 && (
          <Field name="Which area is it in?">
            <select className="d-box" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              <option value="">None</option>
            </select>
          </Field>
        )}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit" disabled={!fit.name || busy}>{clash ? 'Open it' : 'Make the project'}</Btn>
        </div>
      </form>
    </Slip>
  );
}

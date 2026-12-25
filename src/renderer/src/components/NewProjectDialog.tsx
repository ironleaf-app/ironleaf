// A new project: its name, what kind it is, and which area it goes in. The kind gives it its first parts, all the
// person's to change.

import { useEffect, useState } from 'react';
import { homeArea } from '../../../shared/areas';
import { fitTypedName } from '../../../shared/paths';
import { isProjectProps } from '../../../shared/project-file';
import { emptyWorkspace, KINDS, PROJECT_KINDS, writeWorkspace } from '../../../shared/project-workspace';
import type { TemplateInfo } from '../../../shared/templates';
import { plural } from '../../../shared/words';
import { Btn, Field, Slip } from '../desk/kit/parts';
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

  const fit = fitTypedName(name, 120, false);
  const clash = fit.name ? notes.find((n) => isProjectProps(n.props) && n.title.toLowerCase() === fit.name.toLowerCase()) : undefined;
  const kinds = shapes.flatMap((t) => { const k = kindOfShape(t); return k ? [{ path: t.path, name: k === 'plain' ? 'Simple' : KINDS[k].name, line: k === 'plain' ? 'Next steps, notes, files and people. Add more as it grows.' : KINDS[k].line, k }] : []; }).sort((a, b) => Number(b.k === 'plain') - Number(a.k === 'plain') || PROJECT_KINDS.indexOf(a.k) - PROJECT_KINDS.indexOf(b.k));
  const own = shapes.filter((t) => !kindOfShape(t));

  const open = (path: string) => (onClose(), A.openPath(path, { where: 'tab', mode: 'page' }));
  const make = async () => {
    if (!fit.name || busy) return;
    if (clash) return open(clash.path);
    setBusy(true);
    try {
      const file = await window.nv.projects.create(fit.name, undefined, chosen || undefined, areas.find((a) => a.id === areaId)?.folder);
      if (fit.cut) toast('That name was shortened to fit.');
      if (chosen) markTemplateUsed(chosen);
      const kind = kindOfShape(shapes.find((t) => t.path === chosen));
      if (kind) await window.nv.workspace.save(file, writeWorkspace({ ...emptyWorkspace(file, kind), order: KINDS[kind].sections })).catch(showError);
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

  return (
    <Slip onClose={onClose} name="New project">
      <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), void make())}>
        <h2>New project</h2>
        <Field name="What is it called?"><input className="d-box" autoFocus spellCheck={false} value={name} placeholder="Open the second shop" onChange={(e) => setName(e.target.value)} /></Field>
        {clash && <p className="d-slip-say">“{clash.title}” is already a project. <button type="button" className="d-link" onClick={() => open(clash.path)}>Open it</button></p>}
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

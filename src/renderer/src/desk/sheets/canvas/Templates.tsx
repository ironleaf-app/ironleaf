// Ready-made canvases to start from or to put on one, and the person's own, each drawn small.

import { useEffect, useMemo, useState } from 'react';
import type { CanvasBoard } from '../../../../../shared/project-canvas';
import * as A from '../../../state/actions';
import { getState } from '../../../state/store';
import { isDashboardBoard } from '../../../views/canvas/whiteboard/model';
import { boardPreview, templatePreview, WHITEBOARD_TEMPLATES, type TemplatePreview, type WhiteboardTemplate } from '../../../views/canvas/whiteboard/templates';
import { Btn, Field } from '../../kit/parts';
import { newId, paperOf } from './look';

/** A canvas small: its frames, cards and lines, in ink and coloured paper. */
function Small({ of }: { of: TemplatePreview }) {
  return (
    <svg viewBox={of.viewBox} aria-hidden="true">
      {of.items.filter((i) => i.kind === 'frame').map((i, n) => <rect key={n} data-kind="frame" x={i.x} y={i.y} width={i.width} height={i.height} />)}
      {of.edges.map((e, n) => <line key={n} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} />)}
      {of.items.filter((i) => i.kind !== 'frame').map((i, n) => (i.path ? <path key={n} d={i.path} transform={`translate(${i.x} ${i.y})`} data-kind={i.kind} style={{ ['--paper' as string]: paperOf(i.color) }} /> : <rect key={n} data-kind={i.kind} x={i.x} y={i.y} width={i.width} height={i.height} style={{ ['--paper' as string]: paperOf(i.color) }} />))}
    </svg>
  );
}
interface Choice {
  id: string;
  name: string;
  say: string;
  of: TemplatePreview;
  built(): { nodes: CanvasBoard['nodes']; edges: CanvasBoard['edges'] };
  template?: WhiteboardTemplate;
}

/** Ready-made canvases, and the person's own (kept in Templates). `naming`: a new canvas is being made, so it asks for a name. */
export function Templates({ naming, onPick, onClose }: { naming?: boolean; onPick(got: { nodes: CanvasBoard['nodes']; edges: CanvasBoard['edges']; template?: string; name: string }): void; onClose(): void }) {
  const [name, setName] = useState('');
  const [own, setOwn] = useState<Choice[]>([]);
  const [chosen, setChosen] = useState('');
  useEffect(() => {
    let alive = true;
    const files = getState().files.filter((f) => /^Templates\/.*\.canvas$/i.test(f.rel));
    void Promise.all(files.map(async (f): Promise<Choice[]> => {
      try {
        const b = JSON.parse(await window.nv.files.readText(f.rel)) as CanvasBoard;
        if (isDashboardBoard(f.rel, b)) return [];
        return [{ id: f.rel, name: A.titleOf(f.rel), say: 'Yours', of: boardPreview(b.nodes, b.edges ?? []), built: () => fresh(b) }];
      } catch {
        return [];
      }
    })).then((all) => alive && setOwn(all.flat()));
    return () => void (alive = false);
  }, []);
  const ready = useMemo<Choice[]>(() => WHITEBOARD_TEMPLATES.map((t) => ({ id: t.id, name: t.name, say: t.summary, of: templatePreview(t), built: () => t.build(newId), template: t })), []);
  const pick = (t?: Choice) => onPick({ ...(t ? t.built() : { nodes: [], edges: [] }), template: t?.template?.id, name: name.trim() || t?.name || '' });
  const one = [...own, ...ready].find((t) => t.id === chosen);
  return (
    <form className="d-slip-in cv-templates" onSubmit={(e) => { e.preventDefault(); if (naming || one) pick(one); }}>
      <h2>{naming ? 'New canvas' : 'Put a template on it'}</h2>
      {naming && <Field name="Its name"><input className="d-box" autoFocus value={name} placeholder={one?.name ?? 'Untitled canvas'} onChange={(e) => setName(e.target.value)} /></Field>}
      <div className="d-scroll cv-starts">
        {naming && <button type="button" aria-pressed={!chosen} onClick={() => setChosen('')} onDoubleClick={() => pick()}><svg viewBox="0 0 400 240" aria-hidden="true" /><b>Blank paper</b><small>Start with nothing on it</small></button>}
        {[...own, ...ready].map((t) => <button key={t.id} type="button" aria-pressed={chosen === t.id} onClick={() => setChosen(t.id)} onDoubleClick={() => pick(t)}><Small of={t.of} /><b>{t.name}</b><small>{t.say}</small></button>)}
      </div>
      <div className="d-slip-acts"><Btn kind="quiet" onClick={onClose}>Cancel</Btn><Btn kind="main" type="submit" disabled={!naming && !one}>{naming ? 'Make it' : 'Put it on'}</Btn></div>
    </form>
  );
}
/** A saved canvas's cards and lines with names of their own. */
function fresh(b: CanvasBoard) {
  const ids = new Map(b.nodes.map((n) => [n.id, newId()]));
  return {
    nodes: b.nodes.map((n) => ({ ...structuredClone(n), id: ids.get(n.id)!, nvLocked: undefined, neuralvault: undefined })),
    edges: (b.edges ?? []).filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)).map((e) => ({ ...structuredClone(e), id: newId(), fromNode: ids.get(e.fromNode)!, toNode: ids.get(e.toNode)!, neuralvault: undefined })),
  };
}

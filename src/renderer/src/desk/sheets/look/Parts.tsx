// A paper for each part of life: every area and the look its pages wear, then the projects that have one of their own.

import { useMemo, type CSSProperties } from 'react';
import { pageColours } from '../../../../../shared/life-paper';
import { lookNamed, partsOf } from '../../../../../shared/looks';
import { isFinished } from '../../../../../shared/finished';
import { isProjectProps } from '../../../../../shared/project-file';
import { openMenu } from '../../../components/Menu';
import { choosePaper, putOnPaper, useOwners, type PartOfLife } from '../../../parts/life-paper/worn';
import { areaOfPath, useAreas } from '../../../state/areas';
import { openLife } from '../../../state/life';
import { useApp } from '../../../state/store';
import { Btn, Part, Tool, Word } from '../../kit/parts';
import { Setting } from '../settings/parts';
import { useDark, useLook } from './worn';

export function PartsOfLife() {
  const config = useAreas();
  const owners = useOwners();
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const dark = useDark();
  const { look, lookChanges, looks } = useLook();
  const mine = partsOf({ look, lookChanges, looks });
  const areas = (config?.areas ?? []).filter((a) => !a.hidden || a.look);
  const others = useMemo(
    () => notes.filter((n) => isProjectProps(n.props) && !isFinished(String(n.props?.status ?? '')) && !owners.some((o) => o.path === n.path)).toSorted((a, b) => a.title.localeCompare(b.title)),
    [notes, owners],
  );
  const row = (of: PartOfLife, key: string, name: string, id: string | undefined, say?: string) => {
    const is = id ? lookNamed(id, looks) : undefined;
    return (
      <Setting key={key} name={name} say={id && !is ? `Its look, “${id}”, isn’t on this PC, so its pages look like the rest of the window.` : say}>
        <button type="button" className="h-paper" disabled={!canEdit} aria-haspopup="dialog" aria-label={`The paper for ${name}: ${is?.name ?? 'like the rest of the window'}`} onClick={() => choosePaper(of)}>
          <i style={pageColours(is?.parts ?? mine, dark) as CSSProperties} aria-hidden="true">Aa</i>
          <span>{is?.name ?? 'Like the rest'}</span>
        </button>
        {id && <Tool icon="close" name={`Take the paper off ${name}`} disabled={!canEdit} onClick={() => putOnPaper(of, undefined)} />}
      </Setting>
    );
  };
  return (
    <Part
      id="look-life"
      name="A paper for each part of life"
      acts={others.length > 0 && <Btn kind="quiet" disabled={!canEdit} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, others.map((n) => ({ label: n.title, run: () => choosePaper({ is: 'project', path: n.path }) })))}>Give a project its own</Btn>}
    >
      <p className="d-said">Its pages wear the colours of another look, so you know where you are before you read a word. The desk, the letters and everything else stay as they are.</p>
      {areas.map((a) => row({ is: 'area', id: a.id }, a.id, a.name, a.look, a.about))}
      {owners.map((o) => row({ is: 'project', path: o.path }, o.path, notes.find((n) => n.path === o.path)?.title ?? o.path, o.look, `A project${areaOfPath(o.path) ? ` in ${areaOfPath(o.path)!.name}` : ''}. This comes before its area’s.`))}
      {!config && <p className="d-said">Your notes aren’t in areas yet, so only projects can have one. <Word onClick={() => openLife({ kind: 'migration' })}>Put them in areas</Word>.</p>}
    </Part>
  );
}

// A change the review would make to a project: ticked, and its day, its words or how the project is going changed where
// it stands. Nothing is written until the week is finished.

import { useState } from 'react';
import { longDay } from '../../../../../shared/hub';
import { HEALTHS } from '../../../../../shared/project-file';
import { isoDay, readDay, shortDay } from '../../../../../shared/timeline';
import type { ReviewProposal } from '../../../../../shared/weekly-review';
import type { MenuItem } from '../../../components/Menu';
import { Pick, Row, Tick, Tool } from '../../kit/parts';
import { dayMenu, plain, Write } from '../projects/edit';
import { cap, said } from './say';

const LABEL = { health: 'How it is going', update: 'Say this week’s update', next: 'Add a next step', status: '' };

/** `drop`: one that was added here can be taken off again. */
export function Change({ x, health, today, canEdit, set, drop }: { x: ReviewProposal; health?: string; today: number; canEdit: boolean; set(next: Partial<ReviewProposal>): void; drop?(): void }) {
  const [writing, setWriting] = useState(false);
  const words = x.kind === 'update' || x.kind === 'next';
  const label = x.kind === 'move' ? `Move ${plain(x.step ?? '')} to` : LABEL[x.kind];
  return (
    <Row
      tick={<Tick on={x.accept} name={said(x.words)} disabled={!canEdit} onChange={() => set({ accept: !x.accept })} />}
      name={
        x.kind === 'status' ? said(x.words) : x.kind === 'health' ? (
          <>Say it is <Pick name="How it is going" menu={(): MenuItem[] => HEALTHS.map((h) => ({ label: cap(h), checked: x.value === h, run: () => set({ value: h, accept: true, words: `Health: ${cap(health) || 'not set'} → ${cap(h)}` }) }))}>{x.value}</Pick></>
        ) : x.kind === 'move' ? (
          <>{label} <Pick name="Its new day" menu={() => dayMenu({ today: isoDay(today), had: x.value, set: (iso) => iso && set({ value: shortDay(readDay(iso, today)!, today), accept: true }) }).filter((i) => !('label' in i && i.label === 'No day'))}>{longDay(isoDay(readDay(x.value, today) ?? today), isoDay(today))}</Pick></>
        ) : label
      }
      say={words ? writing ? <Write value={x.value} name={label} lines={x.kind === 'update'} onDone={(v) => (setWriting(false), v && set({ value: v, accept: true, ...(x.kind === 'next' ? { words: `New next step: ${v}` } : {}) }))} /> : <button type="button" className="pj-cell" title="Change the words" onClick={() => setWriting(true)}>{said(x.value)}</button> : undefined}
      facts={<>{x.by === 'assistant' && <span className="d-pencil">Suggested</span>}{x.why && <span>{said(x.why).replace(/\.$/, '')}</span>}{x.kind === 'health' && health && <span>It says {health} now</span>}</>}
      acts={drop && <Tool icon="close" name="Take it off" size={14} onClick={drop} />}
    />
  );
}

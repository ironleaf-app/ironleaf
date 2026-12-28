// What's new: a made-up page as its parts. Move one, or make the whole into something else, and nothing in it is lost.

import { useState } from 'react';
import { piecesOf, holds, startDraft, take, WHOLES, type Draft, type Step } from '../../../../../shared/mould';
import { Btn, Tool } from '../../kit/parts';

const PAGE = '# Harvest supper\n\n## Notes\n\nThe hall is free on both Saturdays. Last year ran out of chairs by seven.\n\n## Things to do\n\n- [ ] Book the hall\n- [x] Ask Lena about the band\n- [ ] Borrow forty chairs\n\n## Money\n\n| Item | Cost |\n| --- | ---: |\n| Hall | $180 |\n| Band | $250 |\n\n## Who is helping\n\n- Lena, music\n- Omar, food\n';
const start = (): Draft => startDraft('Harvest supper.md', PAGE);
const SOME = ['project', 'report', 'checklist'].map((id) => WHOLES.find((w) => w.id === id)!).filter(Boolean);

export function ArrangeTry() {
  const [past, setPast] = useState<Draft[]>([start()]);
  const draft = past.at(-1)!;
  const go = (step: Step) => {
    const next = take(draft, step, { today: '2027-02-01', taken: () => false, projects: '' });
    if (next) setPast([...past, next]);
  };
  const parts = draft.page.parts;
  return (
    <div className="ar-try">
      <ol>
        {parts.map((p, i) => (
          <li key={p.id}>
            <b>{p.title}</b>
            <span>{holds(p.body) || piecesOf(p.body)[0]?.kind || 'to fill in'}</span>
            <Tool icon="chevronUp" name={`${p.title}: up`} disabled={i === 0} onClick={() => go({ op: 'move', id: p.id, before: parts[i - 1].id })} />
            <Tool icon="chevronDown" name={`${p.title}: down`} disabled={i === parts.length - 1} onClick={() => go({ op: 'move', id: p.id, before: parts[i + 2]?.id ?? null })} />
          </li>
        ))}
      </ol>
      <div className="ar-try-into">
        <span>Make it into</span>
        {SOME.map((w) => <Btn key={w.id} onClick={() => go({ op: 'whole', to: w.id })}>{w.name}</Btn>)}
        {past.length > 1 && <Btn kind="quiet" onClick={() => setPast(past.slice(0, -1))}>Undo</Btn>}
      </div>
    </div>
  );
}

// Try it in pencil, small and in memory: six jobs, two key dates and a budget line. Drag the electrician and watch the
// finish, the money and the clash move. The same reading, sums, sentences and drawing as the sheet; nothing is written.

import { useMemo, useRef, useState } from 'react';
import { parseProject } from '../../../../shared/project-file';
import { change, changeMoney, inInk, move, pencilled, readTrialPlan, type TrialChange } from '../../../../shared/trial';
import { effects, type Job } from '../../../../shared/trial-effects';
import { findings } from '../../../../shared/trial-say';
import { isoDay, readDay } from '../../../../shared/timeline';
import { Btn } from '../../desk/kit/parts';
import { Better, Figure } from './Does';
import { Drawing, type Placed } from './Drawing';

/** Monday 14 December 2026, so the bars always fall on the same weekdays. */
const START = readDay('2026-12-14')!;
const EXTRA = 600;
const day = (n: number) => isoDay(START + n);
const NOTE = [
  '---', 'type: project', 'status: active', 'budget: 9400', '---', '# The back room', '',
  '## Next steps', '',
  `- [ ] Frame the wall — Tom 🛫 ${day(0)} 📅 ${day(1)}`,
  `- [ ] Wire the lights — Dev 🛫 ${day(2)} 📅 ${day(4)} 🆔 wire`,
  `- [ ] Sheet and set — Tom 🛫 ${day(7)} 📅 ${day(8)} 🆔 sheet ⛔ wire`,
  `- [ ] Paint — Rosa 🛫 ${day(9)} 📅 ${day(10)} 🆔 paint ⛔ sheet`,
  `- [ ] Lay the floor — Rosa 🛫 ${day(14)} 📅 ${day(16)} 🆔 floor ⛔ paint`,
  `- [ ] Hang the door — Tom 📅 ${day(17)} ⛔ floor`, '',
  '## Key dates', '', `- ${day(5)}: Inspection`, `- ${day(18)}: Move in`, '',
  '## Budget', '', '| Line | Budget | Spent |', '| --- | ---: | ---: |', '| Wiring | $2,600 | $1,900 |', '| Everything else | $6,800 | $4,400 |', '',
].join('\n');
/** What Dev has on in another project, which is what a late start runs into. */
const ELSEWHERE: Job[] = [{ what: 'Wire the café', person: 'Dev', start: START + 9, day: START + 11, minutes: null, project: 'The café' }];

export function TrialTry() {
  const ink = useMemo(() => readTrialPlan(parseProject(NOTE, 'The back room.md'), START - 1, '', [], { budget: 9400 }), []);
  const [changes, setChanges] = useState<TrialChange[]>([]);
  const [plan, setPlan] = useState(ink);
  const [live, setLive] = useState<{ key: string; to: Placed } | null>(null);
  const [said, setSaid] = useState('Drag Dev’s bar a week to the right.');
  const before = useRef(ink);
  const pencil = useMemo(() => pencilled(plan, live ? move(plan, changes, live.key, live.to, 'waits') : changes), [plan, changes, live]);
  const does = useMemo(() => findings(effects(plan, pencil, ELSEWHERE), pencil).filter((f) => f.id !== 'off' && f.id !== 'late'), [plan, pencil]);
  const wiring = plan.money!.lines[0];
  const dearer = changes.some((c) => c.kind === 'money');
  const keep = () => {
    before.current = plan;
    setPlan(pencil);
    setChanges([]);
    setSaid('Kept. In a project of yours it is written into the note, with one Undo.');
  };
  return (
    <div className="x-trial-try"><div className="x-trial-try-in">
      <Drawing
        ink={plan}
        pencil={pencil}
        ahead={12}
        onHold={(key, to) => setLive(to && { key, to })}
        onPlace={(key, to) => (setLive(null), setChanges(move(plan, changes, key, to, 'waits')), setSaid('What waits on it came too. The ink is still the real plan.'))}
        onDrop={(key) => setChanges(change(plan, changes, key, { drop: true }))}
      />
      <div className="x-trial-try-does">
        <dl>{does.map((f) => <div key={f.id}><dt>{f.name}<Better tone={f.tone} /></dt><dd><Figure f={f} /></dd></div>)}</dl>
        <p role="status">{said}</p>
        <div>
          <Btn kind="quiet" onClick={() => setChanges(dearer ? inInk(changes, wiring.key) : changeMoney(plan, changes, wiring.key, 'spent', (wiring.spent ?? 0) + EXTRA))}>{dearer ? `Wiring without the $${EXTRA}` : `Wiring costs $${EXTRA} more`}</Btn>
          <Btn disabled={!changes.length} onClick={() => (setChanges([]), setSaid('Rubbed out. The plan was never touched.'))}>Rub it out</Btn>
          {plan === ink || changes.length > 0 ? <Btn kind="main" disabled={!changes.length} onClick={keep}>Keep this</Btn> : <Btn kind="main" onClick={() => (setPlan(before.current), setSaid('Back as it was.'))}>Undo</Btn>}
        </div>
      </div>
    </div></div>
  );
}

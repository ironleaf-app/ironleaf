// The next day in its order, before stopping tonight: each thing with its time, what stands in its way under it, and the
// one press that sorts it out. What was sorted out stays in its place and says so.

import { useState } from 'react';
import type { Do, Hitch, NextDay, Step } from '../../../../shared/noticed/day/tomorrow';
import { clockAt, inWords, joinNames, quote, upper } from '../../../../shared/noticed/say';
import type { Letter as Words } from '../../../../shared/letters';
import { Btn, Word } from '../../desk/kit/parts';
import { readJobs } from '../../desk/work/jobs';
import { Letter } from '../../desk/work/Letter';
import * as A from '../../state/actions';
import { openMeetingNoteFor } from '../../state/noteTypes';
import { showError, toast } from '../../state/store';
import { putLines, readNoticed } from '../noticed/noticed';
import { NobodySlip } from '../noticed/slips/Nobody';

/** What it opens with: "Three loose ends, in the order they come." */
export const walkSays = (w: NextDay): string => (w.hitches ? `${upper(inWords(w.hitches))} ${w.hitches === 1 ? 'thing stands' : 'things stand'} in its way. Sort out what you can now, and leave the rest.` : 'Nothing stands in its way.');

export function TomorrowWalk({ of, onLeave }: { of: NextDay; /** Something it does opens a page. */ onLeave(): void }) {
  const [done, setDone] = useState<Readonly<Record<string, string>>>({});
  const [writing, setWriting] = useState<{ key: string; of: Words } | null>(null);
  const [naming, setNaming] = useState<{ h: Hitch; with: Extract<Do, { is: 'who' }>['with'] } | null>(null);
  const say = (key: string, words: string) => setDone((had) => ({ ...had, [key]: words }));
  const go = async (h: Hitch, d: Do) => {
    try {
      switch (d.is) {
        case 'tick':
          await window.nv.tasks.tick(d.path, d.line, d.text, true);
          void readJobs(true);
          return say(h.key, d.label);
        case 'packed':
          await window.nv.noticed.not(d.key);
          void readNoticed();
          return say(h.key, d.label);
        case 'put': return void ((await putLines(d.changes, d.did)) && say(h.key, d.did));
        case 'letter': return setWriting({ key: h.key, of: d.of });
        case 'who': return setNaming({ h, with: d.with });
        case 'remind':
          await window.nv.waveB.addTask(d.line, null);
          toast(d.did);
          return say(h.key, 'You will be reminded');
        case 'note': return void (onLeave(), await openMeetingNoteFor(d.event, of.day));
      }
    } catch (e) {
      showError(e);
    }
  };
  const open = (s: Step) => { onLeave(); void (s.line === undefined ? A.openPath(s.path!, { where: 'current' }) : A.openAtLine(s.path!, s.line, 'current')); };
  return (
    <>
      <ol className="dy-walk" aria-label="The day in order">
        {of.steps.map((s) => (
          <li key={s.key}>
            <time>{s.at === null ? 'Any time' : clockAt(s.at)}</time>
            <div>
              <b>{s.path ? <Word plain onClick={() => open(s)}>{s.name}</Word> : s.name}</b>
              {s.where && <small>{upper(s.where)}</small>}
              {s.hitches.map((h) => (
                <div key={h.key} className="dy-hitch" data-done={done[h.key] ? '' : undefined}>
                  <p>{h.words}</p>
                  {done[h.key] ? <span role="status">{done[h.key].replace(/\.$/, '')}</span> : h.do && <Btn onClick={() => void go(h, h.do!)}>{h.do.label}</Btn>}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {of.also.length > 0 && <p className="dy-also">Also on it: {joinNames([...of.also.slice(0, 4).map((x) => quote(x)), ...(of.also.length > 4 ? [`${inWords(of.also.length - 4)} more`] : [])])}.</p>}
      {writing && <Letter of={writing.of} onClose={() => setWriting(null)} onDone={() => say(writing.key, 'The message is written')} />}
      {naming && <NobodySlip of={{ by: 'tomorrow', key: naming.h.key, words: `Nobody has ${quote(naming.with[0].words)}`, rank: 0, on: [], about: [], from: [], acts: [] }} with={naming.with as never} onClose={() => setNaming(null)} onDone={() => say(naming.h.key, 'It has a name now')} />}
    </>
  );
}

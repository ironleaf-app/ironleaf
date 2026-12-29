// A subject that has no page yet: the page it could have, out of the lines that speak of it. Any line can be left out, and
// nothing is made until it is pressed.

import { useEffect, useState } from 'react';
import { isoDay } from '../../../../shared/days';
import { fullDay, inWords } from '../../../../shared/noticed/say';
import { GAP_GROUPS, pageOf, type Gap, type GapLine } from '../../../../shared/noticed/find/gaps';
import { plural } from '../../../../shared/words';
import { Btn, None, Part, Pick, Slip, Tick, Wait, Word } from '../../desk/kit/parts';
import { saidTitle } from '../../desk/work/notes';
import * as A from '../../state/actions';
import { toast, useApp } from '../../state/store';
import { openSlip } from '../noticed/open';
import type { SlipOf } from '../noticed/slips';

/** All of them, from the map. */
export function openNoPage(): void {
  const words = 'Subjects with no page';
  openSlip({ key: 'no-page', by: 'no-page', words, rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: words, slip: 'no-page', with: null }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
}
const id = (l: GapLine) => `${l.path}\n${l.line}`;

export function NoPageSlip({ with: given, onClose }: SlipOf) {
  const canEdit = useApp((s) => s.canEdit);
  const [gaps, setGaps] = useState<readonly Gap[] | null>(given as Gap[] | null);
  const [at, setAt] = useState(0);
  const [off, setOff] = useState<readonly string[]>([]);
  useEffect(() => { if (!given) void window.nv.noticed.ask<Gap[]>('gaps', '').then((g) => setGaps(g ?? []), () => setGaps([])); }, [given]);
  const today = isoDay(new Date());
  const g = gaps?.[at];
  const on = g?.lines.filter((l) => !off.includes(id(l))) ?? [];
  const make = async () => {
    onClose();
    const path = await A.newNote(undefined, 'current', pageOf(g!, on, today), g!.name);
    if (path) toast(`${g!.name} has a page now.`, { label: 'Undo', run: () => void A.trashPath(path, { quiet: true }) });
  };
  return (
    <Slip wide name="Subjects with no page" className="gf-apart" onClose={onClose}>
      <div className="d-slip-in">
        {!gaps ? <Wait lines={5} name="Reading your notes" /> : !g ? (
          <None title="Every subject has its page.">Something you write about in six notes or more, over three weeks or more, stands here until it has one.</None>
        ) : (
          <>
            <h2>{g.name}</h2>
            <p className="d-slip-say">{`It is in ${inWords(g.notes)} notes since ${fullDay(g.since, today)}, and has no page. This is what they say of it.`}</p>
            {(Object.keys(GAP_GROUPS) as GapLine['group'][]).map((group) => {
              const of = g.lines.filter((l) => l.group === group);
              return of.length > 0 && (
                <Part key={`${g.key} ${group}`} name={GAP_GROUPS[group]}>
                  <ul className="gf-pieces" aria-label={GAP_GROUPS[group]}>
                    {of.map((l) => (
                      <li key={id(l)} data-off={off.includes(id(l)) || undefined}>
                        <Tick on={!off.includes(id(l))} name={`On the page: “${l.words}”`} onChange={(next) => setOff(next ? off.filter((x) => x !== id(l)) : [...off, id(l)])} />
                        <div>
                          <p>{l.words}</p>
                          <small><Word onClick={() => (onClose(), A.openAtLine(l.path, l.line ?? 0, 'current'))}>{saidTitle(l.title)}</Word>{l.day && <span>{fullDay(l.day, today)}</span>}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Part>
              );
            })}
          </>
        )}
        <div className="d-slip-acts">
          {gaps && gaps.length > 1 && <Pick name="Which subject" menu={() => gaps.map((x, i) => ({ label: x.name, hint: plural(x.notes, 'note'), checked: i === at, run: () => (setAt(i), setOff([])) }))}>{`One of ${gaps.length}`}</Pick>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {g && <Btn kind="main" disabled={!canEdit || !on.length} onClick={() => void make()}>Make the page</Btn>}
        </div>
      </div>
    </Slip>
  );
}

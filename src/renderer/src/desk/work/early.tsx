// Late, said early: what won't make its day and is for somebody, with the message to them drafted while there is still time to
// do something about it. Whom it was said to, and the day given, is remembered on this PC, so it is offered once.

import { useState } from 'react';
import { dateOf, daysApart, dueDayWords, midDay } from '../../../../shared/hub';
import { lateLetter, type Letter as Words } from '../../../../shared/letters';
import { isFor } from '../../../../shared/named';
import { plainText } from '../../../../shared/plain-text';
import { todayDataSync } from '../../lib/todayData';
import { toast } from '../../state/store';
import type { AheadView } from './ahead';
import type { Job, JobsApi } from './jobs';
import { Letter } from './Letter';

/** How many days before its day it is worth saying. */
const BEFORE = 14;
const KEEP = 'nv:told-early';
type Told = Record<string, string>;
const readTold = (): Told => { try { return JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Told; } catch { return {}; } };
let told = readTold();

const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** A day still to come as it is written to somebody: "on Thursday" within the week, "on Tue 5 Jan" after it. */
const on = (iso: string, today: string): string => { const n = daysApart(today, iso); return n > 1 && n < 7 ? `on ${NAMES[dateOf(iso).getDay()]}` : midDay(dueDayWords(iso, today)).replace(/^(?=\p{Lu})/u, 'on '); };

export interface Early {
  j: Job;
  who: string;
  due: string;
  lands: string | null;
}
export function useEarly(api: JobsApi, a: AheadView | null) {
  const [writing, setWriting] = useState<{ of: Words; e: Early } | null>(null);
  const [, again] = useState(0);
  const known = api.data?.known ?? [];
  const me = todayDataSync()?.me ?? null;
  const whoFor = (j: Job): string | null => isFor(j.t.words, known, me);
  const of: Early[] = !a ? [] : a.laid.misses.flatMap((m) => {
    const j = a.jobs.get(m.key);
    const who = j && daysApart(a.today, m.due) <= BEFORE ? whoFor(j) : null;
    // Told already, and it is no later than they were told.
    return j && who && !(told[m.key] && (m.lands ?? '9') <= told[m.key]) ? [{ j, who, due: m.due, lands: m.lands }] : [];
  });
  const write = (e: Early) => a && setWriting({ e, of: lateLetter({ who: e.who, words: plainText(e.j.info.title || e.j.t.words), due: on(e.due, a.today), lands: e.lands && on(e.lands, a.today) }) });
  const remember = (e: Early) => {
    told = Object.fromEntries([...Object.entries(told).filter(([k]) => k !== e.j.t.key), [e.j.t.key, e.lands ?? '9']].slice(-200));
    localStorage.setItem(KEEP, JSON.stringify(told));
    again((n) => n + 1);
  };
  const slip = writing && (
    <Letter
      key={writing.e.j.t.key}
      of={writing.of}
      onClose={() => setWriting(null)}
      onDone={() => {
        const { e } = writing;
        remember(e);
        if (e.lands) toast(`The message is ready to send. Its day is still ${midDay(dueDayWords(e.due, a!.today))}.`, { label: `Make it ${midDay(dueDayWords(e.lands, a!.today))}`, run: () => api.setDue([e.j.t], e.lands) }, 14000);
      }}
    />
  );
  return { of, write, whoFor, slip };
}

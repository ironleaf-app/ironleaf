// What a page or a command asks of the same gathering by hand, about one thing: a finder's own reading, without waiting for
// it to have something to say.

import { leftToday } from './day/enough';
import { leaving } from './day/leave';
import { soonToday } from './day/soon';
import { walkTomorrow } from './day/tomorrow';
import { sayWeek } from './day/week';
import { WEEK_BACK, wentWell } from './day/went-well';
import { addDays, isIsoDay } from '../hub';
import { tookLike } from './money/took';
import { delayOf } from './money/delay';
import { diaryOf } from './money/diary';
import { askDays } from './finders/last-day';
import { WAYS_ASKS } from '../project-ways/asks';
import { answerTo } from './find/answer';
import { gapsIn } from './find/gaps';
import { lastTime } from './find/last-time';
import { shortForms } from './find/short';
import { photoAsked } from './find/photo';
import { formAnswers, readFormAsk } from './find/form';
import type { All } from './types';

export const ASKS: Readonly<Record<string, (all: All, about: string) => unknown>> = {
  tomorrow: (all) => walkTomorrow(all),
  enough: (all) => leftToday(all),
  soon: (all) => soonToday(all),
  leave: (all) => leaving(all, true),
  week: (all) => sayWeek(all),
  well: (all, from) => wentWell(all, isIsoDay(from) ? from : addDays(all.today, WEEK_BACK)),
  ...WAYS_ASKS,
  diary: (all, of) => diaryOf(all, of === 'vehicles' ? 'vehicles' : 'house'),
  answer: (all, typed) => answerTo(all, typed.slice(0, 1000)),
  last: (all, typed) => lastTime(all, typed.slice(0, 1000)),
  short: (all) => shortForms(all),
  form: (all, about) => { const f = readFormAsk(about); return f && formAnswers(all, f.asked, f.about); },
  left: (all, key) => all.left?.(key) ?? false,
  photo: (all, about) => photoAsked(all, about),
  gaps: (all) => gapsIn(all).slice(0, 40),
  took: (all, about) => { const p = all.project(about); return p ? { name: p.name, of: tookLike(all, p) } : null; },
  delay: (all, about) => { const p = all.project(about); const d = p && delayOf(all, p); return d ? { path: p.path, name: p.name, delay: d } : null; },
  askBy: (all, about) => Object.fromEntries(askDays(all).filter((a) => a.job.project === about).map((a) => [a.job.key, a.by])),
};

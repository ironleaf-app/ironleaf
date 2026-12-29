// A task written down for a day, or for no day: in that day's own words, on today's note, or in its project when it has one.

import { timeText, timeWritten } from '../../../../../shared/day-hours';
import { dueDayWords, midDay } from '../../../../../shared/hub';
import { setTaskDue } from '../../../../../shared/tasks';
import { docs } from '../../../state/docs';
import { showError, toast } from '../../../state/store';
import { clock, readJobs } from '../../work/jobs';

/** `at`: the minute it is to be done. A time at the end of the words says the same. False when it wasn't added. */
export async function addFor(said: string, day: string | null, today: string, at: number | null = null): Promise<boolean> {
  const typed = at === null ? timeWritten(said) : { words: said.trim(), at };
  if (!typed.words) return false;
  const time = typed.at === null ? null : timeText(typed.at);
  const line = setTaskDue(`- [ ] ${typed.words}`, day, time);
  try {
    const path = await window.nv.waveB.addTask(line, null);
    await readJobs(true);
    toast(day ? `Added for ${midDay(dueDayWords(day, today))}${time ? ` at ${clock(time)}` : ''}.` : 'Added to your tasks.', { label: 'Undo', run: () => void takeOut(path, line).then(() => readJobs(true), showError) });
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}

/** The last line of a note that says just this, taken out again. */
async function takeOut(path: string, line: string): Promise<void> {
  const lines = (await docs.readThrough(path)).split('\n');
  const at = lines.findLastIndex((l) => l.trimEnd() === line);
  if (at < 0) return void toast('It has changed since, so it was left as it is.');
  await docs.writeThrough(path, lines.toSpliced(at, 1).join('\n'), 'today');
}

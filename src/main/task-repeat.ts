// A repeating task ticked on the main side (3.1, 9 Dec 2026; src/shared/task-plan.ts says what the marks mean). Today
// (src/main/hub.ts) and Tasks (src/main/tasks.ts) both tick through here, so one 🔁 line rolls the same way from
// either door: the next one written above it with its days moved on, this one done with "✅ today". Undo (a tick back
// to open) finds the done line again and takes the next one away.

import type { VaultIndex } from './indexer';
import { locateAnyTask } from '../shared/tasks';
import { readTaskRepeat, repeatDoneText, tickRepeatingIn, untickRepeatingIn } from '../shared/task-plan';
import { TASK_LINE } from '../shared/markdown';
import { dayLabel } from '../shared/days';

export interface RepeatHost {
  index: VaultIndex;
  write(rel: string, text: string): Promise<void>;
}

const nice = (iso: string, today: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  const n = Math.round((day.getTime() - new Date(ty, tm - 1, td).getTime()) / 86_400_000);
  return n === 1 ? 'tomorrow' : `on ${dayLabel(day, new Date(ty, tm - 1, td))}`;
};

/** A repeating task's tick (or its Undo) written, with the words to say; null when the line isn't a repeating task
 *  (the caller ticks it the plain way). */
export async function repeatTick(host: RepeatHost, path: string, line: number, text: string, done: boolean, today: string): Promise<{ words: string; line: string } | null> {
  if (!text.includes('🔁') || !readTaskRepeat(text) || !Number.isInteger(line)) return null;
  const content = host.index.content(path);
  if (content === undefined) return null;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  if (done) {
    const n = locateAnyTask(lines, line, text);
    if (n < 0 || TASK_LINE.exec(lines[n])?.[2] !== ' ') return null;
    const rolled = tickRepeatingIn(lines, n, today);
    if (!rolled) return null;
    await host.write(path, rolled.lines.join(eol));
    return { words: rolled.nextDay ? `Done. The next one is ${nice(rolled.nextDay, today)}.` : 'Done.', line: rolled.lines[rolled.n] };
  }
  // Undo: the line as ticked (its words now carry ✅), or as given when it already does.
  const doneText = /✅/u.test(text) ? text : repeatDoneText(text, today);
  if (!doneText) return null;
  const n = locateAnyTask(lines, line + 1, doneText);
  if (n < 0) return null;
  const back = untickRepeatingIn(lines, n);
  if (!back) return null;
  await host.write(path, back.lines.join(eol));
  return { words: 'Not done.', line: back.lines[back.n] };
}

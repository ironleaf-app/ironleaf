// A task where it is written: the few lines round it in its note, to read beside it, and a part of it written under it.
// Pure: tested by tests/task-near-72.test.mjs.

import { TASK_LINE, trackFence, type Fence } from './markdown';
import { doneWords, parseTaskLine } from './tasks';
import { taskTree } from './task-deps';

export interface Round {
  /** The heading it stands under, '' when there is none. */
  under: string;
  /** The lines, as Markdown: tasks by their words alone, this one strong, its parts left out. */
  lines: string[];
}

const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/;
const deep = (l: string): number => /^[ \t]*/.exec(l)![0].replace(/\t/g, '    ').length;

/** What is written round a task, up to `most` lines each way under the same heading. Its own details, set in under it, are
 *  all there. A list of nothing but other tasks says nothing about this one, so it is left out. */
export function roundTask(content: string, line: number, most = 3): Round {
  const all = content.split(/\r?\n/);
  const none: Round = { under: '', lines: [] };
  if (!TASK_LINE.test(all[line] ?? '')) return none;
  let fence: Fence | null = null;
  const fenced = all.map((l) => ((st) => ((fence = st.fence), st.skip))(trackFence(l, fence)));
  const heads = (n: number) => !fenced[n] && HEADING.test(all[n]);
  let top = line;
  while (top > 0 && !heads(top - 1) && all[top - 1].trim() !== '---') top--;
  const under = top > 0 && heads(top - 1) ? HEADING.exec(all[top - 1])![1] : '';
  const tree = taskTree(content);
  const mine = (n: number): boolean => ((up) => up === line || (up != null && mine(up)))(tree.get(n)?.parent);
  const own: number[] = [];
  let end = line + 1;
  for (; end < all.length && !heads(end) && (!all[end].trim() || deep(all[end]) > deep(all[line])); end++) if (all[end].trim() && !mine(end)) own.push(end);
  const near = (from: number, by: 1 | -1): number[] => {
    const out: number[] = [];
    for (let n = from; n >= top && n < all.length && !heads(n) && out.length < most; n += by) if (all[n].trim()) out.push(n);
    return by < 0 ? out.reverse() : out;
  };
  const before = near(line - 1, -1);
  const after = near(end, 1);
  if (![...before, ...own, ...after].some((n) => !TASK_LINE.test(all[n]))) return { under, lines: [] };
  const say = (n: number): string => {
    const m = TASK_LINE.exec(all[n]);
    const t = m && parseTaskLine(all[n]);
    if (!t) return all[n];
    const words = doneWords(t.words);
    return `${m[1]}${t.done ? 'x' : ' '}${m[3]}${n === line ? `**${words}**` : words}`;
  };
  // A gap in the note is a gap here.
  return { under, lines: [...before, line, ...own, ...after].flatMap((n, i) => (i && !all[n - 1].trim() ? ['', say(n)] : [say(n)])) };
}

/** The note with a part written under a task, after the parts it has: set in as they are, or by as much as its own mark. */
export function withPart(content: string, line: number, words: string): string | null {
  const said = words.replace(/\s+/g, ' ').trim();
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const all = content.split(/\r?\n/);
  const m = TASK_LINE.exec(all[line] ?? '');
  if (!m || !said) return null;
  const tree = taskTree(content);
  const parts = [...tree.values()].filter((n) => n.parent === line);
  const last = parts.at(-1);
  // After its last part and whatever is written under that.
  let at = (last?.line ?? line) + 1;
  while (at < all.length && all[at].trim() && deep(all[at]) > deep(all[last?.line ?? line])) at++;
  const lead = /^\s*/.exec(all[line])![0];
  const mark = /^\s*((?:[-*+]|\d{1,9}[.)])\s+)/.exec(all[line])![1];
  const set = last ? /^\s*/.exec(all[last.line])![0] : `${lead}${lead.includes('\t') ? '\t' : ' '.repeat(mark.length)}`;
  return all.toSpliced(at, 0, `${set}- [ ] ${said}`).join(eol);
}

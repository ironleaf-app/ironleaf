// A line to write a task on, at the foot of the group it will stand in. Plain words work as they do in New task: "ring Ana
// on Friday", "every Monday". What it will be given is said beside it while it is typed.

import { useState, type ClipboardEvent } from 'react';
import { lineOf } from '../../../../../shared/capture';
import { owedTo } from '../../../../../shared/contact-beat';
import { dueDayWords, midDay } from '../../../../../shared/hub';
import { readTyped } from '../../../../../shared/task-days';
import { taskEditableRest } from '../../../../../shared/tasks';
import { isEnterKey } from '../../../lib/enterKey';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { showError } from '../../../state/store';
import { lineFor } from '../../work/columns';
import { BOX, offer, type Facts, type JobsApi } from '../../work/jobs';

/** What a task written here is given, and where it is written: a project's next steps, a note, or today's note. */
export interface Under {
  say: string;
  facts?: Facts;
  project?: string;
  /** Somebody it is owed to, who is named in it when it is written. */
  owed?: Parameters<typeof owedTo>[1];
  /** Kept word for word: a day it says is not when it is due. */
  exact?: true;
  /** Kept somewhere of the page's own, which says where it went. */
  write?(words: string, due: string | null): Promise<void>;
}

/** Where one went, and how it is taken out again. */
interface Added {
  said: string;
  back(): Promise<unknown>;
}

/** The last line of a note that says just this, taken out of it. */
async function takeOut(path: string, line: string): Promise<void> {
  const lines = (await docs.readThrough(path)).split('\n');
  const at = lines.findLastIndex((l) => l.trimEnd() === line);
  if (at < 0) throw new Error('It has changed since, so it was left as it is.');
  await docs.writeThrough(path, lines.toSpliced(at, 1).join('\n'), 'task-undo');
}

async function addTask(typed: string, { facts = {}, project, owed, exact, write }: Omit<Under, 'say'>, today: string): Promise<Added | null> {
  const { words: bare, due: said } = exact ? { words: typed.trim(), due: null } : readTyped(typed, today);
  if (!bare) return null;
  const words = owed ? owedTo(bare, owed) : bare;
  const due = said ?? facts.due ?? null;
  if (write) {
    await write(words, due);
    return null;
  }
  const when = due ? ` for ${midDay(dueDayWords(due, today))}` : '';
  if (project) {
    const what = taskEditableRest(lineFor(words, { pressing: facts.pressing })) ?? words;
    await window.nv.projects.edit(project, { kind: 'add', list: 'next', item: { what, ...(facts.who && { who: facts.who }), ...(due && { when: lineOf(new Date(`${due}T12:00:00`)) }) } });
    // A project's next steps start as to do: one written in another column is put there after.
    const made = facts.step && facts.step !== 'todo' && (await window.nv.tasks.view()).tasks.find((t) => t.path === project && !t.done && t.words.includes(words));
    if (made) await window.nv.tasks.mark(made.path, made.line, made.text, BOX[facts.step!]);
    return {
      said: `Added${when}, in ${A.titleOf(project)}.`,
      back: async () => {
        if (made) await window.nv.tasks.mark(made.path, made.line, made.text, BOX.todo);
        await window.nv.projects.undo(project);
      },
    };
  }
  const line = lineFor(words, { ...facts, due });
  const path = await window.nv.waveB.addTask(line, null);
  return { said: `Added${when}, in today’s note.`, back: () => takeOut(path, line) };
}

/** Writes them, and says where they went. Undo takes them all out again. Gives back any it couldn't write. */
export async function addTasks(typed: readonly string[], under: Omit<Under, 'say'>, today: string, many = 'added'): Promise<readonly string[]> {
  const added: Added[] = [];
  let wrong: unknown;
  let n = 0;
  try {
    for (; n < typed.length; n++) added.push(...[await addTask(typed[n], under, today)].filter((a) => a !== null));
  } catch (err) {
    wrong = err;
  }
  if (added.length)
    offer(added.length === 1 ? added[0].said : `${added.length} tasks ${many}.`, async () => {
      for (const a of added.toReversed()) await a.back();
    });
  if (wrong) showError(wrong);
  return typed.slice(n);
}

export function AddHere({ under, api }: { under: Under; api: JobsApi }) {
  const [typed, setTyped] = useState('');
  const add = async (titles: readonly string[]) => {
    const [left, ...more] = await addTasks(titles, under, api.today);
    // Words that couldn't be saved come back, if nothing has been begun since.
    if (left && !more.length) setTyped((now) => now || left);
    api.reload();
  };
  const read = typed.trim() ? readTyped(typed, api.today) : null;
  const due = read && (read.due ?? under.facts?.due);
  return (
    <div className="tk-add">
      <input
        value={typed}
        placeholder={under.say}
        aria-label={under.say}
        onChange={(e) => setTyped(e.target.value)}
        onPaste={(e: ClipboardEvent) => {
          // A pasted list is as many tasks.
          const lines = e.clipboardData.getData('text/plain').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i, '').trim()).filter(Boolean);
          if (typed || lines.length < 2) return;
          e.preventDefault();
          void add(lines);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (isEnterKey(e) && typed.trim()) {
            e.preventDefault();
            void add([typed]);
            setTyped('');
          } else if (e.key === 'Escape') typed ? setTyped('') : e.currentTarget.blur();
        }}
      />
      {read && <span>{due ? dueDayWords(due, api.today) : 'No day'}</span>}
    </div>
  );
}

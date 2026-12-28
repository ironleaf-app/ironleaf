// A practice's clients with everything their rows, the look beside and their own pages say of them, and what is changed on
// those pages: each change is said, with a way back.

import { useEffect, useMemo, useState } from 'react';
import { appendUnder } from '../../../../../shared/capture';
import { chaseWithNew, chaseWithReceived, clientRow, ENGAGEMENT_STATES, isDateTask, shortDay, type ChaseRow, type Client, type ClientRow } from '../../../../../shared/client-practice';
import { type ClientDate, clientDates, dateLine, type DateStands, isOpenDate, monthsOver, papersWaiting, saidName, tickedSince } from '../../../../../shared/client-year';
import { DEFAULT_FILTER } from '../../../../../shared/tasks';
import { setNoteProp } from '../../../../../shared/views';
import { prompt } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { clientTasks, getReadyFor, useClients } from '../../../state/clients';
import { docs } from '../../../state/docs';
import { fileMenu } from '../../../state/menus';
import { showError, useApp } from '../../../state/store';
import { lineFor } from '../../work/columns';
import { offer, useJobs, type Job, type JobsApi } from '../../work/jobs';
import { midDay, shortDay as dayOf } from '../meeting/say';

export interface Known {
  client: Client;
  row: ClientRow;
  dates: ClientDate[];
  /** The first that is late or still to come. */
  next: ClientDate | null;
  /** Their open tasks, wherever they are written. */
  tasks: Job[];
  waiting: ChaseRow[];
}

/** Their open tasks as rows of the one list. */
export function useTasksOf(api: JobsApi): (client: Client) => Job[] {
  const byPath = useApp((s) => s.byPath);
  const open = useMemo(() => (api.jobs ?? []).filter((j) => !j.t.done), [api.jobs]);
  return useMemo(() => {
    const all = open.map((j) => j.t);
    const by = new Map(open.map((j) => [j.t.key, j]));
    return (client) => clientTasks(client, all, byPath).map((t) => by.get(t.key)!);
  }, [open, byPath]);
}
/** A date is done by a ticked task, so those are read too. */
export const ALL_TASKS = { ...DEFAULT_FILTER, status: 'all' as const };

/** `since` is when dates began to be ticked, on any of their pages (shared/client-year.ts). */
export function known(client: Client, tasks: Job[], today: string, since: string | null): Known {
  const dates = clientDates([client], today, since);
  const next = dates.find(isOpenDate) ?? null;
  return { client, row: { ...clientRow(client, today, tasks.length), next }, dates, next, tasks, waiting: papersWaiting(client) };
}

export function useKnown() {
  const clients = useClients();
  const api = useJobs(ALL_TASKS);
  const { today } = api;
  const tasksOf = useTasksOf(api);
  const all = useMemo(() => {
    const since = tickedSince(clients ?? []);
    return clients?.map((c) => known(c, tasksOf(c), today, since)) ?? null;
  }, [clients, tasksOf, today]);
  const over = useMemo(() => monthsOver((all ?? []).flatMap((k) => k.dates), today), [all, today]);
  return { api, today, all, over };
}

/** The dates of several clients that stand one way, soonest first. */
export const datesThat = (of: readonly Known[], is: DateStands): ClientDate[] => of.flatMap((k) => k.dates.filter((d) => d.is === is)).sort((a, b) => a.date.localeCompare(b.date) || a.client.name.localeCompare(b.client.name));
/** The clients who still have papers to send, whoever was asked longest ago first. */
export const askedFirst = (of: readonly Known[]): Known[] => of.filter((k) => k.waiting.length).sort((a, b) => (a.waiting[0].asked || '9').localeCompare(b.waiting[0].asked || '9') || a.client.name.localeCompare(b.client.name));
/** The open tasks of each, once however many of them it names: whose is due first, first. */
export function tasksByClient(of: readonly Known[]): { k: Known; jobs: Job[] }[] {
  const seen = new Set<string>();
  const due = (j: Job) => j.t.due ?? '9';
  return of
    .map((k) => ({ k, jobs: k.tasks.filter((j) => !seen.has(j.t.key) && seen.add(j.t.key)).sort((a, b) => due(a).localeCompare(due(b))) }))
    .filter((w) => w.jobs.length)
    .sort((a, b) => due(a.jobs[0]).localeCompare(due(b.jobs[0])) || a.k.client.name.localeCompare(b.k.client.name));
}

// ── What is changed ──

const editors = new Map<string, (next: string) => void>();
/** A client's page that is open is changed through its editor, so Ctrl+Z among its words takes the change back too. */
export function useEditorOf(path: string, write: (next: string) => void): void {
  useEffect(() => {
    editors.set(path, write);
    return () => void (editors.get(path) === write && editors.delete(path));
  }, [path, write]);
}

/** Changes a client's page, and says whether it did. Undo puts it back for as long as nothing else on it has changed. */
async function changePage(path: string, change: (text: string) => string, said: string): Promise<boolean> {
  try {
    const was = await docs.readThrough(path);
    const next = change(was);
    if (next !== was) {
      const write = editors.get(path);
      if (write) write(next);
      else await docs.writeThrough(path, next, 'client');
      offer(said, async () => {
        if ((await docs.readThrough(path)) !== next) throw new Error('Their page changed since, so nothing was undone.');
        await docs.writeThrough(path, was, 'client');
      });
    }
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** A tick shows at once; when their page has been read again it says so itself. */
export function useTicked(client: Client, now: boolean, write: (on: boolean) => Promise<boolean>): [boolean, (on: boolean) => void] {
  const [held, setHeld] = useState<boolean | null>(null);
  useEffect(() => setHeld(null), [client]);
  return [held ?? now, (on) => (setHeld(on), void write(on).then((did) => did || setHeld(null)))];
}

export const paperIn = (client: Client, paper: ChaseRow, on: boolean, today: string) => changePage(client.path, (text) => chaseWithReceived(text, paper, on ? today : null), on ? `${paper.name}: in from ${saidName(client.name)}.` : `${paper.name}: still to come.`);
export const askFor = (client: Client, name: string, today: string) => changePage(client.path, (text) => chaseWithNew(text, name, today), `Asked ${saidName(client.name)} for it today.`);
const setLetter = (client: Client, state: string) => changePage(client.path, (text) => setNoteProp(text, 'engagement', state), `${saidName(client.name)}: the letter is ${state === 'To send' ? 'still to send' : state.toLowerCase()}.`);
/** Written on their page, under To do. */
const underToDo = (client: Client, line: string, said: string) => changePage(client.path, (text) => appendUnder(text, [line], 'To do'), said);
export const addFor = async (client: Client, words: string, due: string | null): Promise<void> => void (await underToDo(client, lineFor(words, { due }), `Added to ${saidName(client.name)}’s page.`));

/** The task a date has on its client's page. */
export const taskOfDate = (d: ClientDate, api: JobsApi): Job | undefined => api.jobs?.find((j) => j.t.path === d.client.path && j.t.done === !!d.done && isDateTask(j.t.text, d));
export async function tickDate(d: ClientDate, on: boolean, api: JobsApi): Promise<boolean> {
  const job = taskOfDate(d, api);
  if (!job) return on && underToDo(d.client, dateLine(d, api.today), `${d.what}: done for ${saidName(d.client.name)}.`);
  api.tick(job.t, on);
  return true;
}
export const putOnList = (d: ClientDate, today: string) => underToDo(d.client, dateLine(d), `On ${saidName(d.client.name)}’s to do list for ${midDay(dayOf(d.date, today))}.`);

// ── The menus ──

/** What can be done about a date. Late or done, it says so by its tick. */
export function dateMenu(d: ClientDate, api: JobsApi): MenuItem[] {
  const job = d.done ? undefined : taskOfDate(d, api);
  const off = !api.canEdit;
  return [
    { heading: d.date === d.listed ? d.what : `${d.what}. Listed for ${shortDay(d.listed, api.today)}, a day off` },
    { label: d.done ? 'Not done' : 'Done', icon: d.done ? 'undo' : 'check', disabled: off, run: () => void tickDate(d, !d.done, api) },
    ...(d.done ? [] : job ? [{ label: 'Its task', icon: 'task' as const, submenu: api.menu(job) }] : [{ label: 'Put it on the to do list', icon: 'task' as const, disabled: off, run: () => void putOnList(d, api.today) }]),
  ];
}

export const letterMenu = (client: Client, canEdit: boolean): MenuItem[] => ENGAGEMENT_STATES.map((state) => ({ label: state, checked: client.engagement.toLowerCase() === state.toLowerCase(), disabled: !canEdit, run: () => void setLetter(client, state) }));

/** Their papers, each ticked in there. */
export const papersMenu = (client: Client, today: string, canEdit: boolean, onRequest: () => void): MenuItem[] => [
  ...client.documents.map((p) => ({ label: p.name, checked: p.done, hint: p.done || !p.asked ? undefined : `Asked ${shortDay(p.asked, today)}`, disabled: !canEdit, run: () => void paperIn(client, p, !p.done, today) })),
  { separator: true },
  ...(papersWaiting(client).length ? [{ label: 'Write the request', icon: 'send' as const, run: onRequest }] : []),
  { label: 'Ask for something else', icon: 'plus', disabled: !canEdit, run: () => void prompt(`What do you need from ${saidName(client.name)}?`, { placeholder: 'Bank statement for December', ok: 'Asked today' }).then((name) => (name?.trim() ? askFor(client, name, today) : false)) },
];

export const clientMenu = (client: Client, today: string, canEdit: boolean, onRequest: () => void): MenuItem[] => [
  { label: 'Get ready for them', ai: true, icon: 'sparkle', run: () => getReadyFor(client) },
  { label: 'Papers', icon: 'file', submenu: papersMenu(client, today, canEdit, onRequest) },
  { label: 'Engagement letter', icon: 'pencil', submenu: letterMenu(client, canEdit) },
  { separator: true },
  ...fileMenu(client.path),
];

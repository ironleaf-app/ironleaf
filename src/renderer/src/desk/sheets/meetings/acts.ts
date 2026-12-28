// What can be done with a meeting, the same wherever it is shown: opened, recorded, made ready, moved to another day or
// time, put with a project.

import { timeMinutes } from '../../../../../shared/clock';
import { timeText } from '../../../../../shared/day-hours';
import { prompt } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { joinAndRecordEvent, joinAndRecordMeetingNote } from '../../../lib/joinAndRecord';
import * as A from '../../../state/actions';
import { fileMenu } from '../../../state/menus';
import { openMeetingNoteFor } from '../../../state/noteTypes';
import { startRecording } from '../../../state/recorder';
import { showError, toast } from '../../../state/store';
import { workCall, workDid } from '../../../state/workModules';
import type * as W from '../../../state/workspace';
import { clockOf } from '../../kit/figures';
import { changeIn } from '../meeting/note';
import { dayWords, midDay } from '../meeting/say';
import { dayMenu } from '../projects/edit';
import type { Meet, Meeting, MeetingsView } from './data';

export interface MeetingActs {
  canEdit: boolean;
  open(m: Meeting, where?: W.Where): void;
  canRecord(m: Meeting): boolean;
  record(m: Meeting): void;
  /** Its day and time are its note's own, so they can be changed here. One on a calendar moves there. */
  canMove(m: Meeting): boolean;
  /** To a day, and a time in minutes past midnight; without one it keeps the time it has. Says whether it moved. */
  move(m: Meeting, day: string, at?: number): Promise<boolean>;
  when(m: Meeting): MenuItem[];
  project(m: Meet): MenuItem[];
  menu(m: Meeting): MenuItem[];
}

const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('meetings', name, ...args);

/** `ready`: shows what is open with the people coming, beside the list. */
export function meetingActs(view: MeetingsView, canEdit: boolean, ready?: (m: Meeting) => void): MeetingActs {
  const { today } = view;
  const next = (series: string) => void workDid(call<string>('next-in-series', series), '').then((path) => path && A.openPath(path, { where: 'current' }));
  const open: MeetingActs['open'] = (m, where = 'current') => {
    if (m.note) A.openPath(m.note.path, { where });
    else if (m.event) void openMeetingNoteFor(m.event, m.day).catch(showError);
    else if (m.later) A.openPath(m.series!.path, { where });
    else next(m.series!.path);
  };
  const canRecord = (m: Meeting) => canEdit && !m.over && !!(m.note || m.event);
  const record = (m: Meeting) =>
    void (m.note ? (m.join ? joinAndRecordMeetingNote({ path: m.note.path, where: m.note.where, meetingLink: m.event?.meetingLink }) : (A.openPath(m.note.path, { where: 'current' }), startRecording(m.note.path))) : joinAndRecordEvent(m.event!, m.day)).catch(showError);

  const canMove = (m: Meeting) => canEdit && !!m.note && !m.event;
  const move: MeetingActs['move'] = async (m, day, at) => {
    const { path, date, time } = m.note!;
    const to = at === undefined ? time : timeText(at);
    if (day === date && to === time) return false;
    const min = timeMinutes(to);
    const [on, words] = [midDay(dayWords(day, today)), min === null ? to : clockOf(min)];
    const did = await workDid(call('set-calendar', path, { date: day, time: to }).then(() => true), `${m.name} is ${/^\p{Ll}/u.test(on) ? on : `on ${on}`}${words && ` at ${words}`}.`, { label: 'Undo', run: () => void workDid(call('set-calendar', path, { date, time }), 'It is back where it was.') });
    return !!did;
  };
  const askTime = async (m: Meeting) => {
    const typed = (await prompt('What time?', { value: m.time, ok: 'Keep it', placeholder: '10 am' }))?.trim();
    if (!typed) return;
    const at = timeMinutes(typed);
    if (at === null) toast('Say it like 10 am or 14:30.');
    else void move(m, m.day, at);
  };
  const when = (m: Meeting): MenuItem[] => [
    ...dayMenu({ today, had: '', set: (iso) => iso && void move(m, iso), canEdit: canMove(m) }),
    { separator: true },
    { label: m.time ? 'Another time' : 'Give it a time', icon: 'clock', hint: m.time || undefined, disabled: !canMove(m), run: () => void askTime(m) },
  ];
  const withProject = (n: Meet, to: string, words: string) => void changeIn(n.path, () => call('set-prop', n.path, 'project', to), words);
  const project = (n: Meet): MenuItem[] => [
    ...view.projects.map((p) => ({ label: p.name, checked: p.path === n.projectPath, run: () => p.path !== n.projectPath && withProject(n, p.path, `It is with ${p.name} now.`) })),
    ...(n.project ? [{ separator: true as const }, { label: 'No project', run: () => withProject(n, '', 'It is with no project now.') }] : []),
  ];

  const menu = (m: Meeting): MenuItem[] => {
    const n = m.note;
    const series = n?.series && view.series.find((s) => s.name.toLowerCase() === n.series.toLowerCase());
    return [
      ...(m.over || m.later ? [] : [{ label: m.join ? 'Join and record' : 'Record', icon: 'mic' as const, disabled: !canRecord(m), run: () => record(m) }]),
      ...(!n && !m.later ? [{ label: 'Start its note', icon: 'file' as const, disabled: !canEdit, run: () => open(m) }] : []),
      ...(m.series ? [{ label: 'Open the regular meeting', icon: 'refresh' as const, run: () => A.openPath(m.series!.path) }] : []),
      ...(view.prepOn && n && !m.over ? [
        ...(ready ? [{ label: 'Get ready', icon: 'task' as const, run: () => ready(m) }] : []),
        { label: 'Write what is open into its note', icon: 'pencil' as const, disabled: !canEdit, run: () => void changeIn(n.path, () => call('prep-sheet', n.path), 'What is open is in its note now.') },
      ] : []),
      ...(n ? [
        { label: 'Move it', icon: 'calendar' as const, disabled: !canMove(m), hint: canEdit && m.event ? 'In your calendar' : undefined, submenu: when(m) },
        ...(series && canEdit ? [{ label: 'Start the next one', icon: 'calendar' as const, run: () => next(series.path) }] : []),
        ...(!n.series && view.seriesOn && canEdit ? [{ label: 'Make it a regular meeting', icon: 'refresh' as const, run: () => void workDid(call('make-series', n.path, {})) }] : []),
        { label: n.project ? 'Change its project' : 'Put it with a project', disabled: !canEdit || !view.projects.length, submenu: project(n) },
        { separator: true as const },
        ...fileMenu(n.path),
      ] : []),
    ];
  };
  return { canEdit, open, canRecord, record, canMove, move, when, project, menu };
}

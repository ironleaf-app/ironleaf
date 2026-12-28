// What Career's pages share: the model, where an application is up to in words, and the forms for an application, an
// interview, a CV and a person.

import type { Application, CareerModel, Interview } from '../../../../../../shared/career';
import { clockWords } from '../../../../../../shared/clock';
import { APPLICATION_STAGES, INTERVIEW_KINDS, WORK_TYPES } from '../../../../../../shared/personal-modules';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { workCall, workDid } from '../../../../state/workModules';
import type { Where } from '../../../../state/workspace';
import { openRecordForm, valueFiles, valueWords } from '../../../../views/modules/RecordForm';
import { day, openRecord, setField, shortDay, withUndo } from '../ph';

export type CareerView = CareerModel & { folder: string; people: string[]; documentsOn: boolean };

export const openJob = (path: string, where?: Where) => openRecord('career', 'application', path, where);
export const setJob = (a: Application, field: string, value: string) => setField('career', 'application', a.path, field, value);
/** The words for how it ended, and the rest as they are. */
export const stageName = (s: string) => (s === 'Rejected' ? 'Not successful' : s === 'Declined' ? 'You declined it' : s === 'Withdrawn' ? 'You withdrew' : s);
/** The steps an application goes through, and how far this one got: `out` when it stopped there. What an ended one's
 *  note doesn't say is read from what it does: an offer you turned down, or the interviews it had. */
export const STEPS = ['Saved', 'Applied', 'Interview', 'Offer', 'Accepted'];
export function stepOf(a: Application): { at: number; out?: boolean } {
  const at = STEPS.indexOf(a.stage);
  return at < 0 ? { at: a.stage === 'Declined' ? 3 : a.interviews.length ? 2 : 1, out: true } : { at };
}
export const nextTalk = (a: Application) => a.interviews.filter((i) => i.days !== null && i.days >= 0 && i.outcome !== 'Cancelled').sort((x, y) => x.date!.localeCompare(y.date!))[0];
/** One value of an interview, in its row of the application's note. */
export const setTalk = (i: Interview, field: string) => (value: string) => setField('career', 'interview', i.application, field, value, { row: i.row, title: i.date ?? i.dateWords });
/** "Tuesday 29 December at 2:30 pm". */
export const talkAt = (i: Interview, today: string) => `${i.date ? day(i.date, today) : i.dateWords}${i.time ? ` at ${clockWords(i.time)}` : ''}`;
/** "Tue 29 Dec, 2:30 pm" at the end of a line, and only its day once it has been. */
export const talkDay = (i: Interview, today: string) => `${i.date ? shortDay(i.date, today) : i.dateWords}${i.time && (i.days ?? 0) >= 0 ? `, ${clockWords(i.time)}` : ''}`;

export function move(a: Application, stage: string): void {
  if (!['Declined', 'Rejected', 'Withdrawn'].includes(stage)) return void withUndo(a.path, () => workCall<string>('career', 'set-stage', a.path, stage, ''));
  openRecordForm({
    title: `${a.name}: ${stage === 'Rejected' ? 'not successful' : stage === 'Declined' ? 'you declined it' : 'you withdrew'}`,
    icon: 'close',
    line: 'It moves to the ones that ended, and everything on it is kept.',
    ok: 'Save',
    fields: [{ key: 'note', label: 'A word on why, if you like', kind: 'text', wide: true }],
    submit: async (v) => void (await workDid(workCall<string>('career', 'set-stage', a.path, stage, valueWords(v, 'note')))),
  });
}
export const stageMenu = (a: Application): MenuItem[] => [
  ...APPLICATION_STAGES.slice(0, 5).map((s) => ({ label: s, checked: s === a.stage, run: () => s !== a.stage && move(a, s) })),
  { separator: true },
  ...APPLICATION_STAGES.slice(5).map((s) => ({ label: stageName(s), checked: s === a.stage, run: () => s !== a.stage && move(a, s) })),
];

/** What can be done to an application from a list or a board. */
export const jobMenu = (a: Application, canEdit: boolean): MenuItem[] => [
  { label: 'Move it to', icon: 'forward', disabled: !canEdit, submenu: stageMenu(a) },
  { label: 'Say what is next', icon: 'flag', disabled: !canEdit, run: () => nextStep(a) },
  ...(a.url ? [{ label: 'Open the job ad', icon: 'outgoing' as const, run: () => openAd(a.url) }] : []),
  { separator: true },
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(a.path) },
];

/** The next step is done: it goes into what has happened, and the application waits for a new one. */
export const stepDone = (a: Application) =>
  void withUndo(a.path, async () => {
    const set = (field: string) => workCall('career', 'set-field', { kind: 'application', path: a.path, field, value: '' });
    await workCall('career', 'add-note', a.path, a.nextStep || 'Followed up');
    if (a.nextStep) await set('next_step');
    if (a.nextDate) await set('next_date');
    return 'Done.';
  }, 'Done, and written on the application.');

export function nextStep(a: Application): void {
  openRecordForm({
    title: `What is next for ${a.name}`,
    icon: 'flag',
    ok: 'Save',
    fields: [
      { key: 'next_step', label: 'Next step', kind: 'text', wide: true, value: a.nextStep, placeholder: 'Follow up by email' },
      { key: 'next_date', label: 'By', kind: 'date', value: a.nextDate ?? '' },
    ],
    submit: async (v) => {
      for (const [field, was] of [['next_step', a.nextStep], ['next_date', a.nextDate ?? '']]) if (valueWords(v, field) !== was) await setJob(a, field, valueWords(v, field));
    },
  });
}

export function newJob(m: CareerView, stage = 'Applied'): void {
  openRecordForm({
    title: 'Add an application',
    icon: 'briefcase',
    line: 'Its interviews, the letter and the CV you sent go with it.',
    ok: 'Add it',
    fields: [
      { key: 'role', label: 'Role', kind: 'text', required: true, placeholder: 'Data analyst' },
      { key: 'company', label: 'Company', kind: 'text', required: true, placeholder: 'Brightwater' },
      { key: 'stage', label: 'Up to', kind: 'segment', options: ['Saved', 'Applied', 'Interview', 'Offer', 'Accepted'], value: stage },
      { key: 'applied', label: 'Applied on', kind: 'date', value: m.today, show: (v) => v.stage !== 'Saved' },
      { key: 'source', label: 'Found through', kind: 'text', placeholder: 'A job board, a recruiter, a friend' },
      { key: 'url', label: 'Job ad', kind: 'text', placeholder: 'https://example.com/the-ad' },
      { key: 'location', label: 'Where', kind: 'text' },
      { key: 'work_type', label: 'Kind of work', kind: 'choice', options: ['', ...WORK_TYPES] },
      { key: 'salary', label: 'Pay', kind: 'text' },
      ...(m.cvs.length ? [{ key: 'cv', label: 'CV sent', kind: 'choice' as const, options: ['', ...m.cvs.map((c) => c.name)] }] : []),
      { key: 'next_step', label: 'Next step', kind: 'text', placeholder: 'Follow up with the recruiter' },
      { key: 'next_date', label: 'By', kind: 'date' },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('career', 'add-application', Object.fromEntries(['role', 'company', 'stage', 'applied', 'source', 'url', 'location', 'work_type', 'salary', 'cv', 'next_step', 'next_date'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}.`, { label: 'Open', run: () => openJob(rel) });
    },
  });
}

export function newTalk(m: CareerView, a: Application): void {
  openRecordForm({
    title: `An interview for ${a.name}`,
    icon: 'calendar',
    line: 'It comes to Today the day before.',
    ok: 'Add it',
    fields: [
      { key: 'date', label: 'Day', kind: 'date', required: true },
      { key: 'time', label: 'Time', kind: 'text', placeholder: '10:00' },
      { key: 'kind', label: 'Kind', kind: 'choice', options: ['', ...INTERVIEW_KINDS] },
      { key: 'with', label: 'With', kind: 'choice', options: ['', ...a.contacts, ...m.people.filter((p) => !a.contacts.includes(p))], own: true },
      { key: 'where', label: 'Where', kind: 'text', wide: true, placeholder: 'An address, or the video link' },
    ],
    submit: async (v) => void (await workDid(workCall<string>('career', 'add-interview', a.path, Object.fromEntries(['date', 'time', 'kind', 'with', 'where'].map((k) => [k, valueWords(v, k)]))))),
  });
}

export function newCv(m: CareerView, a?: Application): void {
  openRecordForm({
    title: 'Add a CV version',
    icon: 'idcard',
    line: 'Kept with its file, so each application can say which one it went with.',
    ok: 'Add it',
    fields: [
      { key: 'version', label: 'Version', kind: 'text', value: `v${m.cvs.length + 1}` },
      { key: 'holder', label: 'Whose', kind: 'text', placeholder: 'Your name, if you like' },
      { key: 'files', label: 'The CV file', kind: 'files', wide: true },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('career', 'add-cv', { version: valueWords(v, 'version'), holder: valueWords(v, 'holder'), files: valueFiles(v, 'files'), application: a?.path ?? '' });
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}${a ? ` to ${a.name}` : ''}.`);
    },
  });
}

export async function writeLetter(a: Application): Promise<void> {
  const rel = await workDid(workCall<string>('career', 'write-letter', a.path, ''), (r) => `Started ${A.titleOf(r)} from your last letter.`);
  if (rel) A.openPath(rel, { where: 'tab' });
}

export function newPerson(m: CareerView, a: Application): void {
  const known = (name: string) => m.people.find((p) => p.trim().toLowerCase() === name.trim().toLowerCase());
  openRecordForm({
    title: `Someone at ${a.company || a.name}`,
    icon: 'person',
    line: 'Someone you know already, or a new name: they get a page of their own.',
    ok: 'Add them',
    fields: [
      { key: 'name', label: 'Name', kind: 'choice', options: ['', ...m.people.filter((p) => !a.contacts.includes(p))], own: true, required: true },
      { key: 'role', label: 'What they do', kind: 'text', placeholder: 'Recruiter, hiring manager', show: (v) => !!valueWords(v, 'name') && !known(valueWords(v, 'name')) },
    ],
    submit: async (v) => {
      const name = valueWords(v, 'name');
      const role = valueWords(v, 'role');
      if (!known(name))
        await window.nv.life.people.make([{ name, type: 'person', ...(role ? { role } : {}), area: 'me' }]).catch((e) => {
          console.warn('Ironleaf could not add the person:', e instanceof Error ? e.message : String(e));
          throw new Error('That person couldn’t be added just now.');
        });
      await workDid(workCall<string>('career', 'add-contact', a.path, known(name) ?? name));
    },
  });
}

export const openAd = (url: string) => void window.open(/^[a-z]+:/i.test(url) ? url : `https://${url}`, '_blank');

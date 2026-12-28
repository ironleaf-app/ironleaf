// The one list of tasks is read once however many pages ask. Something written while it is being read is in the next
// read, and a read that fails is not tried again and again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const now = (globalThis.__now = { revision: 1, errors: 0 });
const { readJobs } = await load('src/renderer/src/desk/work/jobs.ts', {
  '../../components/Dialogs': 'export const prompt = () => null;',
  '../../components/Pickers': 'export const pick = () => null;',
  '../../components/plan/plan': 'export const taskInfos = () => [], visibleWho = () => "";',
  '../../components/teams/TeamEntry': 'export const peopleInSpace = () => [], useTeamName = () => "";',
  '../../lib/todayData': 'export const todayData = async () => ({}), todayDataSync = () => null;',
  '../../state/actions': 'export const titleOf = (p) => p;',
  '../../state/connections': 'export const calendarName = () => "", connectedOf = () => [], putOnCalendar = () => {}, useConnections = () => [];',
  '../../state/openRef': 'export const openPersonByName = () => {};',
  '../../state/store': 'export const getState = () => globalThis.__now, showError = () => void globalThis.__now.errors++, toast = () => {}, useApp = () => null;',
  './plan': 'export const dayTyped = () => null, planInfo = () => null, planMenu = () => [], typedDay = () => null;',
});

/** Each read waits here until it is answered. */
const asked = [];
globalThis.window = { nv: { tasks: { view: () => new Promise((yes, no) => asked.push({ at: now.revision, yes: () => yes({ tasks: [] }), no })) } } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('asked for by three pages at once, it is read once', async () => {
  const all = [readJobs(), readJobs(), readJobs()];
  assert.equal(asked.length, 1);
  asked[0].yes();
  await Promise.all(all);
  await wait(200);
  assert.equal(asked.length, 1, 'and is not read again until something changes');
});

test('something written while it is being read is read after it, once', async () => {
  now.revision = 2;
  const first = readJobs();
  now.revision = 3;
  // The page that hears of the change is given the read already going.
  const second = readJobs();
  asked[1].yes();
  await Promise.all([first, second]);
  await wait(250);
  assert.deepEqual(asked.map((a) => a.at), [1, 2, 3]);
  asked[2].yes();
  await wait(250);
  assert.equal(asked.length, 3);
});

test('a read that fails says so once and waits to be asked', async () => {
  now.revision = 4;
  const failed = readJobs();
  now.revision = 5;
  asked[3].no(new Error('The disk is asleep.'));
  await failed;
  await wait(250);
  assert.equal(asked.length, 4);
  assert.equal(now.errors, 1);
});

// A note's name as the desk says it: a day by its day and a week by its number, wherever it is listed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const N = await load('src/renderer/src/desk/work/notes.ts', {
  '../../lib/resolve': 'export const resolveNote = () => null;',
  '../../state/areas': 'export const areaOfPath = () => null, getAreas = () => null;',
  '../../state/noteTypes': 'export const getNoteTypes = () => [];',
  '../../state/notebooks': 'export const notebooks = () => [], useNotebooks = () => [];',
  '../../state/store': 'export const getState = () => ({}), useApp = () => [], usePrefs = () => ({});',
});
const year = new Date().getFullYear();

test('a name with its day in it says the day, whatever stands between them', () => {
  for (const between of [' ', ' - ', ' – ', ' — ', ' · ', ', ', '_']) assert.match(N.saidName({ title: `Delivery van${between}${year}-12-05` }), /^Delivery van, (?:\w{3} )?5 Dec/, `“${between}”`);
  assert.equal(N.saidName({ title: `${year}-12-02 Roaster service check` }), 'Roaster service check');
});

test('weeks and months are said as weeks and months', () => {
  assert.equal(N.saidName({ title: `${year}-W50` }), 'Week 50');
  assert.equal(N.saidName({ title: '2020-W03' }), 'Week 3, 2020');
  assert.equal(N.saidName({ title: '2020-11' }), 'November 2020');
});

test('a name that only ends in a number is left alone', () => {
  for (const title of ['Plan 2027', 'Flat 2026-12', 'Room 12-05', 'Coffee · notes']) assert.equal(N.saidName({ title }), title);
});

// A small library held in memory, read by the real index, the real task list and the real gathering, for a finder's tests.
// `notes` is { path: text } or { path: [text, day it was last changed] }; `iso(n)` is the day n days from today. `plans` is how
// projects stood on earlier days ({ path: [[day, text], …] }); `added` the tasks on the day they were written down.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { load } from './desk-load.mjs';

const [{ VaultIndex }, { TasksService }, { registerNoticed }, { registerWeather }, { personCards }, { planOnly }] = await Promise.all(['src/main/indexer.ts', 'src/main/tasks.ts', 'src/main/parts/noticed.ts', 'src/main/parts/weather.ts', 'src/shared/people.ts', 'src/shared/then-now.ts'].map((f) => load(f)));
export const iso = (n = 0, at = new Date()) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The next day like it from today on (1 is Monday), or the last one with `back`. */
export const weekday = (day, back = false) => { const n = (day - new Date().getDay() + 7) % 7; return back ? n - 7 : n; };

export async function library(notes, { me = 'Sam Rivers', finished = [], added = [], plans = {}, host: more = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'noticed-'));
  mkdirSync(path.join(dir, 'plans'));
  writeFileSync(path.join(dir, 'plans', 'test.json'), JSON.stringify(Object.fromEntries(Object.entries(plans).map(([p, days]) => [p, days.map(([day, text]) => ({ at: new Date(`${day}T17:00:00`).getTime(), text: planOnly(text) }))]))));
  const index = new VaultIndex();
  const put = (rel, text, day = iso(-1)) => index.set(rel, text, new Date(`${day}T10:00:00`).getTime(), text.length);
  for (const [rel, n] of Object.entries(notes)) Array.isArray(n) ? put(rel, ...n) : put(rel, n);
  const tasks = new TasksService({ index, templatesFolder: () => 'Templates', write: async () => {} });
  const calls = {};
  // What fails is kept and thrown; that a finder was slow says how busy this machine is, and is measured elsewhere.
  const [log, slow] = [[], []];
  const on = (name, fn) => (calls[name] = fn);
  const host = {
    root: () => dir, dataDir: dir, index, libraryKey: () => 'test', isTemplate: (rel) => rel.startsWith('Templates/'), me: () => me,
    tasks: () => tasks.view(), finished: async () => ({ since: null, finished, wrote: {}, ...(added.length && { added: { since: added[0].iso, tasks: added } }) }),
    recovery: { versions: async () => [], read: async () => '' }, people: () => personCards(index.records({ templatesFolder: 'Templates' }), (p) => index.get(p)?.props), log: (m) => void (/^Noticed, [\w-]+ took \d+ ms$/.test(m) ? slow : log).push(m), send: () => {}, version: '10.9.8', ...more,
  };
  registerNoticed(on, host, registerWeather(on, host));
  return {
    put, index, log, slow, call: (name, ...a) => calls[name](...a),
    /** What one finder says now (all of them without a name). */
    found: async (id) => { const all = await calls['noticed:all'](); if (log.length) throw new Error(log.join('\n')); return id ? all.filter((n) => n.by === id) : all; },
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}

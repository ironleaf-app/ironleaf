// Seeing a project whole: what of it an AI is asked for, only at a press.

import { app, shell } from 'electron';
import path from 'node:path';
import { cleanFileName } from '../../shared/paths';
import { cutAsk, cutSystem, readCut, type CutPlan, type CutStep } from '../../shared/project-ways/cut';
import { fitAsk, fitSystem, readFit } from '../../shared/project-ways/like';
import { writeFileAtomic } from '../save-guard';
import type { PartHandle, PartHost } from './host';

const text = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
const MANY = 60;

export function registerWays(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  let asking: AbortController | null = null;
  const begin = (): AbortSignal => (asking?.abort(), (asking = new AbortController()).signal);

  /** The steps of finished projects in words for a new job: only those that change, by their place in the list. */
  handle('ways:fit', async (job, steps, from): Promise<Record<number, string>> => {
    const what = text(job, 200);
    const words = (Array.isArray(steps) ? steps : []).slice(0, MANY).map((s) => text(s, 300));
    const paths = (Array.isArray(from) ? from : []).filter((p): p is string => typeof p === 'string' && !!index.get(p)).slice(0, 12);
    if (!what || !words.length || !paths.length) return {};
    if (host.aiMayRead(paths, 'usual').length < paths.length) throw new Error('One of those projects is kept from the AI, so it can’t be given their steps.');
    const names = paths.map((p) => index.get(p)!).map((m) => m.label || m.title);
    const said = await host.askAi({ system: fitSystem, words: fitAsk(what, names, words), signal: begin(), maxTokens: 2500, of: paths, job: 'usual' });
    return Object.fromEntries(readFit(said, what, words));
  });
  /** What could go from a plan with less time than it needs: only what holds up against the steps it was given. */
  handle('ways:cut', async (plan, less) => {
    const p = (plan ?? {}) as Partial<CutPlan>;
    const rel = text(p.path, 1000);
    if (!index.get(rel) || !Array.isArray(p.steps)) return [];
    if (!host.aiMayRead([rel], 'usual').length) throw new Error('This project is kept from the AI.');
    const steps = p.steps.slice(0, MANY).map((s): CutStep => ({ key: text(s?.key, 1200), words: text(s?.words, 300), how: s?.how === 'stay' ? 'stay' : 'drop', why: text(s?.why, 200), long: typeof s?.long === 'number' ? s.long : null, day: null, who: text(s?.who, 80) })).filter((s) => s.key && s.words);
    const c: CutPlan = { path: rel, name: text(p.name, 200), today: '', end: null, doneWhen: text(p.doneWhen, 400), steps, others: 0 };
    const said = await host.askAi({ system: cutSystem, words: cutAsk(c, text(less, 60)), signal: begin(), maxTokens: 1800, of: [rel], job: 'usual' });
    return [...readCut(said, c)].map(([key, x]) => ({ key, ...x }));
  });
  /** The web pages saved since Ironleaf was opened: only these are shown in their folder. */
  const saved = new Set<string>();
  handle('ways:film', async (name, page): Promise<string | null> => {
    if (typeof page !== 'string' || !page.startsWith('<!doctype html>') || page.length > 120_000_000) throw new Error('There is nothing to save.');
    const file = `${cleanFileName(text(name, 90), 'Film')}.html`;
    const test = app.isPackaged ? '' : process.env.NV_TEST_EXPORT_DIR;
    const to = test ? { canceled: false, filePath: path.join(test, file) } : await host.saveDialog({ title: 'Save it as a web page', defaultPath: path.join(app.getPath('documents'), file), filters: [{ name: 'Web page', extensions: ['html'] }] });
    if (to.canceled || !to.filePath) return null;
    const at = /\.html?$/i.test(to.filePath) ? to.filePath : `${to.filePath}.html`;
    await writeFileAtomic(at, page);
    saved.add(at);
    return at;
  });
  handle('ways:show', (file) => { if (typeof file === 'string' && saved.has(file)) shell.showItemInFolder(file); });
  handle('ways:stop', () => asking?.abort());
}

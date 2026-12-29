// A PDF form, filled from the notes: the filled copy is kept beside the one that was sent, which is never touched, and the
// boxes nothing was found for can be looked for again by the AI, among the few lines most like each.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { answerAsk, answerSystem, readAnswers } from '../../shared/answers';
import { fits, formLikely, readFormAsk, type FormAnswer } from '../../shared/noticed/find/form';
import { isPrivatePath } from '../../shared/private';
import type { PartHandle, PartHost } from './host';
import { askNotes } from './noticed';

const MOST = 80 * 1024 * 1024;

export function registerForms(handle: PartHandle, host: PartHost): void {
  let asking: AbortController | null = null;
  handle('forms:look', async (raw): Promise<Record<string, FormAnswer>> => {
    const of = readFormAsk(String(raw ?? ''));
    if (!of?.asked.length || !askNotes.all) return {};
    asking?.abort();
    const mine = (asking = new AbortController());
    const all = await askNotes.all();
    const may = new Set(host.aiMayRead(all.notes.map((n) => n.path)));
    const { asked, likely } = formLikely(all, of.asked, (p) => may.has(p));
    const ask = answerAsk(asked, likely);
    if (!ask.lines.length) return {};
    const said = await host.askAi({ system: answerSystem, words: ask.ask, signal: mine.signal, maxTokens: 300 + ask.asked.length * 60, of: [...new Set(ask.lines.map((l) => l.path))] });
    const out: Record<string, FormAnswer> = {};
    for (const [key, a] of readAnswers(said, ask, likely)) {
      const value = fits(a.answer.replace(/[.,;]$/, ''), of.asked.find((x) => x.key === key)!);
      if (value) out[key] = { value, from: { path: a.path, line: a.line, title: a.title, words: a.words }, or: [] };
    }
    return out;
  });
  handle('forms:stop', () => asking?.abort());

  /** The filled copy, beside the form it was made from. Gives back where it is. */
  handle('forms:save', async (raw, data): Promise<string> => {
    await host.mayWrite();
    const rel = String(raw ?? '').replace(/\\/g, '/');
    const root = host.root();
    const bytes = data instanceof Uint8Array ? data : null;
    if (!root || !/\.pdf$/i.test(rel) || rel.split('/').includes('..') || isPrivatePath(rel)) throw new Error('That form can’t be filled here.');
    if (!bytes || bytes.length < 100 || bytes.length > MOST || Buffer.from(bytes.subarray(0, 5)).toString() !== '%PDF-') throw new Error('The filled copy couldn’t be made.');
    const folder = path.posix.dirname(rel);
    const name = path.posix.basename(rel).replace(/\.pdf$/i, '');
    const to = await host.freePath(folder === '.' ? '' : folder, `${name} filled`, '.pdf');
    await fsp.writeFile(path.join(root, ...to.split('/')), bytes, { flag: 'wx' });
    host.changed([to]);
    return to;
  });
}

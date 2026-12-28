// What later notes say about the questions still open: the lines likeliest to answer them are gathered here, the AI reads
// those and nothing else, and what it finds is put beside the question until somebody says it is the answer, or isn't.
// Nothing is asked until it is wanted, and nothing is written from here.

import path from 'node:path';
import { answerAsk, answerSystem, likelyFor, readAnswers, type AskedLine, type LaterNote } from '../../shared/answers';
import { isIsoDay, isoOf } from '../../shared/hub';
import { isPrivatePath } from '../../shared/private';
import { locateQuestion } from '../../shared/questions';
import type { NoteMeta } from '../../shared/types';
import { projectOfNote } from '../one-task';
import { recordDay } from './carry';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

/** A question as a page shows it. */
export interface OpenQuestion {
  path: string;
  line: number;
  raw: string;
  what: string;
  /** The day it was asked. */
  day: string;
}
/** What may answer it. */
export interface FoundAnswer {
  /** The question: its note and its line as written. */
  path: string;
  raw: string;
  answer: string;
  /** Where it was said. */
  by: { path: string; title: string; day: string; line: number; words: string };
}
interface Kept {
  found: FoundAnswer[];
  /** The ones somebody said were not the answer. */
  no: { path: string; raw: string; by: string; words: string }[];
}
const isFound = (v: unknown): v is FoundAnswer => {
  const f = v as FoundAnswer;
  return !!f && [f.path, f.raw, f.answer, f.by?.path, f.by?.title, f.by?.words].every((s) => typeof s === 'string') && isIsoDay(f.by.day) && Number.isInteger(f.by.line);
};
const isQuestion = (v: unknown): v is OpenQuestion => {
  const q = v as OpenQuestion;
  return !!q && [q.path, q.raw, q.what].every((s) => typeof s === 'string' && s.length < 2000) && Number.isInteger(q.line) && isIsoDay(q.day);
};
/** As many as one ask can weigh with care. */
const AT_ONCE = 12;
const MOST = 60;

export function registerAnswers(handle: PartHandle, host: PartHost): void {
  const kept = new KeptFile<Kept>(() => path.join(host.dataDir, 'answers', `${host.libraryKey()}.json`), (v) => {
    const k = v as Partial<Kept> | null;
    return { found: Array.isArray(k?.found) ? k.found.filter(isFound) : [], no: Array.isArray(k?.no) ? k.no.filter((n) => typeof n?.path === 'string' && typeof n.raw === 'string' && typeof n.words === 'string') : [] };
  });
  const { index } = host;
  let asking: AbortController | null = null;
  const still = (q: { path: string; raw: string; line?: number }): boolean => {
    const text = index.content(q.path);
    return text !== undefined && locateQuestion(text.split(/\r?\n/), q.line ?? -1, q.raw) >= 0;
  };
  /** It still stands: the question is as it was, and so is the line that answers it. */
  const stands = (f: FoundAnswer): boolean => still(f) && !!index.content(f.by.path)?.includes(f.by.words.slice(0, 40));
  const open = (raw: unknown): OpenQuestion[] => (Array.isArray(raw) ? raw : []).filter(isQuestion).filter((q) => !isPrivatePath(q.path) && still(q));
  const people = (): string[] => index.allMeta().filter((m) => /^(?:person|people)$/i.test(String(m.props.type ?? '')) || /^people\//i.test(m.path)).map((m) => m.title);

  /** The lines that may answer each, out of every note since. */
  function likely(asked: readonly OpenQuestion[]) {
    const first = asked.reduce((d, q) => (q.day < d ? q.day : d), '9999-12-31');
    const all = index.allMeta().filter((m) => /\.md$/i.test(m.path) && !isPrivatePath(m.path) && !index.isExcluded(m.path) && !host.isTemplate(m.path));
    // A note that is no record of a day is as new as its last change.
    const dayOf = (m: NoteMeta): string => recordDay(m) ?? isoOf(m.mtime);
    const since = all.flatMap((m): LaterNote[] => {
      const day = dayOf(m);
      const text = day < first ? undefined : index.content(m.path);
      return text === undefined ? [] : [{ path: m.path, title: m.label || m.title, day, text }];
    });
    const lines: AskedLine[] = asked.map((q) => ({ key: `${q.path}\n${q.raw}`, what: q.what, day: q.day, path: q.path }));
    const names = people();
    const rels = index.relations();
    // Asked in one project: its other notes need less to go on.
    const project = new Map([...new Set(asked.map((q) => q.path))].map((p) => [p, projectOfNote(index, p, rels) ?? null]));
    const of = new Map<string, string | null>();
    const theirs = (p: string) => (of.has(p) ? of.get(p)! : (of.set(p, projectOfNote(index, p, rels) ?? null), of.get(p)!));
    const out = new Map<string, ReturnType<typeof likelyFor> extends Map<string, infer L> ? L : never>();
    for (const p of new Set(project.values())) {
      const mine = lines.filter((l) => project.get(l.path) === p);
      const notes = p ? since.map((n) => ({ ...n, near: theirs(n.path) === p })) : since;
      for (const [k, l] of likelyFor(mine, notes, names)) out.set(k, l);
    }
    return { lines, out };
  }

  /** What was found before and still stands. */
  handle('answers:found', async (raw): Promise<FoundAnswer[]> => {
    const asked = new Set(open(raw).map((q) => `${q.path}\n${q.raw}`));
    return asked.size ? (await kept.read()).found.filter((f) => asked.has(`${f.path}\n${f.raw}`) && stands(f)) : [];
  });
  handle('answers:look', async (raw): Promise<{ found: FoundAnswer[]; asked: number }> => {
    const asked = open(raw).slice(0, MOST);
    if (!asked.length) return { found: [], asked: 0 };
    asking?.abort();
    const mine = (asking = new AbortController());
    const { lines, out } = likely(asked);
    const { no } = await kept.read();
    // Only the notes the chosen AI may read, and never a line that was turned down before.
    const may = new Set(host.aiMayRead([...new Set([...asked.map((q) => q.path), ...[...out.values()].flat().map((l) => l.path)])]));
    const fit = new Map([...out].map(([key, of]) => {
      const [p, r] = [key.slice(0, key.indexOf('\n')), key.slice(key.indexOf('\n') + 1)];
      return [key, may.has(p) ? of.filter((l) => may.has(l.path) && !no.some((n) => n.path === p && n.raw === r && n.by === l.path && n.words === l.words)) : []];
    }));
    const found: FoundAnswer[] = [];
    for (let i = 0; i < lines.length; i += AT_ONCE) {
      const ask = answerAsk(lines.slice(i, i + AT_ONCE), fit);
      if (!ask.asked.length) continue;
      const said = await host.askAi({ system: answerSystem, words: ask.ask, signal: mine.signal, maxTokens: 300 + ask.asked.length * 60, of: [...new Set([...ask.asked.map((q) => q.path), ...ask.lines.map((l) => l.path)])] });
      for (const [key, { answer, ...by }] of readAnswers(said, ask, fit)) found.push({ path: key.slice(0, key.indexOf('\n')), raw: key.slice(key.indexOf('\n') + 1), answer, by });
    }
    const of = new Set(lines.map((l) => l.key));
    await kept.change((k) => ({ ...k, found: [...k.found.filter((f) => !of.has(`${f.path}\n${f.raw}`) && still(f)), ...found] }));
    return { found, asked: asked.length };
  });
  handle('answers:stop', () => asking?.abort());
  /** Not the answer: it isn't offered for that question again. */
  handle('answers:no', async (raw): Promise<void> => {
    if (!isFound(raw)) return;
    await kept.change((k) => ({
      found: k.found.filter((f) => f.path !== raw.path || f.raw !== raw.raw),
      no: [...k.no, { path: raw.path, raw: raw.raw, by: raw.by.path, words: raw.by.words }].slice(-500),
    }));
  });
}

// Tasks found in any note, pasted text or a selection (3.1, 9 Dec 2026), shown for the person to review before any is
// written. The meetings' own action reading goes first (src/shared/meetings.ts findActions: an Actions heading,
// "Sam to …", @mentions), then a plain-words pass over the other lines for what reads as a job ("need to", "remember
// to", "TODO:", "follow up", "by Friday"). Lines that are tick boxes already are tasks already: never offered twice.
// The assistant can add more (src/main/reviews.ts findMore); this is the part that needs no model.
//
// Pure: the dialog (src/renderer/src/components/tasks/FindTasks.tsx) and the tests (tests/find-tasks.test.mjs) use it.

import { parseDue } from './capture';
import { findActions, sameWhat, type ReadOptions } from './meetings';
import { TASK_LINE } from './markdown';

export interface FoundJob {
  /** Its line in the text (0 first). */
  line: number;
  what: string;
  who?: string;
  /** The day as said ("by Friday"), and as read (YYYY-MM-DD). */
  whenWords?: string;
  due?: string;
  how: 'actions' | 'phrase' | 'mention' | 'words' | 'assistant';
}

const JOB_WORDS = /\b(?:need(?:s)? to|have to|has to|got to|must|should|remember to|don[’']?t forget to|make sure (?:to|we|i)|follow[- ]up(?: on| with)?|chase|to ?do:?|action:?|next step:?|i[’']ll|we[’']ll|let[’']s)\b/i;
const LEAD_WORDS = /^(?:(?:todo|to do|action|next step|reminder|note to self)\s*[:\-–—]\s*|(?:i|we|you)\s+(?:really\s+)?(?:need to|have to|must|should|will)\s+|(?:i[’']ll|we[’']ll|let[’']s)\s+|(?:need to|have to|must|remember to|don[’']?t forget to|make sure to)\s+)/i;

const cap = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** A sentence made a task's words: list marks and lead words off, a day phrase off, capitalised, no end stop. */
export function jobWords(sentence: string, today: Date): { what: string; due?: string; whenWords?: string } {
  let s = sentence.replace(/^\s*(?:[-*+]|\d{1,3}[.)])\s+/, '').replace(/\*\*|__|==/g, '').trim();
  s = s.replace(LEAD_WORDS, '');
  const due = parseDue(s, today);
  let whenWords: string | undefined;
  if (due) {
    whenWords = due.phrase;
    s = due.rest;
  }
  s = s.replace(/\s+[,;:—–-]\s*$/, '').replace(/[\s.!;,]+$/, '').replace(/\s{2,}/g, ' ').trim();
  return { what: cap(s), ...(due ? { due: due.iso } : {}), ...(whenWords ? { whenWords } : {}) };
}

/** The jobs in a text, in order, each once, none that is a tick box already. */
export function findJobs(text: string, opts: ReadOptions & { date?: Date } = {}): FoundJob[] {
  const today = opts.date ?? new Date();
  const out: FoundJob[] = [];
  const seen = new Set<string>();
  const add = (j: FoundJob) => {
    const k = sameWhat(j.what);
    if (!k || k.length < 3 || seen.has(k)) return;
    seen.add(k);
    out.push(j);
  };
  const lines = String(text ?? '').split(/\r?\n/);
  for (const a of findActions(text, opts)) {
    if (a.how === 'task' || a.filedTo) continue;
    add({ line: a.line, what: a.what, ...(a.who ? { who: a.who } : {}), ...(a.whenWords ? { whenWords: a.whenWords } : {}), ...(a.due ? { due: a.due } : {}), how: a.how === 'assistant' ? 'assistant' : a.how === 'mention' ? 'mention' : a.how === 'phrase' ? 'phrase' : 'actions' });
  }
  const taken = new Set(out.map((j) => j.line));
  let fence = false;
  let front = lines[0]?.trim() === '---';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (front) {
      if (i > 0 && /^(---|\.\.\.)\s*$/.test(l)) front = false;
      continue;
    }
    if (/^\s*(```|~~~)/.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence || taken.has(i) || TASK_LINE.test(l) || /^\s*(#|>|\|)/.test(l) || !l.trim()) continue;
    for (const sentence of l.split(/(?<=[.!?;])\s+/)) {
      if (!JOB_WORDS.test(sentence) || sentence.length > 240) continue;
      const w = jobWords(sentence, today);
      if (w.what.split(/\s+/).length < 2) continue;
      add({ line: i, what: w.what, ...(w.due ? { due: w.due } : {}), ...(w.whenWords ? { whenWords: w.whenWords } : {}), how: 'words' });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

/** A found job as the tick-box line it becomes: "- [ ] Send the quote — Sam 📅 2026-12-11". */
export function jobLine(j: Pick<FoundJob, 'what' | 'who' | 'due'>): string {
  const what = j.what.replace(/\s+/g, ' ').trim();
  const who = j.who?.replace(/\s+/g, ' ').trim();
  return `- [ ] ${what}${who ? ` — ${who}` : ''}${j.due && /^\d{4}-\d{2}-\d{2}$/.test(j.due) ? ` 📅 ${j.due}` : ''}`;
}

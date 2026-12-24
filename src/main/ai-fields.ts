// AI fields (3.1 wave B2): a property whose value the chosen model fills from a short instruction over one note
// ("summary in 12 words", "category: one of Home/Work/Money"). Only ever on request (a cell's Fill, a column's Fill
// all), one note at a time, through the one door for jobs (src/main/ai/jobs.ts), which refuses private notes and any the
// assistant isn't allowed to read (Settings › Privacy and secrets). The answer comes back here checked and cut to one line; the window
// keeps it in the note's own properties (its guarded save), so a filled field is cached in the note and costs nothing
// to show again. Stopping cancels the one in flight. Tests: tests/ai-fields-31.test.mjs (a stand-in model on 127.0.0.1).

import type { LeftOut } from '../shared/ai-jobs';
import { frontMatterRange } from '../shared/frontmatter';
import { isPrivatePath } from '../shared/private';
import type { Job } from './ai/jobs';

export type AiFill = { ok: true; value: string; left?: LeftOut } | { ok: false; words: string };

export interface AiFieldsHost {
  /** The note's words as indexed, or undefined when it isn't there. */
  content(path: string): string | undefined;
  title(path: string): string;
  job: Job;
}

export const AI_FIELD_SYSTEM = [
  'You fill in one field of a note in a personal notes app.',
  'You are given the note, then the field and its instruction.',
  'Follow the field instruction. Answer with the value only: one line, no quotes, no label, no explanation, at most 200 characters.',
  'When the instruction lists choices ("one of A/B/C"), answer with exactly one of those choices as written.',
  'When the note does not say enough, answer with a single dash: -',
].join('\n');

const MAX_NOTE = 12_000;
const MAX_VALUE = 200;
const FIELD = /^[\p{L}\p{N}_-][\p{L}\p{N} _-]{0,39}$/u;
/** Names the app already uses for its own properties: an AI field never writes over them. */
const RESERVED = new Set(['title', 'path', 'folder', 'tags', 'tag', 'aliases', 'alias', 'type', 'kind', 'modified', 'created', 'due', 'done', 'project', 'status', 'cssclasses', 'private', 'sensitivity', 'level']);

/** The choices an instruction names ("one of A/B/C", "one of A, B or C"), or none. */
export function choicesOf(instruction: string): string[] {
  const m = /\bone of[:\s]+(.+?)\.?$/i.exec(instruction.trim());
  if (!m) return [];
  const parts = m[1].split(/\s*(?:\/|,|\bor\b|\|)\s*/i).map((x) => x.trim().replace(/^["“']|["”']$/g, '')).filter(Boolean);
  return parts.length >= 2 && parts.length <= 20 ? parts : [];
}

/**
 * A value is one property line of at most MAX_VALUE characters (the limit the model is told). An answer that runs past
 * it keeps the whole sentences that fit, else the whole words, so the saved value never ends mid-word or with "…"
 * (3.1, 10 Dec 2026: t207).
 */
export function fitValue(v: string, max: number): string {
  if (v.length <= max) return v;
  const head = v.slice(0, max);
  const sentence = /^.*[.!?](?=\s)/.exec(v.slice(0, max + 1))?.[0] ?? '';
  if (sentence.length >= max / 3) return sentence;
  const words = /\s/.test(v[max]) ? head.trimEnd() : head.replace(/\s+\S*$/, '');
  return words || head;
}

/** The model's words made into a field's value: the first line, quotes and a "field:" label taken off, kept short. */
export function cleanAnswer(text: string, field: string, instruction: string): AiFill {
  const line = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  let v = line.replace(new RegExp(`^${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*`, 'i'), '').replace(/^["“'`]+|["”'`]+$/g, '').trim();
  if (v.length > MAX_VALUE) v = fitValue(v, MAX_VALUE);
  if (!v) return { ok: false, words: 'The model gave no answer. Try again.' };
  if (v === '-') return { ok: false, words: 'The note doesn’t say enough for this yet.' };
  const choices = choicesOf(instruction);
  if (choices.length) {
    const hit = choices.find((c) => c.toLowerCase() === v.toLowerCase().replace(/[.!]$/, ''));
    if (!hit) return { ok: false, words: `The answer “${v}” isn’t one of ${choices.join(', ')}.` };
    v = hit;
  }
  return { ok: true, value: v };
}

export class AiFieldsService {
  private running = new Set<AbortController>();

  constructor(private host: AiFieldsHost) {}

  /** Stops every fill in flight (the Stop button of a Fill all). */
  cancel(): void {
    for (const c of this.running) c.abort();
    this.running.clear();
  }

  async fill(path: string, fieldIn: string, instructionIn: string): Promise<AiFill> {
    const field = String(fieldIn ?? '').trim().toLowerCase();
    const instruction = String(instructionIn ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
    if (!FIELD.test(field) || RESERVED.has(field)) return { ok: false, words: `“${field}” can’t be an AI field. Choose another name, like summary or category.` };
    if (!instruction) return { ok: false, words: 'Say what to fill in, like “summary in 12 words”.' };
    if (!/\.md$/i.test(path)) return { ok: false, words: 'Only notes have AI fields.' };
    if (isPrivatePath(path)) return { ok: false, words: 'Private notes are never sent to the AI.' };
    const text = this.host.content(path);
    if (text === undefined) return { ok: false, words: 'That note isn’t there any more.' };
    const range = frontMatterRange(text);
    const body = (range ? text.slice(range.to) : text).trim();
    if (!body) return { ok: false, words: 'The note has no words to read yet.' };
    const note = body.length > MAX_NOTE ? body.slice(0, MAX_NOTE) : body;
    const controller = new AbortController();
    this.running.add(controller);
    try {
      // The instruction can come from a note someone else wrote (a query block), so it goes in as a cleaned line.
      const r = await this.host.job({
        kind: 'property',
        sources: [{ path, title: this.host.title(path), words: note, needed: true }],
        system: AI_FIELD_SYSTEM,
        user: (g) => `${g.all}\n\nField: ${field}\nInstruction: ${g.clean(instruction)}`,
        timeoutMs: 60_000,
        maxTokens: 300,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return { ok: false, words: 'Stopped.' };
      if (r.error || r.reply === null) return { ok: false, words: r.error ?? 'The model gave no answer. Try again.' };
      const filled = cleanAnswer(r.reply, field, instruction);
      return filled.ok && r.left ? { ...filled, left: r.left } : filled;
    } catch (e) {
      return { ok: false, words: controller.signal.aborted ? 'Stopped.' : e instanceof Error ? e.message : String(e) };
    } finally {
      this.running.delete(controller);
    }
  }
}

export function registerAiFields(handle: (channel: string, fn: (...args: any[]) => unknown) => void, svc: () => AiFieldsService, model: () => { name: string | null; ready: boolean }): void {
  handle('ai-fields:fill', (path: unknown, field: unknown, instruction: unknown) => svc().fill(typeof path === 'string' ? path : '', String(field ?? ''), String(instruction ?? '')));
  handle('ai-fields:cancel', () => svc().cancel());
  handle('ai-fields:model', () => model());
}

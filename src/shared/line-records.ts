// Typed lines (3.1 wave B, #1): any line can be a small record of its own. A line that starts with a type and two
// colons is one of that type, and its bracketed fields are its fields:
//
//   - idea:: A herb shelf by the back door [cost:: 40] [room:: Kitchen]
//   decision:: We go with the grey tiles [by:: 2026-12-12]
//   - quote:: Done is better than perfect [who:: Sam]
//   - Ring the plumber about the leak [kind:: followup] [due:: 2026-12-11]
//
// The last one has no type at its start, so it is a plain line with fields ("line"). A ```query block lists them
// beside notes and tasks (src/shared/query-block.ts), so "from ideas where room is Kitchen" works across the notes.
// Read only: nothing here rewrites a note. Pure; tests in tests/query-block-31.test.mjs.

import type { PropValue } from './frontmatter';
import { fieldValue } from './inline-fields';
import { TASK_LINE } from './markdown';

const KEY = String.raw`[\p{L}][\p{L}\p{N}_-]{0,30}`;
/** "idea:: words" at a line's start (after a bullet). */
const TYPED = new RegExp(String.raw`^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(${KEY})::[ \t]*(.+?)[ \t]*$`, 'u');
const BRACKET = new RegExp(String.raw`[[(](${String.raw`[\p{L}][\p{L}\p{N} _-]{0,62}`})::[ \t]*([^\])\n]*?)[ \t]*[\])]`, 'gu');
const FENCE = /^[ \t]*(```|~~~)/;
/** Field names that describe the note itself, never a line's type ("status:: draft" on its own is the note's). */
const NOT_TYPES = new Set(['status', 'type', 'tags', 'tag', 'aliases', 'alias', 'created', 'updated', 'date', 'due', 'owner', 'project', 'area', 'url', 'source', 'author', 'title', 'id']);

export interface LineRecord {
  /** Its type, lower case ("idea"), or "line" when it only carries fields. */
  type: string;
  /** Its words, without the type and the fields. */
  text: string;
  fields: Record<string, PropValue>;
  path: string;
  line: number;
}

/** The typed lines and lines with fields in one note (front matter, code and tasks are left to their own readers). */
export function lineRecords(path: string, content: string): LineRecord[] {
  if (!content.includes('::')) return [];
  const out: LineRecord[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0) i = end + 1;
  }
  let fence: string | null = null;
  for (; i < lines.length; i++) {
    const l = lines[i];
    const f = FENCE.exec(l);
    if (fence) {
      if (f && f[1] === fence) fence = null;
      continue;
    }
    if (f) {
      fence = f[1];
      continue;
    }
    if (!l.includes('::')) continue;
    if (TASK_LINE.test(l)) continue;
    const plain = l.replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
    const fields: Record<string, PropValue> = {};
    for (const m of plain.matchAll(BRACKET)) {
      const v = fieldValue(m[2]);
      if (v !== null) fields[m[1].trim().toLowerCase()] = v;
    }
    const noBrackets = plain.replace(BRACKET, ' ').replace(/\s{2,}/g, ' ');
    const typed = TYPED.exec(noBrackets);
    if (typed && !/^(https?|ftp|file|mailto)$/i.test(typed[1]) && !NOT_TYPES.has(typed[1].toLowerCase()) && typed[2].trim()) {
      out.push({ type: typed[1].toLowerCase(), text: typed[2].trim(), fields, path, line: i });
      continue;
    }
    if (Object.keys(fields).length) {
      const text = noBrackets.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/, '').trim();
      if (text) out.push({ type: typeof fields.kind === 'string' ? fields.kind.toLowerCase() : 'line', text, fields, path, line: i });
    }
  }
  return out;
}

/** "ideas" → "idea", "quotes" → "quote", "follow-ups" → "follow-up"; a known word stays. */
export function singularType(word: string): string {
  const w = word.toLowerCase().trim();
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (/(ss|us)$/.test(w)) return w;
  if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
  return w;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Resurface (3.1, 9 Dec 2026): Today brings back one to three things the person once marked as worth keeping, so what
// they read and wrote comes round again. Highlights are ==marked words== in any note and the highlights kept beside a PDF
// (src/shared/pdf-highlights.ts). The day's pick is the same all day (a hash of the day), from notes not touched in the
// last week, one per note. Pure: the main side gathers (src/main/notebook.ts), Today shows (views/today/Resurface.tsx).

import { drawnLine, lineHighlights, wordy } from './highlights-index';

export interface Highlight {
  text: string;
  path: string;
  title: string;
  /** A PDF highlight: its page and id, to open the PDF there. */
  pdf?: string;
  page?: number;
  id?: string;
  /** When its note last changed (ms). */
  mtime: number;
}

/** The ==marked== words in a note, outside code, maths and ASCII diagrams (between 12 and 400 letters: a word or two
 *  isn't worth bringing back). */
export function noteHighlights(text: string): string[] {
  const out: string[] = [];
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  let fence = '';
  let front = lines[0] === '---';
  let prevBlank = true;
  let inCode = false;
  let inList = false;
  let math = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (front) {
      if (i > 0 && (line === '---' || line === '...')) front = false;
      continue;
    }
    const f = /^(?:\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?)(`{3,}|~{3,})(.*)$/.exec(line);
    if (f && (!fence ? !(f[1][0] === '`' && f[2].includes('`')) : f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim())) {
      fence = fence ? '' : f[1];
      prevBlank = false;
      continue;
    }
    if (fence) continue;
    if (/^\s*\$\$/.test(line)) {
      if (line.split('$$').length % 2 === 0) math = !math;
      continue;
    }
    if (math) continue;
    const blank = !line.trim();
    const indented = /^(?: {4}|\t)/.test(line);
    if (blank) {
      prevBlank = true;
      continue;
    }
    if (indented && (inCode || (prevBlank && !inList)) && !/^\s*([-*+]|\d+[.)])\s/.test(line)) {
      inCode = true;
      prevBlank = false;
      continue;
    }
    inCode = false;
    prevBlank = false;
    if (!indented) inList = /^\s*([-*+]|\d+[.)])\s/.test(line);
    if (drawnLine(line.replace(/(?<![=\s])==(?!=)|(?<!=)==(?![=\s])|<\/?mark[^>]*>/g, ''))) continue;
    for (const h of lineHighlights(line)) {
      const t = h.text.replace(/\s+/g, ' ').trim();
      if (t.length >= 12 && t.length <= 400 && wordy(t)) out.push(t);
    }
  }
  return [...new Set(out)];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The day's handful: up to `n`, one per note, none from notes changed in the last `restDays`, the same all day. */
export function pickResurface(all: readonly Highlight[], today: string, now: number, n = 3, restDays = 7): Highlight[] {
  const rested = all.filter((h) => now - h.mtime >= restDays * 86_400_000);
  const pool = (rested.length ? rested : []).map((h) => ({ h, k: hash(`${today}\u0000${h.path}\u0000${h.text}`) })).sort((a, b) => a.k - b.k);
  const out: Highlight[] = [];
  const notes = new Set<string>();
  for (const { h } of pool) {
    if (notes.has(h.path)) continue;
    notes.add(h.path);
    out.push(h);
    if (out.length >= n) break;
  }
  return out;
}

/** "3 months ago" for when a highlight's note was last changed. */
export function agoWords(mtime: number, now: number): string {
  const days = Math.floor((now - mtime) / 86_400_000);
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

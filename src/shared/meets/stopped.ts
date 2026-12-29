// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a meeting stopped: the agenda item it didn't get to, and the last line written before everyone stood up. The next
// one of its run can start there. Pure; tests/meetings-more.test.mjs.

import { keyOf } from '../again/runs';
import { stoppedAt } from '../half';
import { ACTION_HEADING, AGENDA_HEADING, DECISION_HEADING, sameWhat } from '../meetings';
import { plainText } from '../plain-text';
import { rootsOf } from '../usual';
import { sectionsOf, type MeetingItem, type MeetingRec } from '../work-meetings';

export interface LeftOff {
  /** What to begin with: the item not got to, or the last line written. */
  words: string;
  /** Where in its note the last word was written. */
  line: number;
  /** The last line written, when it says something `words` doesn't. */
  after?: string;
}

/** Headings whose lines aren't what was being said when it ended. */
const NOT_SAID = /^(?:\d+[.)]?\s*)?(?:(?:meeting\s+)?summary|transcript|questions?|open questions?|next (?:meeting|time)|before (?:you|we) meet|prep(?:aration)?|who(?:'s| is|’s)? (?:here|coming|there)|present|attendees|apologies|links?|files?|attachments?)\b/i;
/** A meeting that said it was over didn't stop in the middle of anything. */
const ENDED = /^(?:the )?(?:next (?:one|meeting|time)|meeting (?:closed|ended|finished|over)|(?:closed|ended|finished|wrapped up|done) (?:at|by|around)|thanks|thank you|that(?:'|’)s (?:all|it)|nothing else|no other business|(?:any )?other business|a\.?o\.?b)\b/i;
const CARRIED = /^(?:carried over|follow up|not reached)\s*:\s*/i;
/** An agenda item without the words an earlier meeting put before it. */
export const itself = (words: string): string => words.replace(CARRIED, '').trim();

const said = (raw: string): string => plainText(raw.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)?\*\*\d{1,2}:\d{2}(?::\d{2})?\*\*\s*/, '')).trim();

/** The lines of a note that are what was said, by line number. */
function spoken(text: string): { line: number; words: string }[] {
  const lines = text.split(/\r?\n/);
  let i = 0;
  if (lines[0]?.trim() === '---') { const end = lines.findIndex((l, x) => x > 0 && /^(?:---|\.\.\.)\s*$/.test(l)); if (end > 0) i = end + 1; }
  const out = sectionsOf(lines, i).filter((s) => [AGENDA_HEADING, ACTION_HEADING, DECISION_HEADING, NOT_SAID].some((h) => h.test(s.words)));
  const all: { line: number; words: string }[] = [];
  let fence = false;
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (/^\s*(?:```|~~~)/.test(raw)) { fence = !fence; continue; }
    if (fence || !raw.trim() || /^\s*(?:#|>|\||<!--|!\[|%%|\$\$)/.test(raw) || /^\s*(?:[-*+]\s+\[.\]|(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(raw)) continue;
    // "Where: the hall", "**Invited:** Ana, Tom" stand at the top and are about the meeting.
    if (/^\s*(?:[-*+]\s+)?\*{0,2}(?:when|where|who|date|time|place|invited|attending|present|apologies|project)\*{0,2}\s*:/i.test(raw)) continue;
    if (out.some((s) => i > s.start && i < s.end)) continue;
    const words = said(raw);
    if (words.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length >= 3) all.push({ line: i, words });
  }
  return all;
}

/** The agenda items nobody got to. Where nothing was ticked, one that the notes speak of was got to all the same. */
export function notReached(m: Pick<MeetingRec, 'agenda' | 'decisions' | 'actions'>, text: string): MeetingItem[] {
  const open = m.agenda.filter((a) => !a.done);
  if (open.length < m.agenda.length || !open.length) return open;
  const spoke = [...spoken(text).map((s) => s.words), ...m.decisions.map((d) => d.text), ...m.actions.map((a) => a.what), ...text.split(/\r?\n/).flatMap((l) => (/^#{2,6}\s/.test(l) ? [l.replace(/^#+\s+/, '')] : []))].map((w) => new Set(rootsOf(w)));
  return open.filter((a) => { const roots = rootsOf(itself(a.text)); return !roots.length || !spoke.some((s) => roots.every((r) => s.has(r))); });
}

/** Where it stopped, or null when it seems to have ended by itself. */
export function whereItStopped(m: Pick<MeetingRec, 'path' | 'title' | 'agenda' | 'decisions' | 'actions'>, text: string): LeftOff | null {
  const last = spoken(text).at(-1);
  const left = notReached(m, text);
  if (left.length) {
    // The first one after the last that was got to: what came before it was passed over on purpose.
    const reached = m.agenda.findLastIndex((a) => !left.includes(a));
    const next = m.agenda.slice(reached + 1).find((a) => left.includes(a)) ?? left[0];
    const after = last && !ENDED.test(last.words) && sameWhat(last.words) !== sameWhat(next.text) ? last : null;
    return { words: itself(plainText(next.text)), line: after?.line ?? next.line, ...(after && { after: after.words }) };
  }
  if (!last || ENDED.test(last.words)) return null;
  // All of it was got to: only a line left open says it stopped.
  if (m.agenda.length) { const cut = stoppedAt({ path: m.path, title: m.title, text, set: true }); return cut && cut.line === last.line ? { words: last.words, line: last.line } : null; }
  return { words: last.words, line: last.line };
}

/** The meeting before this one in its run: the same series, or without one the same name but for its day. */
export function lastOfRun<M extends { path: string; title: string; date: string; dated: boolean; series: string }>(m: M, all: readonly M[]): M | null {
  const mine = m.series ? null : keyOf({ path: m.path, title: m.title, day: m.date });
  if (!m.series && !mine) return null;
  const same = (x: M) => (m.series ? x.series.toLowerCase() === m.series.toLowerCase() : !x.series && keyOf({ path: x.path, title: x.title, day: x.date })?.key === mine!.key);
  return all.reduce<M | null>((last, x) => (x.path !== m.path && x.dated && x.date < m.date && (!last || x.date > last.date || (x.date === last.date && x.path < last.path)) && same(x) ? x : last), null);
}

/** The agenda with some words first on it: moved up when they are there already, with what is under them. */
export function firstOnAgenda(text: string, words: string, add: (text: string, line: string) => string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const s = sectionsOf(lines, 0).find((x) => AGENDA_HEADING.test(x.words));
  if (!s) return add(text, `- [ ] ${words}`);
  const item = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?(.*)$/;
  const items: number[] = [];
  for (let i = s.start + 1; i < s.end; i++) if (item.test(lines[i])) items.push(i);
  const at = items.find((i) => sameWhat(itself(plainText(item.exec(lines[i])![2]))) === sameWhat(words));
  if (!items.length) return add(text, `- [ ] ${words}`);
  // The template's empty line gives way.
  if (items.length === 1 && !item.exec(lines[items[0]])![2].trim()) {
    lines[items[0]] = `- [ ] ${words}`;
    return lines.join(eol);
  }
  if (at === items[0]) return text;
  let moved = [`- [ ] ${words}`];
  if (at !== undefined) {
    const deep = item.exec(lines[at])![1].length;
    let end = at + 1;
    while (end < s.end && lines[end].trim() && (/^(\s*)/.exec(lines[end])![1].length > deep)) end++;
    moved = lines.splice(at, end - at);
  }
  lines.splice(items[0], 0, ...moved);
  return lines.join(eol);
}

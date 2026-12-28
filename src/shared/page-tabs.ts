// SPDX-License-Identifier: AGPL-3.0-or-later
// Tabs in a note, as they are kept: anything Markdown between comment lines, each part under its name in bold.
//
//   <!-- tabs -->
//
//   <!-- tab -->
//   **Monday**
//
//   Anything at all.
//
//   <!-- /tabs -->
//
// The bold line is the tab's name, so any other app shows every part, one under another, each under its own name. A name
// in the marker itself (<!-- tab: Monday -->) is read too. Pure: no window, no files.

export interface PageTab {
  name: string;
  /** Its marker's line, and the last line of its head: the marker, its name and the empty line after. From 0. */
  marker: number;
  head: number;
  /** The lines of what is in it. `to` is before `from` when there is no line at all. */
  from: number;
  to: number;
}
export interface TabSet {
  start: number;
  end: number;
  tabs: PageTab[];
}

const LONG = 300;
const OPEN = /^ {0,3}<!--\s*tabs\s*-->\s*$/i;
const SHUT = /^ {0,3}<!--\s*(?:\/|end )\s*tabs\s*-->\s*$/i;
const TAB = /^ {0,3}<!--\s*tab(?:\s*:([^>]*?))?\s*-->\s*$/i;
const BOLD = /^ {0,3}\*\*([^*]+)\*\*\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

export const opensTabs = (line: string): boolean => line.length < LONG && OPEN.test(line);
const isTab = (line: string): RegExpExecArray | null => (line.length < LONG ? TAB.exec(line) : null);
/** Whether a line is one of the markers tabs are kept with. */
export const isTabLine = (line: string): boolean => line.length < LONG && (OPEN.test(line) || SHUT.test(line) || TAB.test(line));

/** A name for a tab: words on one line that a bold line can hold. */
export const tabName = (name: string): string => name.replace(/[\p{Cc}*<>\\]+/gu, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 60).trim();

function readTab(lines: readonly string[], marker: number, next: number, nth: number): PageTab {
  let name = tabName(isTab(lines[marker])?.[1] ?? '');
  let head = marker;
  // The name is the bold line under the marker, whichever empty lines stand between.
  let l = marker + 1;
  while (l < next && !lines[l].trim()) l++;
  const bold = l < next && lines[l].length < LONG ? tabName(BOLD.exec(lines[l])?.[1] ?? '') : '';
  if (bold && (!name || bold.toLowerCase() === name.toLowerCase())) {
    name = bold;
    head = l;
  }
  if (head + 1 < next && !lines[head + 1].trim()) head++;
  return { name: name || `Tab ${nth + 1}`, marker, head, from: head + 1, to: next - 1 };
}

/** Every set of tabs in a note's lines. One that isn't finished, or has words outside its tabs, is only words. */
export function tabSets(lines: readonly string[]): TabSet[] {
  const out: TabSet[] = [];
  let fence = '';
  let open: { start: number; markers: number[]; loose: boolean } | null = null;
  lines.forEach((line, i) => {
    const mark = line.length < LONG ? FENCE.exec(line)?.[1] : undefined;
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) fence = '';
      return;
    }
    if (mark) fence = mark;
    if (opensTabs(line)) open = { start: i, markers: [], loose: false };
    else if (!open) return;
    else if (isTab(line)) open.markers.push(i);
    else if (line.length < LONG && SHUT.test(line)) {
      const { start, markers, loose } = open;
      if (markers.length && !loose) out.push({ start, end: i, tabs: markers.map((m, n) => readTab(lines, m, markers[n + 1] ?? i, n)) });
      open = null;
    } else if (!open.markers.length && line.trim()) open.loose = true;
  });
  return out;
}
export const tabsIn = (text: string): TabSet[] => (/<!--\s*tabs/i.test(text) ? tabSets(text.split('\n')) : []);

// ── Changing them. Each gives back the set's own lines, from its first to its last; every other line of the note stays. ──

const tabLines = (name: string, words: readonly string[] = ['']): string[] => ['<!-- tab -->', `**${tabName(name) || 'Tab'}**`, '', ...words, ''];
/** A set of tabs to put in a note. `words` go in the first. */
export const newTabs = (names: readonly string[], words = ''): string => ['<!-- tabs -->', '', ...names.flatMap((n, i) => tabLines(n, i ? [''] : words.split('\n'))), '<!-- /tabs -->'].join('\n');

const pieces = (lines: readonly string[], set: TabSet): { lead: string[]; tabs: string[][]; shut: string } => ({
  lead: lines.slice(set.start, set.tabs[0].marker),
  tabs: set.tabs.map((t, i) => lines.slice(t.marker, set.tabs[i + 1]?.marker ?? set.end)),
  shut: lines[set.end],
});
const joined = (p: ReturnType<typeof pieces>): string[] => [...p.lead, ...p.tabs.flat(), p.shut];

/** Another one after the last. */
export function addTab(lines: readonly string[], set: TabSet, name: string): string[] {
  const p = pieces(lines, set);
  const last = p.tabs.at(-1)!;
  if (last.at(-1)?.trim()) last.push('');
  p.tabs.push(tabLines(name));
  return joined(p);
}
export function renameTab(lines: readonly string[], set: TabSet, nth: number, name: string): string[] {
  const to = tabName(name);
  if (!to) return lines.slice(set.start, set.end + 1);
  const p = pieces(lines, set);
  const { marker, from } = set.tabs[nth];
  // Its head written again: the marker, its name, and an empty line if there was one or there are words.
  const words = lines.slice(from, set.tabs[nth + 1]?.marker ?? set.end);
  p.tabs[nth] = [/:/.test(lines[marker]) ? `<!-- tab: ${to} -->` : lines[marker], `**${to}**`, '', ...words];
  return joined(p);
}
export function moveTab(lines: readonly string[], set: TabSet, nth: number, to: number): string[] {
  const p = pieces(lines, set);
  // Each ends in an empty line, or the one put after it would stand against it.
  for (const t of p.tabs) if (t.at(-1)?.trim()) t.push('');
  p.tabs.splice(Math.max(0, Math.min(p.tabs.length - 1, to)), 0, ...p.tabs.splice(nth, 1));
  return joined(p);
}
/** One taken out with its words. The last one left takes the tabs with it and leaves nothing. */
export function removeTab(lines: readonly string[], set: TabSet, nth: number): string[] {
  if (set.tabs.length === 1) return [];
  const p = pieces(lines, set);
  p.tabs.splice(nth, 1);
  return joined(p);
}
/** The tabs undone: every part stays on the page, under its name in bold. */
export const plainTabs = (lines: readonly string[], set: TabSet): string[] =>
  set.tabs.flatMap((t, i) => {
    const words = lines.slice(t.from, t.to + 1);
    while (words.length && !words.at(-1)!.trim()) words.pop();
    return [...(i ? [''] : []), `**${t.name}**`, '', ...words];
  });

/** The least that makes one run of lines into another: whole lines, from `from` up to and not including `to`. */
export function lineChange(was: readonly string[], now: readonly string[]): { from: number; to: number; insert: string[] } | null {
  let top = 0;
  while (top < was.length && top < now.length && was[top] === now[top]) top++;
  if (top === was.length && top === now.length) return null;
  let foot = 0;
  while (foot < was.length - top && foot < now.length - top && was[was.length - 1 - foot] === now[now.length - 1 - foot]) foot++;
  return { from: top, to: was.length - foot, insert: now.slice(top, now.length - foot) };
}

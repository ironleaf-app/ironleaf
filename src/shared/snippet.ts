// A line of a note (or a document) as a search result shows it: the Markdown that marks it up left out — a list, quote or
// heading's lead, bold and italic stars, highlights (coloured ones' tags too), strike-through, code ticks, link brackets and a table row's bars — so "**High** — 11
// *old* mic stands" reads "High — 11 old mic stands". Inline links and images keep their words and drop their targets
// (t200, 10 Nov 2026, judged on real long notes: "where the awning would hang](assets/awning-photo.png)" read raw),
// and footnote markers go whole. A tick box's own marks go too, but for the day it is for, which is said ("— due 17 Dec").
// The words found stay marked: each range moves with the text.

import { ANY_MARK, MARK } from './step-marks';

/** Marks dropped wherever they are (doubled first, so "**" goes as one). */
const PAIRS = ['**', '__', '~~', '==', '[[', ']]'];
/** A coloured highlight's tags (src/renderer/src/lib/highlights.ts) and a look's (text-style.ts) go too. */
const MARK_TAG = /^(?:<mark(?: class="nv-[a-z]+")?>|<span style="[^"<>]{1,200}">|<u>|<\/(?:mark|span|u)>)/;
/** A tick box's marks, looked for at one place in the line. */
const STEP_MARK = new RegExp(MARK.source, 'uy');
const STEP_DAY = /(?:(📅|🗓)|⏰)\uFE0F?\s*(?=\d{4}-\d{2}-\d{2})/uy;

export function plainLine(line: string, rawRanges: [number, number][]): { text: string; ranges: [number, number][] } {
  // The id a link to this very line uses ("… adding it. ^bk-a1b2") is not something the line says.
  const raw = line.replace(/\s\^[\w-]+\s*$/, '');
  const lead = /^(?:\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|\s*>\s?|#{1,6}\s+|\s*`{3,}[\w-]*\s?)/.exec(raw)?.[0].length ?? 0;
  // where[i]: the place in the new text of the old text's character i (and of its end, at raw.length).
  const where = new Array<number>(raw.length + 1);
  let out = '';
  for (let i = 0; i < lead; i++) where[i] = 0;
  // A diagram's own words still read (B -- yes --> C reads "B · yes · C"; C[Plan] reads "Plan"): only a line
  // with an edge, an arrow or a node id is diagrammed, so prose keeps its own marks.
  const diagram = /-->|==>|⟶|→|←|^\s*[A-Za-z0-9_]{1,4}\[[^\]\n]+\]|(^|\s)(?:graph|flowchart)\b/.test(raw);
  if (/^\s*(?:graph|flowchart)\s+\w+\s*$/.test(raw)) {
    for (let k = 0; k < raw.length; k++) where[k] = 0;
    where[raw.length] = 0;
    return { text: '', ranges: [] };
  }
  let i = lead;
  // A table row ("| 19 Oct | Tessaly pricing ends | planned |") reads as "19 Oct · Tessaly pricing ends · planned".
  const table = /^\s*\|.*\|\s*$/.test(raw);
  const firstBar = table ? raw.indexOf('|') : -1;
  const lastBar = table ? raw.lastIndexOf('|') : -1;
  const marked = ANY_MARK.test(raw);
  while (i < raw.length) {
    const two = raw.slice(i, i + 2);
    const c = raw[i];
    if (marked) {
      STEP_MARK.lastIndex = STEP_DAY.lastIndex = i;
      const day = STEP_DAY.exec(raw);
      const mark = day ?? STEP_MARK.exec(raw);
      if (mark?.[0]) {
        for (let k = 0; k < mark[0].length; k++) where[i + k] = out.length;
        if (day) out += day[1] ? '— due ' : '— remind me ';
        i += mark[0].length;
        continue;
      }
    }
    if (table && (i <= firstBar || i >= lastBar || c === '|' || (c === ' ' && (raw[i - 1] === '|' || raw[i + 1] === '|')))) {
      // The row's outer bars and the spaces around them go; an inner bar becomes a dot between spaces.
      const inner = c === '|' && i > firstBar && i < lastBar;
      where[i] = out.length;
      if (inner) out += ' · ';
      i++;
      continue;
    }
    // A diagram's edge run ("-->", "---", "==", "⟶") reads as one dot between spaces; a node id ("C[Plan]")
    // reads as its label. Only diagram lines, as above.
    if (diagram) {
      const edge = /^(?:-{2,}>?|={2,}>?|⟶|→|←)/.exec(raw.slice(i));
      if (edge) {
        for (let k = 0; k < edge[0].length; k++) where[i + k] = out.length;
        if (out.length > 0 && !/\s/.test(out[out.length - 1])) out += ' ';
        out += '·';
        if (!/\s/.test(raw[i + edge[0].length] ?? ' ')) out += ' ';
        i += edge[0].length;
        continue;
      }
      const node = /^([A-Za-z0-9_]{1,4})\[([^\]\n]+)\]/.exec(raw.slice(i));
      if (node) {
        const idEnd = i + node[1].length + 1;
        for (let k = i; k < idEnd; k++) where[k] = out.length;
        for (let k = 0; k < node[2].length; k++) {
          where[idEnd + k] = out.length;
          out += node[2][k];
        }
        where[idEnd + node[2].length] = out.length;
        i = idEnd + node[2].length + 1;
        continue;
      }
    }
    // An image's bang goes; its brackets read as a link's below.
    if (c === '!' && raw[i + 1] === '[') {
      where[i] = out.length;
      i++;
      continue;
    }
    // A footnote marker ([^1]) goes whole; its words live at the foot of the note, not on this line.
    if (c === '[' && raw[i + 1] === '^') {
      const shut = raw.indexOf(']', i + 2);
      const end = shut < 0 ? raw.length : shut + 1;
      for (let k = i; k < end; k++) where[k] = out.length;
      i = end;
      continue;
    }
    // A link's opening bracket goes when it opens one ([words](target) or [words][ref]); a stray bracket stays,
    // as before. The words between read on; the closing bracket and target go in the branch below.
    if (c === '[' && raw[i + 1] !== '[') {
      const shut = raw.indexOf(']', i + 1);
      if (shut > i + 1 && (raw[shut + 1] === '(' || raw[shut + 1] === '[')) {
        where[i] = out.length;
        i++;
        continue;
      }
    }
    // A link's closing bracket with its target: the depth counts, so a target holding brackets still shuts whole.
    if (c === ']' && two !== ']]' && (raw[i + 1] === '(' || raw[i + 1] === '[')) {
      let end: number;
      if (raw[i + 1] === '(') {
        let j = i + 2;
        let depth = 1;
        while (j < raw.length && depth > 0) {
          if (raw[j] === '(') depth++;
          else if (raw[j] === ')') depth--;
          j++;
        }
        end = j;
      } else {
        const shut = raw.indexOf(']', i + 2);
        end = shut < 0 ? raw.length : shut + 1;
      }
      for (let k = i; k < end; k++) where[k] = out.length;
      i = end;
      continue;
    }
    // A link under another name ([[Winter blend recipe|the blend]]) reads as that name, and one without reads as the
    // note's: never the folders before it, nor the name a machine gave the line it goes to.
    if (two === '[[' || (c === '!' && raw.startsWith('[[', i + 1))) {
      const open = two === '[[' ? i + 2 : i + 3;
      const shut = raw.indexOf(']]', open);
      const bar = raw.indexOf('|', open);
      if (shut > 0) {
        const hash = raw.slice(open, shut).indexOf('#');
        const from = bar > 0 && bar < shut ? bar + 1 : Math.max(open, raw.lastIndexOf('/', hash < 0 ? shut : open + hash) + 1);
        for (let k = i; k < from; k++) where[k] = out.length;
        i = from;
        continue;
      }
    }
    const lineName = c === '#' ? /^#\^[\w-]*\d[\w-]*(?=\]\])/.exec(raw.slice(i, i + 70))?.[0].length ?? 0 : 0;
    const before = raw[i - 1] ?? ' ';
    const after = raw[i + 1] ?? ' ';
    const tag = c === '<' ? MARK_TAG.exec(raw.slice(i, i + 220))?.[0].length ?? 0 : 0;
    const drop = tag ? tag : lineName ? lineName : PAIRS.includes(two) ? 2 : c === '`' ? 1 : c === '*' && !(/\s/.test(before) && /\s/.test(after)) ? 1 : 0;
    if (drop) {
      for (let k = 0; k < drop; k++) where[i + k] = out.length;
      i += drop;
      continue;
    }
    where[i] = out.length;
    out += c;
    i++;
  }
  where[raw.length] = out.length;
  const ranges = rawRanges
    .map(([a, b]) => [where[Math.max(0, Math.min(raw.length, a))], where[Math.max(0, Math.min(raw.length, b))]] as [number, number])
    .filter(([a, b]) => b > a);
  return { text: out, ranges };
}

/**
 * A long plain line cut down around its first highlight for the narrow result rows (the search window shows about 85
 * characters, the panel fewer): the marked words stay visible instead of clipping past the row's edge. The window is
 * smaller than the row, so a cut line is never clipped again; the cut ends read … as the indexer's own trims do, and
 * each highlight moves to match. Lines short enough come back whole, and a line with no highlights shows its start.
 * The cuts land on word edges (t200, 10 Nov 2026, judged on real long notes: "and Shad…" and "due…" read broken);
 * only a cut that would swallow the highlight keeps its character edge. Applied after plainLine, whose full text
 * stays on the row for hovering.
 */
export function windowSnippet(text: string, ranges: [number, number][], show = 80, before = 32): { text: string; ranges: [number, number][] } {
  if (text.length <= show) return { text, ranges };
  const first = ranges.length ? Math.max(0, Math.min(text.length, ranges[0][0])) : 0;
  const hEnd = ranges.length ? Math.max(0, Math.min(text.length, ranges[0][1])) : 0;
  let start = Math.max(0, Math.min(first - before, text.length - show));
  // A start inside a word steps forward past its space, so no word opens cut; past the highlight it steps back
  // to its word's start instead, so the highlight stays inside.
  if (start > 0 && text[start] !== ' ' && text[start - 1] !== ' ') {
    const fwd = text.indexOf(' ', start);
    const at = fwd < 0 ? text.length : fwd + 1;
    if (at <= first) start = at;
    else {
      const back = text.lastIndexOf(' ', start);
      start = back < 0 ? start : back + 1;
    }
  }
  let end = Math.min(text.length, start + show);
  // An end inside a word steps back to its space, so no word shuts cut; into the highlight it stays put.
  if (end < text.length && text[end - 1] !== ' ' && text[end] !== ' ') {
    const back = text.lastIndexOf(' ', end);
    if (back > start && back >= hEnd) end = back;
  }
  const out = (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  const shift = start - (start > 0 ? 1 : 0);
  const moved = ranges.map(([a, b]) => [a - shift, b - shift] as [number, number]).filter(([a, b]) => a >= 0 && b <= out.length && b > a);
  return { text: out, ranges: moved };
}

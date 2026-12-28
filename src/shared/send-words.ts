// A line whose words somebody changed on their side, as the smallest changes to the line as it was written: a word in the
// middle of a bold run stays bold, a link keeps where it goes. Pure.

import { diffSeq, wordParts } from './note-diff';
import { unitPieces, type SentNote, type Unit } from './send-note';
import { GAP, piecesOf, plainOf, type Piece } from './send-pieces';
import { wordsForNote, type Place } from './send-safe';

export interface Edit {
  from: number;
  to: number;
  insert: string;
  /** Their words in its place, as they typed them. */
  says: string;
}

const spaced = (s: string): string => s.replace(/\u00a0/g, ' ');
const flat = (s: string): string => s.replace(/ {2,}/g, ' ');

/** Their words with the spaces they didn't touch as long as they were: a hidden remark leaves two where one shows. */
function sameSpaces(old: string, now: string): string {
  if (!old.includes('  ')) return now;
  const cut = (s: string): string[] => s.match(/ +|[^ ]+/g) ?? [];
  const was = cut(old);
  let i = 0;
  return diffSeq(was.map(flat), cut(now).map(flat)).map(([op, t]) => (op === 'same' ? was[i++] : op === 'del' ? (i++, '') : t)).join('');
}

/** A stretch of a line between two gaps: its pieces, and where it stands. */
interface Stretch {
  pieces: Piece[];
  from: number;
  to: number;
}

function stretches(note: SentNote, u: Unit): Stretch[] {
  const out: Stretch[] = [{ pieces: [], from: u.from, to: u.to }];
  for (const p of unitPieces(note, u)) {
    if (!p.gap && !p.picture && !p.turn) out.at(-1)!.pieces.push(p);
    else {
      out.at(-1)!.to = p.from;
      out.push({ pieces: [], from: p.to, to: u.to });
    }
  }
  return out;
}

/** The words, safe to write, with the spaces at their ends as they were typed. */
function put(words: string, at: Place): string {
  const core = words.trim();
  if (!core) return words ? ' ' : '';
  return `${/^\s/.test(words) ? ' ' : ''}${wordsForNote(core.replace(/\s*\n\s*/g, ' '), at)}${/\s$/.test(words) ? ' ' : ''}`;
}

/** The changes to one line, or null when what came back can't be set beside it. */
export function editsOf(note: SentNote, u: Unit, theirs: string): Edit[] | null {
  const mine = stretches(note, u);
  const said = theirs.split(new RegExp(`[${GAP}\\n]`));
  if (said.length !== mine.length) return null;
  const lineStart = note.text.lastIndexOf('\n', u.from - 1) + 1;
  const place = (from: number): Place => ({ cell: !!u.cell, start: !u.cell && !/[^\s>]/.test(note.text.slice(lineStart, from).replace(/^[\s>]*(?:[-*+]|\d{1,9}[.)])\s+(?:\[.\]\s+)?/, '')) });
  return mine.flatMap((s, i) => {
    const old = spaced(s.pieces.map((p) => p.text).join(''));
    const now = spaced(said[i]);
    // Spaces at the ends of a line, and two for one, come and go in a browser; they aren't a change.
    const ends = (x: string): string => (i ? flat(x) : flat(x).trimStart())[i === mine.length - 1 ? 'trimEnd' : 'toString']();
    if (ends(old) === ends(now)) return [];
    return changes(note, s, old, sameSpaces(old, now), place);
  });
}

function changes(note: SentNote, s: Stretch, old: string, now: string, place: (from: number) => Place): Edit[] {
  const whole: Edit[] = [{ from: s.from, to: s.to, insert: put(now, place(s.from)) + unseen(note, s.from, s.to), says: now.trim() }];
  if (!s.pieces.length) return whole;
  const at: { p: Piece; a: number; b: number }[] = [];
  let n = 0;
  for (const p of s.pieces) at.push({ p, a: n, b: (n += p.text.length) });
  const out: Edit[] = [];
  let pos = 0;
  const parts = wordParts(old, now);
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].kind === 'same') {
      pos += parts[i].text.length;
      continue;
    }
    let gone = parts[i].kind === 'del' ? parts[i].text : '';
    let come = parts[i].kind === 'add' ? parts[i].text : parts[i + 1]?.kind === 'add' ? parts[++i].text : '';
    // A space that is there before and after isn't part of the change, nor is a second one beside it.
    while (/^\s/.test(gone) && /^\s/.test(come)) [gone, come, pos] = [gone.slice(1), come.slice(1), pos + 1];
    if (come.trim() && /\s$/.test(old.slice(0, pos))) come = come.trimStart();
    const edit = one(at, pos, pos + gone.length, come, place);
    if (!edit) return whole;
    // Words that end up against a remark they never saw keep off it by a space.
    if (edit.insert.trim() && !/\s$/.test(edit.insert) && note.hidden.some(([h]) => h === edit.to)) edit.insert += ' ';
    out.push(edit);
    pos += gone.length;
  }
  return out;
}

/** A change inside one piece; across two of them the marks between would be left with no other half. */
function one(at: { p: Piece; a: number; b: number }[], a: number, b: number, come: string, place: (from: number) => Place): Edit | null {
  const hit = at.find((x) => a >= x.a && b <= x.b && !(a === b && a === x.b && x.p.whole)) ?? null;
  if (!hit) return null;
  if (hit.p.whole) {
    if (a === b && a === hit.a) return { from: hit.p.from, to: hit.p.from, insert: put(come, place(hit.p.from)), says: come.trim() };
    const words = hit.p.text.slice(0, a - hit.a) + come + hit.p.text.slice(b - hit.a);
    return { from: hit.p.from, to: hit.p.to, insert: put(words, place(hit.p.from)), says: words.trim() };
  }
  const from = hit.p.from + a - hit.a;
  return { from, to: from + b - a, insert: put(come, place(from)), says: come.trim() };
}

/** Words hidden in a stretch that is written again: they were never seen on the other side, so they stay. */
function unseen(note: SentNote, from: number, to: number): string {
  return note.hidden.filter(([a, b]) => a >= from && b <= to).map(([a, b]) => note.text.slice(a, b)).join('');
}

/** A line read as plain words, for saying which one is meant. */
export const lineWords = (note: SentNote, u: Unit): string => plainOf(piecesOf(note.text, u.from, u.to, { hidden: note.hidden })).replaceAll(GAP, ' ').replace(/\s+/g, ' ').trim();

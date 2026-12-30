// What an answer was shown, and where each thing it says came from. Every passage or note put in front of the model has
// a short id (n1, n2…). The model writes the id after a sentence that uses it; the app turns it into a numbered mark
// that opens the exact line. The model only has to name the note: finding the line is done here, from the notes
// themselves, so a mark never points at a line that isn't there.

import type { ChatSource } from '../../shared/types';
import { terms } from '../../shared/notebook';
import { frontMatterRange } from '../../shared/frontmatter';
import { placeOf, plainQuote } from './find';

interface Shown {
  id: string;
  path: string;
  title: string;
  heading?: string;
  /** Its lines in the note, from 0; none when the whole note was shown. */
  line?: number;
  endLine?: number;
  text: string;
}

/** One id, or a few in one pair of brackets, as models write them: [n3], [n3, n5], [n3][n5]; or an id with a few words
 *  after it, [n3 the lease], whose words are dropped with it. Two brackets a side, as a link to a note has, are read the
 *  same way. */
const IDS = String.raw`\s*(n\d+(?:\s*[,;]\s*n?\d+)*)(?:\s*|(\s*[:,;]?\s+[^\]\n]{1,90}))`;
const MARK = new RegExp(String.raw`\[\[${IDS}\]\]|\[${IDS}\]`, 'gi');
/** How a bracket may go on and still turn out to be a mark (the stream waits for it). */
const PART_OF_MARK = /^\[{1,2}\s*(?:n(?:\d+(?:\s*[,;]?\s*n?\d*)*(?:\s*[:,;]?\s+[^\]\n]{0,90}|\s*))?)?$|^\[\[\s*n\d[^\]\n]{0,110}\]$/i;

export class Seen {
  private shown: Shown[] = [];
  private numbers = new Map<string, number>();
  private used: ChatSource[] = [];

  /** The id a passage (or a whole note) is shown under; the same one again keeps its id. */
  add(s: Omit<Shown, 'id'>): string {
    const same = this.shown.find((x) => x.path === s.path && x.line === s.line && x.endLine === s.endLine);
    if (same) return same.id;
    const id = `n${this.shown.length + 1}`;
    this.shown.push({ ...s, id });
    return id;
  }

  /** The notes shown so far, each once. */
  paths(): string[] {
    return [...new Set(this.shown.map((s) => s.path))];
  }

  has(path: string): boolean {
    return this.shown.some((s) => s.path === path);
  }

  /** Whether a note was shown from top to bottom. */
  hasWhole(path: string): boolean {
    return this.shown.some((s) => s.path === path && s.line === undefined);
  }

  private source(s: Shown, sentence: string): ChatSource {
    const lines = s.text.split('\n');
    // A name says nothing the source's own name doesn't, and neither does a property kept for filing or a bare address:
    // the words under it are what is worth showing.
    const inProps = propsEnd(s);
    const says = (i: number): boolean => !!lines[i]?.trim() && !/^\s*#{1,6}\s/.test(lines[i]) && !isName(lines[i], s.title) && !BARE_LINK.test(lines[i]) && !(i < inProps && KEPT_FOR_FILING.test(lines[i])) && !(i < inProps && !/:\s*\S/.test(lines[i]));
    const found = placeOf(s.text, sentence)?.line ?? bodyLine(lines, 0);
    let at = found;
    for (let i = 0; i < lines.length && !says(at); i++) {
      const next = bodyLine(lines, i ? at + 1 : Math.max(found + 1, inProps));
      if (next <= at) break;
      at = next;
    }
    const good = says(at);
    if (!good) at = found;
    const heading = s.heading ?? headingAt(s.text, at);
    return { path: s.path, title: s.title, section: at < inProps ? '' : (heading ?? ''), line: (s.line ?? 0) + at, quote: good ? plainQuote(at < inProps ? propWords(lines[at]) : lines[at]) : '' };
  }

  /** Numbers start again: what was written so far was thinking aloud, not the answer. */
  restart(): void {
    this.numbers.clear();
    this.used = [];
  }

  /** The number a mark shows: the same line of the same note keeps its number through the answer. */
  private mark(id: string, sentence: string): number | null {
    const s = this.shown.find((x) => x.id === id.toLowerCase());
    if (!s) return null;
    const source = this.source(s, sentence);
    const key = `${source.path}:${source.line}`;
    const had = this.numbers.get(key);
    if (had) return had;
    const n = this.used.length + 1;
    this.numbers.set(key, n);
    this.used.push({ ...source, n });
    return n;
  }

  /** The words with each id turned into its number ("[^1]"); ids that were never given are dropped. */
  write(text: string, before = ''): string {
    let at = 0;
    let out = '';
    for (const m of text.matchAll(MARK)) {
      const ids = m[1] ?? m[3];
      // Words in brackets that only look like an id ("[n95 masks]") are theirs, not a mark; so is a link to a note.
      if ((m[1] || m[4]) && !this.shown.some((s) => s.id === `n${/\d+/.exec(ids)![0]}`)) continue;
      const lead = text.slice(at, m.index);
      out += lead;
      const sentence = lastSentence(before + out);
      const ns: number[] = [];
      for (const part of ids.split(/[,;]/)) {
        const n = this.mark(`n${part.trim().replace(/^n/i, '')}`, sentence);
        if (n && !ns.includes(n)) ns.push(n);
      }
      // A mark sits against the word before it; one that is dropped leaves no gap.
      out = out.replace(/[ \t]+$/, '');
      out += ns.map((n) => `[^${n}]`).join('');
      at = m.index! + m[0].length;
    }
    return out + text.slice(at);
  }

  /**
   * What the answer used, numbered in the order it used them. An answer that names notes by link but gives no marks has
   * those listed, each with the line closest to what was said. `guess`: a model too small to give marks has the pieces
   * closest to its words listed; for any other, an answer that points at nothing lists nothing.
   */
  sources(answer: string, guess = true): ChatSource[] {
    const out = [...this.used];
    const said = answer.toLowerCase();
    for (const path of this.paths()) {
      if (out.some((s) => s.path === path)) continue;
      const s = this.shown.find((x) => x.path === path)!;
      const at = said.indexOf(`[[${s.title.toLowerCase()}`);
      if (at < 0) continue;
      out.push(this.source(bestShown(this.shown.filter((x) => x.path === path), sentenceAt(answer, at)), sentenceAt(answer, at)));
    }
    return (out.length || !guess ? out : this.likely(answer)).slice(0, 24);
  }

  /** For a model that gives no marks: the pieces that share the most of the answer's own words, three at most. */
  private likely(answer: string): ChatSource[] {
    const wanted = new Set(terms(answer.slice(0, 4_000)));
    const ranked = this.shown
      .map((s) => ({ s, n: new Set(terms(s.text).filter((w) => wanted.has(w))).size }))
      .filter((x) => x.n >= 4)
      .sort((a, b) => b.n - a.n);
    const out: ChatSource[] = [];
    for (const { s } of ranked) if (out.length < 3 && !out.some((o) => o.path === s.path)) out.push(this.source(s, answer.slice(0, 600)));
    return out;
  }
}

/** Of the pieces of one note that were shown, the one closest to a sentence. */
function bestShown(list: Shown[], sentence: string): Shown {
  const wanted = new Set(terms(sentence));
  let best = list[0];
  let most = -1;
  for (const s of list) {
    const n = new Set(terms(s.text).filter((w) => wanted.has(w))).size;
    if (n > most) {
      most = n;
      best = s;
    }
  }
  return best;
}

/** The heading the piece of a note that is its properties goes by (find.ts). */
const PROPS = 'Properties';
/** Properties that say how a note is filed, not what it says. */
const KEPT_FOR_FILING = /^\s*(?:-\s|(?:type|tags?|alias(?:es)?|created|updated|modified|id|uid|cssclass(?:es)?|label|title|source|url|link|page|icon|cover|parent|order|made[ -]?by)\s*:)/i;
const BARE_LINK = /^\s*(?:[-*]\s+)?<?https?:\/\/\S+>?\s*$/i;
/** Where a piece's properties end, in its own lines: all of it when it is them. */
function propsEnd(s: Shown): number {
  if (s.heading === PROPS || (s.line === 1 && !s.heading && /^[\w -]+:/.test(s.text))) return s.text.split('\n').length;
  if (s.line) return 0;
  const fm = frontMatterRange(s.text);
  return fm ? s.text.slice(0, fm.to).split('\n').length - 1 : 0;
}
/** "due-date: "2 March"" as people say it: "Due date: 2 March". */
const propWords = (line: string): string =>
  line.replace(/^\s*([\w -]+?)\s*:\s*(.*)$/, (_, key: string, value: string) => `${key.charAt(0).toUpperCase()}${key.slice(1).replace(/[_-]+/g, ' ')}: ${value.replace(/^["']|["']$/g, '')}`);

const isName = (line: string | undefined, title: string): boolean => plainQuote((line ?? '').replace(/^title:\s*/i, '')).toLocaleLowerCase('en-AU') === title.toLocaleLowerCase('en-AU');

/** The first line with something said on it, from a line on: not a property, a heading, a rule or a fence. */
function bodyLine(lines: string[], from: number): number {
  const fm = from === 0 ? frontMatterRange(lines.join('\n')) : null;
  const start = fm ? lines.join('\n').slice(0, fm.to).split('\n').length - 1 : from;
  const at = lines.findIndex((l, i) => i >= start && l.trim() && !/^\s*(?:---|#|```|~~~|>\s*\[!)/.test(l));
  return at >= 0 ? at : Math.max(0, Math.min(from, lines.length - 1));
}

/** The heading a line sits under. */
function headingAt(text: string, line: number): string | undefined {
  const lines = text.split('\n');
  for (let i = Math.min(line, lines.length - 1); i >= 0; i--) {
    const h = /^#{2,6}\s+(.*?)\s*#*\s*$/.exec(lines[i]);
    if (h) return h[1].trim() || undefined;
  }
  return undefined;
}

/** The sentence, list item or table row just before a mark. */
function lastSentence(text: string): string {
  const tail = text.replace(/\[\^\d+\]/g, '').trimEnd().slice(-600);
  const cut = Math.max(tail.lastIndexOf('\n'), ...[...tail.matchAll(/[.!?]["”’)]?\s+(?=\S)/g)].map((m) => m.index! + m[0].length - 1));
  const own = tail.slice(cut + 1).trim();
  return terms(own).length >= 2 ? own : tail.slice(-240);
}

function sentenceAt(text: string, at: number): string {
  const from = Math.max(text.lastIndexOf('\n', at), text.lastIndexOf('. ', at)) + 1;
  const ends = [text.indexOf('\n', at), text.indexOf('. ', at)].filter((n) => n >= 0);
  return text.slice(from, ends.length ? Math.min(...ends) + 1 : undefined);
}

/**
 * The answer as it streams, its ids already numbers. A bracket is held back until it is plainly a mark or plainly not,
 * so nothing half-written ever shows.
 */
export class MarkStream {
  private held = '';
  private out = '';
  constructor(
    private readonly seen: Seen,
    private readonly show: (words: string) => void,
  ) {}

  write(words: string): void {
    this.held += words;
    let open = this.held.lastIndexOf('[');
    if (open > 0 && this.held[open - 1] === '[') open--;
    const waits = open >= 0 && PART_OF_MARK.test(this.held.slice(open)) ? open : this.held.length;
    this.pass(waits);
  }

  private pass(to: number): void {
    // A space before a mark that is still coming is held with it, so the mark sits against its word.
    let end = to;
    while (end > 0 && end < this.held.length && /[ \t]/.test(this.held[end - 1])) end--;
    const ready = this.held.slice(0, end);
    this.held = this.held.slice(end);
    if (!ready) return;
    const words = this.seen.write(ready, this.out.slice(-600));
    this.out += words;
    this.show(words);
  }

  /** The last words out, and all of them back. */
  end(): string {
    this.pass(this.held.length);
    return linkedOnce(this.out);
  }

  /** Thinking aloud before a step: it isn't the answer. Its words back, without their marks. */
  clear(): string {
    const was = this.end().replace(/\[\^\d+\]/g, '');
    this.out = '';
    this.seen.restart();
    return was;
  }
}

/**
 * A link tacked on after its own name ("the Bakery partnership is on hold [[Bakery partnership]]") reads twice: the name
 * in the sentence becomes the link, and the second one goes. A link that is the only mention stays where it is.
 */
export function linkedOnce(text: string): string {
  if (!text.includes('[[')) return text;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(?:\||```)/.test(line)) return line;
      let out = line;
      for (const m of [...line.matchAll(/[ \t]*\[\[([^\]|\n]+)\]\](?=[ \t]*(?:[.,;:!?)]|\[\^|$))/g)].reverse()) {
        const at = m.index!;
        const before = out.slice(0, at);
        const from = Math.max(before.lastIndexOf('. '), before.lastIndexOf('? '), before.lastIndexOf('! '), before.lastIndexOf(': ')) + 1;
        const name = m[1].replace(/\.(?:md|canvas)$/i, '').split('/').pop()!.trim();
        const near = before.slice(from);
        const had = near.toLowerCase().lastIndexOf(name.toLowerCase());
        if (name.length < 3 || had < 0) continue;
        // Already part of a link, or of a longer word: left as it is.
        const start = from + had;
        const stop = start + name.length;
        if (before.slice(0, start).lastIndexOf('[[') > before.slice(0, start).lastIndexOf(']]') || /[\p{L}\p{N}]/u.test(before[start - 1] ?? '') || /[\p{L}\p{N}./]/u.test(before[stop] ?? '')) continue;
        const words = before.slice(start, stop);
        out = `${before.slice(0, start)}[[${words === m[1] ? m[1] : `${m[1]}|${words}`}]]${before.slice(stop)}${out.slice(at + m[0].length)}`;
      }
      return out;
    })
    .join('\n');
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// One Highlights library (3.1 wave D, 9 Dec 2026, item #16): every highlight in the vault in one list, whatever it came
// from: ==marked words== and coloured <mark class="nv-…"> highlights in any note, the highlights kept beside a PDF, a
// book's highlights brought in from an e-reader (src/shared/book-highlights.ts), and words clipped from the web.
// Pure, with no imports, so the main side gathers (src/main/reading.ts) and the window and tests share it.
//
// Colours keep one meaning across the app, so a colour says why it was marked.

export type HighlightKind = 'note' | 'pdf' | 'book' | 'clip';
export const HL_COLOURS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'] as const;
export type HlColour = (typeof HL_COLOURS)[number];

/** What each colour means, everywhere in the app (the Highlights page's filter, the colour menu's hints). */
export const COLOUR_MEANING: Record<HlColour, string> = {
  yellow: 'Key idea',
  green: 'To act on',
  blue: 'Fact or figure',
  pink: 'Question',
  purple: 'Lovely line',
  orange: 'Check this',
};

export const KIND_WORDS: Record<HighlightKind, string> = { note: 'Notes', pdf: 'PDFs', book: 'Books', clip: 'Web clips' };

export interface LibraryHighlight {
  /** Stable for a highlight while its words and place stay the same. */
  key: string;
  kind: HighlightKind;
  text: string;
  colour: HlColour;
  /** The note it sits in (for a PDF, the highlights note beside it). */
  path: string;
  /** Its note's title (a PDF's or a book's name). */
  title: string;
  /** The line it is on, counted from 0 (notes, books and clips). */
  line?: number;
  /** The heading it stands under there. */
  under?: string;
  /** A PDF highlight: the PDF, its page and its id, to open the PDF there. */
  pdf?: string;
  page?: number;
  id?: string;
  /** A book's author, a clip's site. */
  by?: string;
  /** The person's own note on it. */
  note?: string;
  /** Tags of the highlight's line and its note. */
  tags: string[];
  /** When its note last changed (ms). */
  mtime: number;
}

const COLOUR_OPEN = /^<mark class="nv-(yellow|green|blue|pink|purple|orange)">/;

/** Every highlight on one line with its colour (code spans skipped): ==words== is yellow. */
export function lineHighlights(line: string): { text: string; colour: HlColour }[] {
  const out: { text: string; colour: HlColour }[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      const run = /^`+/.exec(line.slice(i))![0];
      const close = line.indexOf(run, i + run.length);
      i = close < 0 ? i + run.length : close + run.length;
      continue;
    }
    if (line.startsWith('==', i) && line[i - 1] !== '=' && line[i + 2] && line[i + 2] !== '=' && !/\s/.test(line[i + 2])) {
      const end = line.indexOf('==', i + 3);
      // Not a highlight when its signs are part of a longer run (===, a rule drawn in a diagram).
      // Nor when drawing signs hold it on either side (|==LANE==|, /==x==\\).
      if (end > 0 && !/\s/.test(line[end - 1]) && line[end + 2] !== '=' && !/[|/\\_~#+]/.test(line[i - 1] ?? '') && !/[|/\\_~#+]/.test(line[end + 2] ?? '')) {
        out.push({ text: line.slice(i + 2, end), colour: 'yellow' });
        i = end + 2;
        continue;
      }
    }
    const open = line[i] === '<' ? COLOUR_OPEN.exec(line.slice(i)) : null;
    if (open) {
      const end = line.indexOf('</mark>', i + open[0].length);
      if (end > 0) {
        out.push({ text: line.slice(i + open[0].length, end), colour: open[1] as HlColour });
        i = end + 7;
        continue;
      }
    }
    i++;
  }
  return out;
}

/** Marked words as they read: a link by its words, no signs, one space between them. */
export const tidy = (s: string) =>
  s
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Words worth listing: at least three letters, and mostly letters and numbers (a run of == in a drawing made of
 *  signs is not a highlight; a price or a date in a sentence is). */
export function wordy(text: string): boolean {
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  const words = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
  const signs = text.replace(/\s/g, '').length;
  return letters >= 3 && words >= signs * 0.7;
}

/** A line drawn rather than written: box-drawing signs, or more signs than letters (an ASCII drawing, a plan, a table
 *  rule). Nothing marked on it counts as a highlight. */
export function drawnLine(line: string): boolean {
  if (/[\u2500-\u257f\u2580-\u259f]/.test(line)) return true;
  // A heading's, quote's, list item's or task's own signs are not drawing (3.1, 10 Dec 2026).
  const solid = line.replace(/^\s*(?:>\s*)*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/, '').replace(/\s/g, '');
  if (!solid) return false;
  const letters = (solid.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (letters < solid.length * 0.5) return true;
  // ASCII box frames (+-- ... --+, single-box | ... | with no interior pipe) and multi-arrow flow diagrams
  // ([Client] ---> Gateway ---> [DB], Client --> Auth Service --> Database). Ordinary Markdown tables and prose stay.
  const trimmed = line.trim();
  if (/^\+[-=]{2,}.*[-=]{2,}\+$/.test(trimmed)) return true;
  if (/^\|[^|]+\|$/.test(trimmed)) return true;
  if (/\[[^\]]+\]\s*(?:<-{1,}|-{1,}>|={2,}>|<={2,}).*(?:<-{1,}|-{1,}>|={2,}>|<={2,})\s*\[[^\]]+\]/.test(trimmed)) return true;
  if (/^(?:\[[^\]]+\]|[\p{L}\p{N}_-]+)(?:\s+(?:<-{2,}|-{2,}>|={2,}>|<={2,})\s+(?:\[[^\]]+\]|[\p{L}\p{N}_ -]{1,30})){2,}$/u.test(trimmed)) return true;
  // Runs of the same sign (||, ~~~~, ___, ###, ===) with few words round them are a drawing too.
  const runs = solid.match(/([|/\\_~=#+^<>*-])\1{2,}|\|[^|\p{L}]*\|/gu) ?? [];
  return runs.join('').length >= solid.length * 0.25;
}

const lineTags = (line: string): string[] => [...line.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu)].map((m) => m[1].toLowerCase()).filter((t) => !/^\d+$/.test(t));

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** The name a highlight's card shows: its note's title, or (when that has hardly any letters, as a title read badly
 *  from a file can) the file's own name, else "Untitled". */
export function cardTitle(title: string, path: string): string {
  const t = title.replace(/^[`"'“‘*_\s]+|[`"'”’*_\s]+$/g, '').trim();
  if ((t.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2) return t;
  const stem = (path.split('/').pop() ?? '').replace(/\.[^.]+$/, '').replace(/ \(highlights\)$/i, '').trim();
  if ((stem.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2) return stem;
  return /[\p{L}\p{N}]/u.test(t) ? t : /[\p{L}\p{N}]/u.test(stem) ? stem : 'Untitled';
}

export interface NoteForIndex {
  path: string;
  title: string;
  text: string;
  mtime: number;
  props?: Record<string, unknown>;
}

const propTags = (props: Record<string, unknown> | undefined): string[] => {
  const t = props?.tags;
  const list = Array.isArray(t) ? t : typeof t === 'string' ? t.split(/[,\s]+/) : [];
  return list.map((x) => String(x).replace(/^#/, '').toLowerCase()).filter(Boolean);
};

/** A note's own highlights: marked words in any note; a book note's highlight lines; a clipped selection as one clip. */
export function noteLibrary(n: NoteForIndex): LibraryHighlight[] {
  const out: LibraryHighlight[] = [];
  const all = propTags(n.props);
  // Ironleaf's own sign for a book's note, not a subject.
  const tags = all.filter((t) => t !== 'book-highlights');
  const isBook = n.props?.['highlights-from'] !== undefined || all.length > tags.length;
  const isClip = typeof n.props?.clipped === 'string' || n.props?.clipped instanceof Date || (typeof n.props?.source === 'string' && /^https?:/i.test(String(n.props.source)) && n.props?.clipped !== undefined);
  const by = isBook ? String(n.props?.author ?? '') : isClip ? String(n.props?.site ?? '') : '';
  n = { ...n, title: cardTitle(n.title, n.path) };
  const lines = n.text.replace(/\r\n?/g, '\n').split('\n');
  // An open code fence: its sign and length (a fence only closes on the same sign, at least as long), '' when none.
  let fence = '';
  let front = lines[0] === '---';
  let inBook = false;
  // Indented code: four spaces (or a tab) in, after a blank line, and not carrying on a list.
  let prevBlank = true;
  let inCode = false;
  let inList = false;
  let math = false;
  let under = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (front) {
      if (i > 0 && (line === '---' || line === '...')) front = false;
      continue;
    }
    // A fence, also inside a quote or a list item.
    const f = /^(?:\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?)(`{3,}|~{3,})(.*)$/.exec(line);
    if (f && (!fence ? !(f[1][0] === '`' && f[2].includes('`')) : f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim())) {
      fence = fence ? '' : f[1];
      prevBlank = false;
      continue;
    }
    if (fence) continue;
    // A $$ maths block (a one-line $$…$$ is skipped on its own, words after it too; only an unpaired $$ opens or
    // closes a block).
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
    if (/^#{1,6}\s/.test(line)) {
      inBook = isBook && /^##\s+Highlights\s*$/i.test(line);
      under = /^#\s/.test(line) ? '' : tidy(line.replace(/^#+\s+/, '').replace(/==|<\/?mark[^>]*>/g, ''));
    }
    // A book's highlight: a top list item carrying a ^bk- id (its colour, when it has one, from its mark).
    if (isBook && inBook && /^[-*]\s/.test(line) && /\^bk-[a-z0-9]+\s*$/.test(line)) {
      const marks = lineHighlights(line);
      const where = /\*\(([^)]*)\)\*/.exec(line)?.[1] ?? '';
      const raw = line.replace(/^[-*]\s+/, '').replace(/\s*\^bk-[a-z0-9]+\s*$/, '').replace(/\s*\*\([^)]*\)\*\s*$/, '');
      const text = tidy(marks.length === 1 && raw.startsWith('<mark') ? marks[0].text : raw.replace(/<\/?mark[^>]*>/g, '').replace(/==/g, ''));
      const next = lines[i + 1] ?? '';
      const note = /^\s+[-*]\s+Note:\s*/.test(next) ? tidy(next.replace(/^\s+[-*]\s+Note:\s*/, '')) : '';
      if (text) out.push({ key: `${n.path}#${/\^(bk-[a-z0-9]+)/.exec(line)![1]}`, kind: 'book', text: text.slice(0, 1200), colour: marks[0]?.colour ?? 'yellow', path: n.path, title: n.title, line: i, by, ...(note ? { note } : {}), ...(where ? { id: where } : {}), tags: [...new Set([...tags, ...lineTags(line)])], mtime: n.mtime });
      continue;
    }
    if (drawnLine(line.replace(/(?<![=\s])==(?!=)|(?<!=)==(?![=\s])|<\/?mark[^>]*>/g, ''))) continue;
    for (const h of lineHighlights(line)) {
      const text = tidy(h.text);
      if (!wordy(text)) continue;
      out.push({ key: `${n.path}:${i}:${hash(text)}`, kind: isClip ? 'clip' : 'note', text: text.slice(0, 1200), colour: h.colour, path: n.path, title: n.title, line: i, ...(under ? { under } : {}), ...(by ? { by } : {}), tags: [...new Set([...tags, ...lineTags(line)])], mtime: n.mtime });
    }
  }
  // A clipped selection with no marks in it: the clip itself is the highlight (its words, before the source line).
  if (isClip && !out.length && n.props?.['clip-kind'] !== 'article') {
    const body = lines.slice(lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0);
    const words = body.filter((l) => l.trim() && !/^Clipped from \[/.test(l) && !/^Taken from \[/.test(l) && !/^\[Open the page\]/.test(l) && !/^!\[/.test(l) && !/^#{1,6}\s/.test(l));
    const text = tidy(words.join(' ').replace(/^>\s?/gm, ''));
    if (text.length >= 12 && text.length <= 1200 && words.length <= 12) {
      const at = lines.findIndex((l) => l === words[0]);
      out.push({ key: `${n.path}:clip`, kind: 'clip', text, colour: 'yellow', path: n.path, title: n.title, line: Math.max(0, at), ...(by ? { by } : {}), tags, mtime: n.mtime });
    }
  }
  return out;
}

export interface PdfForIndex {
  path: string;
  pdf: string;
  title: string;
  mtime: number;
  highlights: { id: string; page: number; colour: string; text: string; note: string }[];
}

/** A PDF's highlights (words only; a clipped picture has no words to list). */
export function pdfLibrary(p: PdfForIndex): LibraryHighlight[] {
  p = { ...p, title: cardTitle(p.title, p.pdf) };
  return p.highlights
    .filter((h) => h.text && h.text.trim().length >= 3)
    .map((h) => ({ key: `${p.pdf}#${h.id}`, kind: 'pdf' as const, text: tidy(h.text).slice(0, 1200), colour: ((HL_COLOURS as readonly string[]).includes(h.colour) ? h.colour : 'yellow') as HlColour, path: p.path, title: p.title, pdf: p.pdf, page: h.page, id: h.id, ...(h.note ? { note: tidy(h.note) } : {}), tags: lineTags(h.note ?? ''), mtime: p.mtime }));
}

export interface LibraryFilter {
  q?: string;
  kinds?: HighlightKind[];
  colours?: HlColour[];
  tag?: string;
}

/** The highlights a filter keeps, newest note first, then in reading order. */
export function filterLibrary(all: readonly LibraryHighlight[], f: LibraryFilter): LibraryHighlight[] {
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return all
    .filter((h) => (!f.kinds?.length || f.kinds.includes(h.kind)) && (!f.colours?.length || f.colours.includes(h.colour)) && (!f.tag || h.tags.includes(f.tag.toLowerCase())))
    .filter((h) => {
      if (!words.length) return true;
      const hay = `${h.text} ${h.title} ${h.by ?? ''} ${h.note ?? ''} ${h.tags.join(' ')}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path) || (a.page ?? 0) - (b.page ?? 0) || (a.line ?? 0) - (b.line ?? 0));
}

/** Counts for the filters: by kind, by colour, and the most used tags. */
export function libraryCounts(all: readonly LibraryHighlight[]): { kinds: Record<HighlightKind, number>; colours: Record<HlColour, number>; tags: { tag: string; n: number }[]; sources: number } {
  const kinds = { note: 0, pdf: 0, book: 0, clip: 0 } as Record<HighlightKind, number>;
  const colours = Object.fromEntries(HL_COLOURS.map((c) => [c, 0])) as Record<HlColour, number>;
  const tags = new Map<string, number>();
  const sources = new Set<string>();
  for (const h of all) {
    kinds[h.kind]++;
    colours[h.colour]++;
    sources.add(h.pdf ?? h.path);
    for (const t of h.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
  }
  return { kinds, colours, tags: [...tags].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag)).slice(0, 24), sources: sources.size };
}

/** A flashcard line for a highlight: the person's question, the highlight as the answer, a link back to its note. */
export function highlightCardLine(question: string, h: Pick<LibraryHighlight, 'text' | 'title' | 'path'>, linkTarget: string): string {
  const q = question.replace(/\s+/g, ' ').replace(/ :: /g, ': ').trim();
  const a = h.text.replace(/\s+/g, ' ').replace(/ :: /g, ': ').trim();
  return `- ${q} :: ${a} ([[${linkTarget}|${h.title.replace(/[|\]]/g, ' ')}]])`;
}

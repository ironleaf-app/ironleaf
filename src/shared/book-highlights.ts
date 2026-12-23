// SPDX-License-Identifier: AGPL-3.0-or-later
// Book highlights in (3.1 wave D, 9 Dec 2026, item #13): an e-reader's highlights and notes become one note per book,
// with one highlight per list item so each can be linked to, turned into a flashcard or brought back on Today.
//
// Read here, with no imports so the window, the main side and the tests share it:
//   - a Kindle's "My Clippings.txt" (highlights, notes and bookmarks, each ending in a row of ten "=" signs);
//   - a Kobo reader's exported annotations, as text or as a web page (Kobo's own export and the common export tools).
//
// Each highlight carries a short id made from its words (^bk-xxxxxxxx), so bringing the same file in again adds only
// the highlights the note does not hold yet, and never touches what the person wrote in the note.

export type BookSource = 'kindle' | 'kobo';

export interface BookHighlight {
  text: string;
  /** The reader's own note on it ('' for none). */
  note: string;
  /** "page 12", "location 170-172", "Chapter 3" ('' when the file doesn't say). */
  where: string;
  /** When it was made (YYYY-MM-DD), when the file says. */
  at: string;
  /** The reader's colour, when the file says (yellow, green, blue, pink, purple, orange). */
  colour?: string;
}

export interface Book {
  title: string;
  author: string;
  highlights: BookHighlight[];
}

export interface BookRead {
  source: BookSource;
  books: Book[];
  /** Bookmarks and empty entries left out. */
  skipped: number;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** "Monday, 3 March 2025 10:15:33" or "Monday, March 3, 2025 10:15:33 AM" as "2025-03-03" ('' when unreadable). */
export function clippingDay(raw: string): string {
  const s = raw.toLowerCase();
  const year = /\b(19|20)\d{2}\b/.exec(s)?.[0];
  const month = MONTHS.findIndex((m) => s.includes(m) || s.includes(`${m.slice(0, 3)} `));
  if (!year || month < 0) {
    const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
    return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : '';
  }
  // The day: a number of one or two digits that isn't part of the time.
  const day = /(?:^|[\s,])(\d{1,2})(?:st|nd|rd|th)?(?=[\s,])/.exec(s.replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' '))?.[1];
  if (!day) return '';
  return `${year}-${String(month + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** An author as a Kindle writes it, made readable: "Ellison, Mara" → "Mara Ellison"; several (split by ";") joined
 *  with "and". */
export function tidyAuthor(raw: string): string {
  const people = raw
    .split(/\s*;\s*/)
    .map((p) => p.replace(/^[`"'“‘\s]+|[`"'”’\s]+$/g, '').trim())
    .filter(Boolean)
    .map((p) => {
      const m = /^([^,]+),\s*([^,]+)$/.exec(p);
      // "Last, First" (not "Smith, Jr." or a list of several).
      return m && !/^(jr|sr|ii|iii|iv|phd|md)\.?$/i.test(m[2].trim()) && m[1].trim().split(/\s+/).length <= 3 && m[2].trim().split(/\s+/).length <= 3 ? `${m[2].trim()} ${m[1].trim()}` : p;
    });
  return people.length > 2 ? `${people.slice(0, -1).join(', ')} and ${people[people.length - 1]}` : people.join(' and ');
}

const tidyTitle = (raw: string): string => {
  const t = raw
    .replace(/^[`"'“‘*_\s]+|[`"'”’*_\s]+$/g, '')
    .replace(/\s*[-–—:]\s*$/, '')
    .trim();
  return /[\p{L}\p{N}]/u.test(t) ? t : '';
};

/** "Book Title (Author Name)" as its title and author: the author is the last bracket (brackets inside it, or in the
 *  title, kept: "Dune (Dune Chronicles, Book 1) (Frank Herbert)"). Without one, "Title - Author" or "Title by Author"
 *  (the last such dash or "by"). Stray marks round the title (a byte-order mark, backticks, quotes) are dropped. */
export function splitTitleLine(line: string): { title: string; author: string } {
  let clean = line.replace(/[\uFEFF\u200B-\u200F\u2060]/g, '').replace(/\s+/g, ' ').trim();
  // Unwrap stray backticks or matching outer quotes around the whole line ("Title (Author)" or `Title (Author)`) so
  // the trailing "(Author)" bracket is still recognised.
  clean = clean.replace(/^`+|`+$/g, '').trim();
  if (/^(?:"[^"]*"|'[^']*'|“[^”]*”|‘[^’]*’)$/.test(clean)) clean = clean.slice(1, -1).trim();
  const whole = (title: string, author: string) => ({ title: tidyTitle(title) || tidyTitle(clean) || 'Untitled', author: tidyAuthor(author) });
  if (clean.endsWith(')')) {
    let depth = 0;
    for (let i = clean.length - 1; i >= 0; i--) {
      if (clean[i] === ')') depth++;
      else if (clean[i] === '(' && --depth === 0) {
        const title = clean.slice(0, i);
        if (tidyTitle(title)) return whole(title, clean.slice(i + 1, -1));
        break;
      }
    }
  }
  const dash = /^(.*\S)\s+[-–—]\s+(\S.*)$/.exec(clean);
  if (dash && tidyTitle(dash[1]) && /\p{L}/u.test(dash[2]) && dash[2].split(/\s+/).length <= 6) return whole(dash[1], dash[2]);
  const by = /^(.*\S)\s+by\s+(\S.*)$/i.exec(clean);
  if (by && tidyTitle(by[1]) && /\p{L}/u.test(by[2]) && by[2].split(/\s+/).length <= 5) return whole(by[1], by[2]);
  return whole(clean, '');
}

/** The numbers in a "location 170-172" or "page 12" bit, for ordering. */
export function placeNumber(where: string): number {
  const n = /(\d+)/.exec(where)?.[1];
  return n ? Number(n) : 0;
}

const stripInvisible = (s: string) => s.replace(/[\uFEFF\u200B-\u200F\u2060]/g, '');

/** Whether a text file is a Kindle's clippings file. */
export function isKindleClippings(text: string): boolean {
  const clean = stripInvisible(text);
  return /^={8,}\s*$/m.test(clean) && /^- (?:Your |La |Ihre |Su |Votre |Il |Uw )?\S+.*\|/m.test(clean);
}

/** A Kindle's "My Clippings.txt": every book with its highlights in reading order, each note tied to the highlight it
 *  sits on (the same end location), bookmarks left out. */
export function readKindleClippings(text: string): BookRead {
  const books = new Map<string, Book>();
  const notes: { key: string; end: number; text: string }[] = [];
  let skipped = 0;
  for (const entry of text.replace(/\r\n?/g, '\n').split(/^={8,}\s*$/m)) {
    const lines = entry.split('\n');
    while (lines.length && !stripInvisible(lines[0]).trim()) lines.shift();
    if (lines.length < 2) continue;
    // Locate the metadata line dynamically so stray BOM/ZWSP/backtick or one-character lines before the title, or
    // wrapped two-line titles, never corrupt the book title or drop the clipping.
    let metaIdx = lines.findIndex((l, i) => i > 0 && /^-\s*\S+.*\|/.test(stripInvisible(l).trim()));
    if (metaIdx < 1) metaIdx = lines.findIndex((l, i) => i > 0 && /^-\s*(?:Your |La |Ihre |Su |Votre |Il |Uw )?\S+/i.test(stripInvisible(l).trim()));
    if (metaIdx < 1) metaIdx = 1;
    const titleLines = lines
      .slice(0, metaIdx)
      .map((l) => stripInvisible(l).trim())
      .filter((l) => /[\p{L}\p{N}]/u.test(l));
    const rawTitle = titleLines.length > 1 && titleLines[0].length <= 1 ? titleLines.slice(1).join(' ') : titleLines.join(' ') || stripInvisible(lines[0]).trim();
    const head = splitTitleLine(rawTitle);
    const meta = stripInvisible(lines[metaIdx]).trim();
    const body = lines.slice(metaIdx + 1).join('\n').trim();
    const kind = /\bhighlight\b|\bmarkierung\b|\bsurlignement\b|\bsubrayado\b/i.test(meta) ? 'highlight' : /\bnote\b|\bnotiz\b|\bnota\b/i.test(meta) ? 'note' : 'other';
    if (kind === 'other' || !body) {
      skipped++;
      continue;
    }
    const parts = meta.replace(/^-\s*/, '').split('|').map((p) => p.trim());
    const page = /\bpage\s+([\d-]+)/i.exec(meta)?.[1];
    const loc = /\b(?:location|loc\.?|position)\s+([\d-]+)/i.exec(meta)?.[1];
    const where = [page ? `page ${page}` : '', loc ? `location ${loc}` : ''].filter(Boolean).join(', ');
    const at = clippingDay(parts.find((p) => /added|hinzugefügt|ajouté|añadido/i.test(p)) ?? '');
    const key = `${head.title}\u0000${head.author}`.toLowerCase();
    const book = books.get(key) ?? { title: head.title, author: head.author, highlights: [] };
    books.set(key, book);
    if (kind === 'note') {
      notes.push({ key, end: placeNumber(loc?.split('-').pop() ?? page ?? ''), text: body.replace(/\s*\n\s*/g, ' ') });
      continue;
    }
    const text1 = body.replace(/\s*\n\s*/g, ' ');
    // A highlight made longer later is written again: the longer one is kept.
    const same = book.highlights.findIndex((h) => h.text.includes(text1) || text1.includes(h.text));
    if (same >= 0) {
      if (text1.length > book.highlights[same].text.length) book.highlights[same] = { ...book.highlights[same], text: text1, where: where || book.highlights[same].where };
      continue;
    }
    book.highlights.push({ text: text1, note: '', where, at });
  }
  for (const n of notes) {
    const book = books.get(n.key);
    if (!book) continue;
    const end = (h: BookHighlight) => placeNumber(/location ([\d-]+)/.exec(h.where)?.[1]?.split('-').pop() ?? /page ([\d-]+)/.exec(h.where)?.[1] ?? '');
    const on = book.highlights.find((h) => end(h) === n.end) ?? book.highlights.find((h) => Math.abs(end(h) - n.end) <= 2);
    if (on) on.note = on.note ? `${on.note} ${n.text}` : n.text;
    else book.highlights.push({ text: n.text, note: '', where: n.end ? `location ${n.end}` : '', at: '' });
  }
  const out = [...books.values()].filter((b) => b.highlights.length);
  for (const b of out) b.highlights.sort((x, y) => placeNumber(x.where.replace(/^page [\d-]+, /, '')) - placeNumber(y.where.replace(/^page [\d-]+, /, '')));
  return { source: 'kindle', books: out, skipped };
}

const decode = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|rdquo|ldquo|mdash|ndash|hellip);/gi, (_m, e: string) => {
      const k = e.toLowerCase();
      if (k[0] === '#') {
        const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
      }
      return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…' } as Record<string, string>)[k] ?? '';
    })
    .replace(/\s+/g, ' ')
    .trim();

const COLOUR_WORDS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange', 'red'];
const colourOf = (s: string): string | undefined => {
  const c = COLOUR_WORDS.find((w) => new RegExp(`\\b${w}\\b`, 'i').test(s));
  return c === 'red' ? 'pink' : c;
};

/** A Kobo export as a web page: the title from its first heading (or <title>), the author from a line that starts
 *  "by" or an element whose class says author, each highlight a blockquote or an element whose class says highlight or
 *  annotation, a note an element whose class says note straight after it. */
export function readKoboHtml(html: string): BookRead {
  const title = decode(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '') || 'Untitled';
  const author = decode(/<[^>]+class="[^"]*author[^"]*"[^>]*>([\s\S]*?)<\/[a-z0-9]+>/i.exec(html)?.[1] ?? /<(?:h2|p)[^>]*>\s*by\s+([\s\S]*?)<\/(?:h2|p)>/i.exec(html)?.[1] ?? '').replace(/^by\s+/i, '');
  const highlights: BookHighlight[] = [];
  let skipped = 0;
  const re = /<(blockquote|div|p|li|span)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let chapter = '';
  for (const m of html.matchAll(/<(h[2-4]|blockquote|div|p|li)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const [, tag, attrs, inner] = m;
    const cls = /class="([^"]*)"/i.exec(attrs)?.[1]?.toLowerCase() ?? '';
    if (/^h[2-4]$/i.test(tag)) {
      const t = decode(inner);
      if (t && !/^by\s/i.test(t)) chapter = t;
      continue;
    }
    if (/\bnote\b|annotation-note|\bcomment\b/.test(cls)) {
      const t = decode(inner).replace(/^note:\s*/i, '');
      if (t && highlights.length) highlights[highlights.length - 1].note = t;
      continue;
    }
    if (tag.toLowerCase() === 'blockquote' || /highlight|annotation|bookmark-text|quote/.test(cls)) {
      if (/<(blockquote|div|p)\b/i.test(inner) && tag.toLowerCase() !== 'blockquote') continue;
      const t = decode(inner);
      if (!t) {
        skipped++;
        continue;
      }
      highlights.push({ text: t, note: '', where: chapter, at: '', ...(colourOf(cls + attrs) ? { colour: colourOf(cls + attrs) } : {}) });
    }
  }
  void re;
  return { source: 'kobo', books: highlights.length ? [{ title, author, highlights }] : [], skipped };
}

/** A Kobo export as text: the title (and author, on a line of its own or "by …") at the top, then highlights split by
 *  blank lines; a line starting "Note:" is the reader's note on the highlight above it, and "Chapter …", "Page …" or
 *  "Location …" lines say where the next one is. */
export function readKoboText(text: string): BookRead {
  const blocks = text
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (!blocks.length) return { source: 'kobo', books: [], skipped: 0 };
  const headLines = blocks.shift()!.split('\n').map((l) => l.trim());
  let { title, author } = splitTitleLine(headLines[0].replace(/^title:\s*/i, ''));
  const by = headLines.slice(1).find((l) => /^(by|author:)\s+/i.test(l));
  if (by) author = by.replace(/^(by|author:)\s+/i, '').trim();
  else if (!author && headLines[1] && headLines[1].split(/\s+/).length <= 5) author = headLines[1];
  // The rest of the first block, after the title lines, may already be a highlight.
  const rest = headLines.slice(1).filter((l) => l !== by && l !== author);
  if (rest.length) blocks.unshift(rest.join('\n'));
  const highlights: BookHighlight[] = [];
  let where = '';
  let skipped = 0;
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    const words: string[] = [];
    let note = '';
    let at = '';
    let colour: string | undefined;
    for (const l of lines) {
      if (/^(chapter|page|location|section)\b/i.test(l) && l.length < 120) where = l.replace(/:$/, '');
      else if (/^(note|annotation|my note)\s*:/i.test(l)) note = l.replace(/^[^:]+:\s*/, '');
      else if (/^(highlighted|created|date|added)\b.*\d{4}/i.test(l)) at = clippingDay(l);
      else if (/^colou?r\s*:/i.test(l)) colour = colourOf(l);
      else if (/^(highlight|text)\s*:/i.test(l)) words.push(l.replace(/^[^:]+:\s*/, ''));
      else if (!/^[-=_*]{3,}$/.test(l)) words.push(l);
    }
    const t = words.join(' ').replace(/^["“]|["”]$/g, '').trim();
    if (!t) {
      if (note && highlights.length) highlights[highlights.length - 1].note = note;
      else skipped++;
      continue;
    }
    highlights.push({ text: t, note, where, at, ...(colour ? { colour } : {}) });
  }
  return { source: 'kobo', books: highlights.length ? [{ title, author, highlights }] : [], skipped };
}

/** Whichever reader a file is from, by its name and words. */
export function readBookFile(name: string, text: string): BookRead {
  if (/\.html?$/i.test(name) || /^\s*<(!doctype|html)/i.test(text)) return readKoboHtml(text);
  if (isKindleClippings(text)) return readKindleClippings(text);
  return readKoboText(text);
}

// ── The note ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A highlight's id, from its words (the same words always give the same id). */
export function bookHighlightId(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim().toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `bk-${h.toString(36).padStart(7, '0').slice(0, 8)}`;
}

/** Every highlight id a note holds already. */
export function bookIdsIn(note: string): Set<string> {
  return new Set([...note.matchAll(/\^(bk-[a-z0-9]{4,10})\b/g)].map((m) => m[1]));
}

const OPEN: Record<string, string> = { green: '<mark class="nv-green">', blue: '<mark class="nv-blue">', pink: '<mark class="nv-pink">', purple: '<mark class="nv-purple">', orange: '<mark class="nv-orange">' };

/** One highlight as its list item (and its note under it). A coloured highlight keeps its colour as a note highlight. */
export function bookHighlightLines(h: BookHighlight): string[] {
  const words = h.text.replace(/\s*\n\s*/g, ' ').trim();
  const body = h.colour && OPEN[h.colour] ? `${OPEN[h.colour]}${words}</mark>` : words;
  const out = [`- ${body}${h.where ? ` *(${h.where})*` : ''} ^${bookHighlightId(h.text)}`];
  if (h.note) out.push(`  - Note: ${h.note.replace(/\s*\n\s*/g, ' ')}`);
  return out;
}

// Quoted unless plain words: a title like 1984, True or null would read back as a number, a yes/no or nothing (3.1,
// 10 Dec 2026: a renamed "1984" note was never found again and the book came in twice).
const yaml = (s: string) => (/^[\w .'-]*$/.test(s) && !/^\s|\s$/.test(s) && s && !/^(?:[-+.\d][\d._ eE+-]*|true|false|yes|no|on|off|y|n|null|~|\.?nan|[-+]?\.?inf)$/i.test(s) ? s : JSON.stringify(s));

/** A new note for a book: its properties, a line on where it came from, and its highlights. */
export function bookNote(book: Book, source: BookSource, today: string): string {
  const days = book.highlights.map((h) => h.at).filter(Boolean).sort();
  const front = ['---', 'type: book', ...(book.author ? [`author: ${yaml(book.author)}`] : []), `highlights-from: ${source === 'kindle' ? 'Kindle' : 'Kobo'}`, `highlights: ${book.highlights.length}`, ...(days.length ? [`last-highlighted: ${days[days.length - 1]}`] : []), `imported: ${today}`, `book: ${yaml(book.title)}`, 'tags: [reading, book-highlights]', '---'];
  const lines = [...front, '', `Highlights from ${source === 'kindle' ? 'a Kindle' : 'a Kobo reader'}${book.author ? `, by ${book.author}` : ''}. Bringing the file in again adds only new ones.`, '', '## Highlights', ''];
  for (const h of book.highlights) lines.push(...bookHighlightLines(h));
  return `${lines.join('\n')}\n`;
}

/** A book note brought up to date: the highlights it does not hold yet go at the end of its Highlights list (or a new
 *  "## Highlights" at the end); everything else stays as the person left it. `added` is how many were new. */
export function mergeBookNote(note: string, book: Book): { text: string; added: number } {
  const have = bookIdsIn(note);
  const fresh = book.highlights.filter((h) => !have.has(bookHighlightId(h.text)));
  if (!fresh.length) return { text: note, added: 0 };
  const add = fresh.flatMap(bookHighlightLines);
  const lines = note.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  const head = lines.findIndex((l) => /^##\s+Highlights\s*$/i.test(l));
  let text: string;
  if (head < 0) text = `${lines.join('\n')}\n\n## Highlights\n\n${add.join('\n')}\n`;
  else {
    // The end of the Highlights section: the next heading of the same or a higher level, or the end.
    let end = lines.findIndex((l, i) => i > head && /^#{1,2}\s/.test(l));
    if (end < 0) end = lines.length;
    // After the section's last list line (its highlights and their notes), so words the person wrote below stay below.
    let last = -1;
    for (let i = head + 1; i < end; i++) if (/^(\s*[-*]\s|\s{2,}\S)/.test(lines[i])) last = i;
    if (last >= 0) end = last + 1;
    else while (end > head + 1 && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, ...add);
    text = `${lines.join('\n')}\n`;
  }
  // The count in the properties follows.
  const total = have.size + fresh.length;
  text = text.replace(/^(---\n[\s\S]*?^highlights:\s*)\d+/m, `$1${total}`);
  return { text, added: fresh.length };
}

/** A book note's file name: the title, safe for a file. */
export function bookFileName(title: string): string {
  const t = title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).replace(/[. ]+$/, '');
  return t || 'Untitled book';
}

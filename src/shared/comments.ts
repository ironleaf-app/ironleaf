// Comments on a passage (3.1 wave A, #3). A note's comments live beside it in the notes folder, in
// .neuralvault/comments/<the note's path>.json, so the Markdown itself stays clean and any other app reads it as it
// was. Each thread holds the words it is about (with a little of the text either side and where they were), so it finds
// its place again after edits made here, in another app, or on another PC; a thread whose words are gone says so.
// "@Name" in a comment names a person; their page lists the comments that name them.

export interface CommentMessage {
  id: string;
  author: string;
  text: string;
  /** ISO time it was written. */
  at: string;
}

export interface CommentAnchor {
  /** The words commented on. */
  quote: string;
  /** Up to 32 characters before and after them, to tell repeats apart. */
  prefix: string;
  suffix: string;
  /** Where the words started when last placed. */
  start: number;
}

export interface CommentThread {
  id: string;
  anchor: CommentAnchor;
  resolved: boolean;
  messages: CommentMessage[];
  /** Written in the margin beside its line (shared/margins.ts): not a comment to answer. */
  margin?: true;
}

export interface NoteComments {
  version: 1;
  threads: CommentThread[];
}

export const EMPTY_COMMENTS: NoteComments = { version: 1, threads: [] };

const CONTEXT = 32;

/** The anchor for the words from `from` to `to`. */
export function anchorFor(text: string, from: number, to: number): CommentAnchor {
  return { quote: text.slice(from, to), prefix: text.slice(Math.max(0, from - CONTEXT), from), suffix: text.slice(to, to + CONTEXT), start: from };
}

/** How many characters two strings share at their ends (b's end against a's end when `fromEnd`). */
function shared(a: string, b: string, fromEnd: boolean): number {
  let n = 0;
  const max = Math.min(a.length, b.length);
  while (n < max && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
}

const normEol = (s: string) => s.replace(/\r\n?/g, '\n');

/** Normalises line endings to LF while recording the index in `text` for every position in the normalised string. */
function mapLf(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    map.push(i);
    if (text[i] === '\r') {
      norm += '\n';
      if (text[i + 1] === '\n') i++;
    } else {
      norm += text[i];
    }
  }
  map.push(text.length);
  return { norm, map };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Where an anchor's words are in the text now, or null when they are gone. Every place the words appear is scored by
 * how much of the text either side still matches and how near it is to where they were; the best wins. Line-ending
 * differences (CRLF vs LF between disk and editor) and pure whitespace reflow never falsely mark words as removed.
 */
export function placeAnchor(text: string, anchor: CommentAnchor): { from: number; to: number } | null {
  if (!anchor.quote) return null;
  if (anchor.start >= 0 && text.slice(anchor.start, anchor.start + anchor.quote.length) === anchor.quote && text.slice(Math.max(0, anchor.start - anchor.prefix.length), anchor.start) === anchor.prefix) {
    return { from: anchor.start, to: anchor.start + anchor.quote.length };
  }
  const pref = normEol(anchor.prefix);
  const suff = normEol(anchor.suffix);
  const scoreAt = (from: number, to: number) => {
    const before = normEol(text.slice(Math.max(0, from - CONTEXT * 2), from)).slice(-CONTEXT);
    const after = normEol(text.slice(to, to + CONTEXT * 2)).slice(0, CONTEXT);
    return shared(before, pref, true) + shared(after, suff, false) - Math.abs(from - anchor.start) / 1000;
  };

  let best: { from: number; to: number; score: number } | null = null;
  for (let at = text.indexOf(anchor.quote); at >= 0; at = text.indexOf(anchor.quote, at + 1)) {
    const to = at + anchor.quote.length;
    const score = scoreAt(at, to);
    if (!best || score > best.score) best = { from: at, to, score };
  }
  if (best) return { from: best.from, to: best.to };

  // Line-ending difference (e.g. a multi-line quote anchored in LF CodeMirror checked against CRLF disk text, or vice versa).
  if (text.includes('\r') || anchor.quote.includes('\r')) {
    const q = normEol(anchor.quote);
    const { norm, map } = mapLf(text);
    for (let at = norm.indexOf(q); at >= 0; at = norm.indexOf(q, at + 1)) {
      const from = map[at];
      const to = map[at + q.length];
      const score = scoreAt(from, to);
      if (!best || score > best.score) best = { from, to, score };
    }
    if (best) return { from: best.from, to: best.to };
  }

  // Whitespace-only reflow (same words with changed line wrap or repeated spaces, never added/deleted words).
  const trimmed = anchor.quote.trim();
  if (trimmed && trimmed.length <= 2000) {
    const tokens = trimmed.split(/\s+/);
    if (tokens.length >= 2 || trimmed.length !== anchor.quote.length) {
      const re = new RegExp(tokens.map(escapeRe).join('\\s+'), 'g');
      for (const m of text.matchAll(re)) {
        const from = m.index!;
        const to = from + m[0].length;
        const score = scoreAt(from, to);
        if (!best || score > best.score) best = { from, to, score };
      }
      if (best) return { from: best.from, to: best.to };
    }
  }

  return null;
}

/** Each thread placed again in the text, its start updated (null place: its words are gone). */
export function placeThreads(text: string, threads: readonly CommentThread[]): { thread: CommentThread; at: { from: number; to: number } | null }[] {
  return threads.map((thread) => {
    const at = placeAnchor(text, thread.anchor);
    return { thread: at ? { ...thread, anchor: anchorFor(text, at.from, at.to) } : thread, at };
  });
}

/**
 * The threads as the Comments panel lists them, in the order their words come in the note. `text` is the note's words
 * as the open editor has them, or undefined while they are not to hand (the editor still opening, the note not read
 * yet): then nothing is called gone, each thread keeps its last place, and the panel looks again when the words come.
 * A thread is gone only when its words are truly missing from the words we have (polish 2, 9 Dec 2026: a panel drawn
 * before its editor said "Words removed" on every thread until the next keystroke).
 */
export function panelThreads(text: string | undefined, threads: readonly CommentThread[]): { thread: CommentThread; at: { from: number; to: number } | null; gone: boolean }[] {
  const rows =
    text === undefined
      ? threads.map((thread) => ({ thread, at: { from: thread.anchor.start, to: thread.anchor.start + thread.anchor.quote.length }, gone: false }))
      : placeThreads(text, threads).map((p) => ({ ...p, gone: !p.at }));
  return rows.sort((a, b) => (a.at?.from ?? Infinity) - (b.at?.from ?? Infinity));
}

/** The "@Name" mentions in a comment: a capitalised name of up to three words, or @[[Full Name]]. */
export function mentionsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/@\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g)) out.add(m[1].trim());
  for (const m of text.replace(/@\[\[[^\]]*\]\]/g, '').matchAll(/(^|[\s(])@([\p{Lu}][\p{L}'’-]*(?:[ \t][\p{Lu}][\p{L}'’-]*){0,2})/gu)) out.add(m[2].trim());
  return [...out];
}

/** Whether a mention names this person (their full name, or their first name alone). */
export function mentionsPerson(text: string, name: string): boolean {
  const want = name.trim().toLowerCase();
  if (!want) return false;
  return mentionsIn(text).some((m) => {
    const got = m.toLowerCase();
    return got === want || want.startsWith(`${got} `) || got.startsWith(`${want} `);
  });
}

/** The sidecar's place for a note, inside the notes folder (null for a path that would step outside it). */
export function commentsFileFor(rel: string): string | null {
  const clean = rel.replace(/\\/g, '/');
  // No empty, "." or ".." part: "./Private notes/x.md" once named a private note's sidecar by another spelling.
  if (!clean || clean.startsWith('/') || clean.split('/').some((p) => p === '..' || p === '.' || p === '')) return null;
  return `.neuralvault/comments/${clean}.json`;
}

/** A sidecar read back, healed: anything unexpected is left out rather than trusted. */
export function readComments(raw: unknown): NoteComments {
  const v = raw as { threads?: unknown } | null;
  if (!v || !Array.isArray(v.threads)) return { version: 1, threads: [] };
  const threads: CommentThread[] = [];
  for (const t of v.threads as Record<string, unknown>[]) {
    const a = (t?.anchor ?? {}) as Record<string, unknown>;
    if (typeof t?.id !== 'string' || typeof a.quote !== 'string' || !Array.isArray(t.messages)) continue;
    const messages = (t.messages as Record<string, unknown>[])
      .filter((m) => typeof m?.id === 'string' && typeof m.text === 'string')
      .map((m) => ({ id: String(m.id), author: typeof m.author === 'string' ? m.author : 'Someone', text: String(m.text), at: typeof m.at === 'string' ? m.at : '' }));
    threads.push({
      id: t.id,
      anchor: { quote: a.quote, prefix: typeof a.prefix === 'string' ? a.prefix : '', suffix: typeof a.suffix === 'string' ? a.suffix : '', start: typeof a.start === 'number' && Number.isFinite(a.start) && a.start >= 0 ? Math.floor(a.start) : 0 },
      resolved: t.resolved === true,
      messages,
      ...(t.margin === true ? { margin: true as const } : {}),
    });
  }
  return { version: 1, threads };
}

/** A comment mentioning someone, as their page lists it. */
export interface CommentMention {
  note: string;
  thread: string;
  quote: string;
  text: string;
  author: string;
  at: string;
  resolved: boolean;
}

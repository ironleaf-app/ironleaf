// A line of a note as somebody without Ironleaf reads it: its words and how they look, each piece knowing where it stands
// in the note, so a word changed on their side can be changed in the same place here. No address, path or hidden word
// comes out of it. Pure, and one pass over the line however long it is.

import { styleAt, smallAt, type TextStyle } from './text-style';

export interface Look {
  bold?: boolean;
  italic?: boolean;
  struck?: boolean;
  code?: boolean;
  /** A highlight: '' for the plain one, else its colour. */
  mark?: string;
  tag?: 'kbd' | 'sub' | 'sup' | 'small';
  style?: TextStyle;
}

export interface Piece {
  text: string;
  /** Where it stands in the note. */
  from: number;
  to: number;
  look: Look;
  /** One thing with its own mark round it (a link, "&amp;"): changed at all, all of it is written again as words. */
  whole?: boolean;
  /** A gap to be filled in, by its id. */
  gap?: string;
  /** A picture among the notes: what was written for it, and the words that say what it is. */
  picture?: { target: string; words: string };
  /** A new line inside a cell. */
  turn?: boolean;
}

export interface PieceOpts {
  /** Gaps in this stretch, in order. */
  gaps?: readonly { id: string; from: number; to: number }[];
  /** Words hidden in the note (%%like this%%), in order. */
  hidden?: readonly (readonly [number, number])[];
  /** Whether a link goes to a private note. */
  isPrivate?(target: string): boolean;
}

/** What stands where a link to a private note or a secret was. */
export const KEPT_BACK = '(private)';

const PICTURE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const WIKI = /!?\[\[([^[\]\n]{1,600})\]\]/y;
const LINK = /!?\[((?:[^[\]\n]|\[[^[\]\n]{0,300}\](?:\([^()\n]{0,1000}\))?){0,600})\]\(\s{0,4}(<[^<>\n]{0,1500}>|[^()\s]{0,1500}(?:\([^()\s]{0,300}\)[^()\s]{0,300}){0,3})(?:\s{1,4}"[^"\n]{0,300}")?\s{0,4}\)/y;
const ENTITY = /&(?:amp|lt|gt|quot|#39|nbsp);/y;
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' };
const FOOT = /\[\^([^\]\s]{1,40})\]/y;
const TURN = /<br\s?\/?>/iy;

const decoded = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The words of a [[link]]: the ones given it, else the note's own name without where it is kept. */
export function wikiWords(inner: string): { target: string; words: string } {
  const bar = inner.indexOf('|');
  const target = (bar < 0 ? inner : inner.slice(0, bar)).trim().replace(/\\$/, '');
  const alias = bar < 0 ? '' : inner.slice(bar + 1).trim();
  const hash = target.indexOf('#');
  const file = hash < 0 ? target : target.slice(0, hash);
  const base = file.split(/[\\/]/).pop()!.replace(/\.md$/i, '').trim();
  return { target: file.trim(), words: alias || base || target.slice(hash + 1).replace(/^\^.*/, '').trim() };
}

/** What a picture's words say it is: "The front in March|caption|center|320" is "The front in March". */
const pictureWords = (written: string): string => written.split('|')[0].trim();

const isSpace = (c: string | undefined): boolean => c === undefined || /\s/.test(c);
const isPoint = (c: string | undefined): boolean => c !== undefined && /[\p{P}\p{S}]/u.test(c);

/** The words from `from` to `to`, which must stand on one line. */
export function piecesOf(text: string, from: number, to: number, o: PieceOpts = {}): Piece[] {
  const s = text.slice(from, to);
  const n = s.length;
  /** Marks that are never words. */
  const skip = new Uint8Array(n);
  const own = new Map<number, { end: number; piece: Omit<Piece, 'from' | 'to' | 'look'> }>();
  const opens = new Map<number, Look[]>();
  const shuts = new Map<number, number>();
  const wear = (a: number, b: number, look: Look): void => {
    if (a >= b) return;
    opens.set(a, [...(opens.get(a) ?? []), look]);
    shuts.set(b, (shuts.get(b) ?? 0) + 1);
    ends.push({ at: b, look });
  };
  const ends: { at: number; look: Look }[] = [];
  const drop = (a: number, b: number): void => void skip.fill(1, a, b);
  const isPrivate = o.isPrivate ?? (() => false);

  // Where each run of backticks is, so finding the one that shuts another never reads the line twice.
  const ticks = new Map<number, number[]>();
  for (let i = s.indexOf('`'); i >= 0; i = s.indexOf('`', i)) {
    let e = i;
    while (s[e] === '`') e++;
    ticks.set(e - i, [...(ticks.get(e - i) ?? []), i]);
    i = e;
  }
  let gap = 0;
  let hide = 0;
  const gaps = o.gaps ?? [];
  const hidden = o.hidden ?? [];
  const waiting = new Map<string, number>();

  for (let i = 0; i < n; ) {
    while (hide < hidden.length && hidden[hide][1] <= from + i) hide++;
    if (hide < hidden.length && hidden[hide][0] <= from + i) {
      const end = Math.min(n, hidden[hide][1] - from);
      drop(i, end);
      i = end;
      continue;
    }
    while (gap < gaps.length && gaps[gap].from < from + i) gap++;
    if (gap < gaps.length && gaps[gap].from === from + i && gaps[gap].to > gaps[gap].from) {
      const end = gaps[gap].to - from;
      own.set(i, { end, piece: { text: '', gap: gaps[gap].id } });
      i = end;
      continue;
    }
    if (skip[i]) {
      i++;
      continue;
    }
    const c = s[i];
    if (c === '\\' && /[!-/:-@[-`{-~]/.test(s[i + 1] ?? '')) {
      skip[i] = 1;
      i += 2;
      continue;
    }
    if (c === '`') {
      let e = i;
      while (s[e] === '`') e++;
      const same = ticks.get(e - i)!;
      while (same.length && same[0] <= i) same.shift();
      if (same.length) {
        const end = same[0];
        const pad = s[e] === ' ' && s[end - 1] === ' ' && end - e > 2 ? 1 : 0;
        drop(i, e + pad);
        drop(end - pad, end + e - i);
        wear(e, end, { code: true });
        i = end + e - i;
      } else i = e;
      continue;
    }
    if (c === '[' || (c === '!' && s[i + 1] === '[')) {
      WIKI.lastIndex = LINK.lastIndex = FOOT.lastIndex = i;
      const wiki = WIKI.exec(s);
      if (wiki) {
        const { target, words } = wikiWords(wiki[1]);
        const end = i + wiki[0].length;
        const shown = c === '!';
        if (isPrivate(target)) own.set(i, { end, piece: { text: shown ? '' : KEPT_BACK, whole: true } });
        else if (shown && PICTURE.test(target)) own.set(i, { end, piece: { text: '', whole: true, picture: { target, words: pictureWords(wiki[1].includes('|') ? wiki[1].slice(wiki[1].indexOf('|') + 1) : '') } } });
        else own.set(i, { end, piece: { text: shown ? '' : words, whole: true } });
        i = end;
        continue;
      }
      const link = LINK.exec(s);
      if (link) {
        const target = decoded(link[2].replace(/^<|>$/g, '').trim());
        const end = i + link[0].length;
        if (c === '!') own.set(i, { end, piece: isPrivate(target) || /^secret:/i.test(target) ? { text: '', whole: true } : { text: '', whole: true, picture: { target, words: pictureWords(link[1]) } } });
        else if (/^secret:/i.test(target) || isPrivate(target)) own.set(i, { end, piece: { text: KEPT_BACK, whole: true } });
        else {
          // The words of a link stay, and can be changed; where it goes doesn't travel.
          drop(i, i + 1);
          drop(i + 1 + link[1].length, end);
          i++;
          continue;
        }
        i = end;
        continue;
      }
      const foot = FOOT.exec(s);
      if (foot) {
        own.set(i, { end: i + foot[0].length, piece: { text: foot[1], whole: true } });
        wear(i, i + foot[0].length, { tag: 'sup' });
        i += foot[0].length;
        continue;
      }
      i++;
      continue;
    }
    if (c === '&') {
      ENTITY.lastIndex = i;
      const m = ENTITY.exec(s);
      if (m) own.set(i, { end: i + m[0].length, piece: { text: ENTITIES[m[0]], whole: true } });
      i += m ? m[0].length : 1;
      continue;
    }
    if (c === '<') {
      TURN.lastIndex = i;
      const turn = TURN.exec(s);
      if (turn) {
        own.set(i, { end: i + turn[0].length, piece: { text: '\n', whole: true, turn: true } });
        i += turn[0].length;
        continue;
      }
      const look = styleAt(s, i);
      const small = look ? null : smallAt(s, i);
      const at = look ? { ...look, look: { style: look.style } as Look } : small ? { ...small, look: (small.tag === 'mark' ? { mark: small.fill ?? '' } : { tag: small.tag }) as Look } : null;
      if (at) {
        drop(i, at.innerFrom);
        drop(at.innerTo, at.to);
        wear(at.innerFrom, at.innerTo, at.look);
        i = at.innerFrom;
      } else i++;
      continue;
    }
    if (c === '*' || c === '_' || ((c === '~' || c === '=') && s[i + 1] === c)) {
      let e = i;
      while (s[e] === c) e++;
      const size = e - i;
      const before = s[i - 1];
      const after = s[e];
      const left = !isSpace(after) && (!isPoint(after) || isSpace(before) || isPoint(before));
      const right = !isSpace(before) && (!isPoint(before) || isSpace(after) || isPoint(after));
      const inWord = c === '_' && left && right;
      const key = `${c}${size}`;
      const open = waiting.get(key);
      const known = size <= 3 && ((c !== '~' && c !== '=') || size === 2);
      if (known && !inWord && right && open !== undefined && open + size < i) {
        drop(open, open + size);
        drop(i, e);
        wear(open + size, i, c === '~' ? { struck: true } : c === '=' ? { mark: '' } : { ...(size > 1 ? { bold: true } : {}), ...(size !== 2 ? { italic: true } : {}) });
        waiting.delete(key);
      } else if (known && !inWord && left) waiting.set(key, i);
      i = e;
      continue;
    }
    i++;
  }

  // Told out in order, a new piece wherever the look changes.
  ends.sort((a, b) => a.at - b.at);
  const out: Piece[] = [];
  let worn: Look[] = [];
  let look: Look = {};
  let run = -1;
  let next = 0;
  const shut = (at: number): void => {
    if (run >= 0 && at > run) out.push({ text: s.slice(run, at), from: from + run, to: from + at, look });
    run = -1;
  };
  for (let i = 0; i <= n; ) {
    const changes = opens.has(i) || shuts.has(i);
    if (changes) {
      shut(i);
      for (; next < ends.length && ends[next].at <= i; next++) worn = worn.filter((l) => l !== ends[next].look);
      worn.push(...(opens.get(i) ?? []));
      look = Object.assign({}, ...worn.slice(-40)) as Look;
      const styles = worn.filter((l) => l.style);
      if (styles.length > 1) look.style = Object.assign({}, ...styles.map((l) => l.style)) as TextStyle;
    }
    if (i === n) break;
    const mine = own.get(i);
    if (mine) {
      shut(i);
      if (mine.piece.text || mine.piece.gap || mine.piece.picture) out.push({ ...mine.piece, from: from + i, to: from + mine.end, look });
      i = mine.end;
      continue;
    }
    if (skip[i]) shut(i);
    else if (run < 0) run = i;
    i++;
  }
  shut(n);
  return out;
}

/** What stands for a gap in a line's plain words. */
export const GAP = '\ufffc';

/** The words of a line as they read, a gap or a picture as one letter of its own. */
export const plainOf = (pieces: readonly Piece[]): string => pieces.map((p) => (p.gap || p.picture ? GAP : p.text)).join('');

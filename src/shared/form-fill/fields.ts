// The boxes of a PDF form, each with the words that say what it is for, and the ones that are never filled for somebody: a
// signature and its date, a box to tick, anything of a card, a bank or a password, and what is for the office. Pure;
// tests/find-more.test.mjs.

/** A box as the PDF has it. Places are the PDF's own: up is more. */
export interface Widget {
  id: string;
  fieldName?: string;
  fieldType?: string;
  fieldValue?: unknown;
  alternativeText?: string;
  readOnly?: boolean;
  hidden?: boolean;
  password?: boolean;
  multiLine?: boolean;
  maxLen?: number;
  options?: { exportValue: string; displayValue: string }[];
  rect: readonly number[];
}
export interface Run { str: string; x: number; y: number; w: number; h: number }
export type LeftIs = 'sign' | 'tick' | 'secret' | 'office';
export interface FormBox {
  key: string;
  /** Every place the PDF shows it. */
  ids: string[];
  page: number;
  label: string;
  /** The heading over it. */
  under: string;
  value: string;
  long?: true;
  most?: number;
  options?: { is: string; says: string }[];
  /** Why it is left to the person. */
  left?: LeftIs;
}

export const SECRET = /\b(?:card\s*(?:number|no|holder)|name on card|credit card|debit card|cvv|cvc|csc|bsb|account\s*(?:number|no|name)|iban|swift|bic|bank(?:ing)?|pin|pass\s?(?:word|code|phrase)|tfn|tax file|medicare|expiry date)\b/i;
const SIGN = /\b(?:sign(?:ature|ed|here)?|initials?|witness(?:ed)?)\b/i;
const OFFICE = /\b(?:office|staff|internal|official) use\b/i;
const HEAD_MARK = /^(?:(?:section|part)\s+\w{1,3}\b|[A-Z\d]{1,2}[.):])\s*/;

interface Piece { str: string; x: number; end: number; y: number; h: number }
/** The page's words in lines from the top, each line in the pieces a gap or a column leaves. */
export function piecesOf(runs: readonly Run[]): Piece[][] {
  const lines: Run[][] = [];
  for (const r of runs.filter((x) => x.str.trim()).toSorted((a, b) => b.y - a.y || a.x - b.x)) {
    const at = lines.find((l) => Math.abs(l[0].y - r.y) <= Math.max(2, Math.min(l[0].h, r.h) * 0.45));
    if (at) at.push(r); else lines.push([r]);
  }
  return lines.map((l) => l.toSorted((a, b) => a.x - b.x).reduce<Piece[]>((out, r) => {
    const was = out.at(-1);
    if (was && r.x - was.end < Math.max(4, r.h * 1.2)) { was.str = `${was.str}${r.x - was.end > r.h * 0.15 && !/\s$/.test(was.str) ? ' ' : ''}${r.str}`; was.end = r.x + r.w; was.h = Math.max(was.h, r.h); } else out.push({ str: r.str, x: r.x, end: r.x + r.w, y: r.y, h: r.h });
    return out;
  }, []));
}
/** What a box is called, without the marks round it. */
export const cleanLabel = (s: string): string => s.replace(/[_.…]{3,}.*$/u, '').replace(/\s*\((?:required|mandatory|optional|if applicable|please print|print)\)/gi, '').replace(/^\s*(?:\d{1,2}[.)]|[•·*▪□☐])\s*/u, '').replace(/[\s:*?]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 120);
/** A box's own name in the file, when nothing on the page says what it is: "txtPostalAddress1" is "Postal address". */
function namedInside(name = ''): string {
  const words = (name.split('.').pop() ?? '').replace(/\[\d+\]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b(?:txt|fld|text|field|textfield|undefined|untitled|box|input|form)\b/gi, ' ').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  return words.length > 2 ? words.replace(/^./, (c) => c.toUpperCase()) : '';
}

export function boxesOf(page: number, widgets: readonly Widget[], runs: readonly Run[]): FormBox[] {
  const lines = piecesOf(runs);
  const pieces = lines.flat();
  const shown = widgets.filter((w) => w.fieldType && !w.hidden && w.rect.length === 4 && Math.abs(w.rect[2] - w.rect[0]) > 4);
  const mid = (w: Widget): number => (w.rect[1] + w.rect[3]) / 2;
  const height = pieces.map((p) => p.h).toSorted((a, b) => a - b)[Math.floor(pieces.length / 2)] ?? 10;
  const onLine = (p: Piece): boolean => shown.some((w) => p.y >= w.rect[1] - p.h * 0.6 && p.y <= w.rect[3]);

  /** The words nearest on its left, with no other box between; else those over it. */
  const labelOf = (w: Widget): string => {
    const own = cleanLabel(w.alternativeText ?? '');
    if (/\p{L}{2}/u.test(own) && !/^(?:text|field|box|undefined)\s*\d*$/i.test(own)) return own;
    const [x1, y1, x2, y2] = w.rect;
    const left = pieces.filter((p) => p.end <= x1 + 6 && p.y + p.h * 0.35 >= y1 - 1 && p.y <= y2 && !shown.some((o) => o !== w && Math.abs(mid(o) - mid(w)) < 8 && o.rect[0] >= p.end - 6 && o.rect[2] <= x1 + 2)).toSorted((a, b) => b.end - a.end)[0];
    const over = pieces.filter((p) => p.y >= y2 - 2 && p.y - y2 < Math.max(20, p.h * 1.8) && p.x < x2 && p.end > x1 - 4).toSorted((a, b) => a.y - b.y || Math.abs(a.x - x1) - Math.abs(b.x - x1))[0];
    const near = left && x1 - left.end < 90 ? left : over ?? (left && x1 - left.end < 260 ? left : undefined);
    return cleanLabel(near?.str ?? '') || namedInside(w.fieldName);
  };
  /** The heading it stands under: a short line with no box on it, larger than the rest, numbered, or all in capitals. */
  const headOf = (w: Widget): string => {
    for (const l of lines.filter((x) => x[0].y > w.rect[3] - 2).toReversed()) {
      const said = l.map((p) => p.str).join(' ').trim();
      if (l.some(onLine) || said.split(/\s+/).length > 9 || /[.:?]$/.test(said) || !/\p{L}{3}/u.test(said)) continue;
      if (l[0].h > height * 1.12 || HEAD_MARK.test(said) || (!/\p{Ll}/u.test(said) && said.length > 5) || OFFICE.test(said)) return said.replace(HEAD_MARK, '').trim();
    }
    return '';
  };

  const out: FormBox[] = [];
  const signs = shown.filter((w) => w.fieldType === 'Sig' || SIGN.test(labelOf(w)));
  const saidSign = pieces.filter((p) => /\bsign(?:ature|ed)\b/i.test(p.str));
  for (const w of shown.toSorted((a, b) => b.rect[3] - a.rect[3] > 6 ? 1 : a.rect[3] - b.rect[3] > 6 ? -1 : a.rect[0] - b.rect[0])) {
    const had = w.fieldName ? out.find((b) => b.key === w.fieldName) : undefined;
    if (had) { had.ids.push(w.id); continue; }
    const label = labelOf(w);
    const under = headOf(w);
    const beside = (y: number): boolean => Math.abs(y - mid(w)) < 34;
    const left: LeftIs | undefined = w.fieldType === 'Sig' || SIGN.test(label) || (/^date(?: signed)?$/i.test(label) && (signs.some((s) => beside(mid(s))) || saidSign.some((p) => beside(p.y)))) ? 'sign'
      : w.password || SECRET.test(label) || (SECRET.test(under) && /\b(?:name|number|no|expiry|date|holder)\b/i.test(label)) ? 'secret'
      : OFFICE.test(`${under} ${label}`) ? 'office'
      : w.fieldType === 'Btn' ? 'tick' : undefined;
    // Set by the form itself, and nobody's to write in.
    if (w.readOnly && !left) continue;
    const value = typeof w.fieldValue === 'string' ? w.fieldValue : Array.isArray(w.fieldValue) ? w.fieldValue.join(', ') : '';
    out.push({ key: w.fieldName || w.id, ids: [w.id], page, label, under, value, ...(w.multiLine && { long: true as const }), ...(w.maxLen && { most: w.maxLen }), ...(w.fieldType === 'Ch' && { options: (w.options ?? []).filter((o) => o.displayValue.trim()).map((o) => ({ is: o.exportValue, says: o.displayValue })) }), ...(left && { left }) });
  }
  return out;
}

/** What a page with no boxes asks: "Name: ____", or a name with a colon and nothing after it. */
export function asksOnPage(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const parts = /[_.…]{4,}/u.test(line) ? line.split(/[_.…]{4,}/u) : line.split(/(?<=:)\s{2,}/);
    for (const p of parts) {
      const s = p.trim();
      const blank = /[_.…]{4,}/u.test(line) || /:$/.test(s);
      const label = cleanLabel(s);
      if (blank && /\p{L}{2}/u.test(label) && label.split(/\s+/).length <= 7 && !out.includes(label)) out.push(label);
    }
  }
  return out;
}

/** "the signature, three boxes to tick and a bank number". */
export function leftWords(boxes: readonly FormBox[], count: (n: number) => string, join: (l: string[]) => string): string {
  const n = (is: LeftIs) => boxes.filter((b) => b.left === is).length;
  return join([
    ...(n('sign') ? ['the signature'] : []),
    ...(n('tick') ? [n('tick') === 1 ? 'a box to tick' : `${count(n('tick'))} boxes to tick`] : []),
    ...(n('secret') ? ['anything of a card, a bank or a password'] : []),
    ...(n('office') ? ['what is for the office'] : []),
  ]);
}

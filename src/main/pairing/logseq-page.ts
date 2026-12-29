// One Logseq page, from the file as Logseq writes it to a note. A page there is all bullets: a table, a quote, a picture or
// a heading is a bullet too, with its settings on the lines under it. Here the outline stays an outline, and what
// isn't an outline stands on the page by itself, so it is drawn as the table, quote, picture or heading it is.

import { mediaOf } from '../../shared/media-embed';
import { minutesText } from '../../shared/task-plan';

export interface LsBlock {
  depth: number;
  lines: string[];
  props: [string, string][];
  id?: string;
  /** One of a numbered list. */
  numbered?: boolean;
  /** Plain Markdown outside the bullets, kept as it is written. */
  plain?: boolean;
  /** "SCHEDULED" and "DEADLINE" under it. */
  planned?: LsDay;
  due?: LsDay;
  /** Minutes from its time tracking. */
  spent?: number;
}
export interface LsDay {
  day: string;
  time?: string;
  /** "every week when done". */
  repeat?: string;
}

/** "key:: value", the way Logseq needs it: a space after the colons, or nothing. */
const PROP = /^([\p{L}][\p{L}\p{N}_./-]*)::(?:[ \t]+(.*))?$/u;
/** What Logseq keeps for itself on a bullet: how it was folded, coloured or reviewed. */
const ITS_OWN = /^(collapsed|heading|background-color|query-.*|logseq\..*|card-.*|ls-type|hl-.*|created-at|updated-at|template-including-parent|id)$/i;
const FENCE = /^\s*(`{3,}|~{3,})/;
const ORG_FROM = /^\s*#\+BEGIN_(\w+)[ \t]*(.*)$/i;
const orgTo = (kind: string) => new RegExp(`^\\s*#\\+END_${kind}\\s*$`, 'i');
const UNITS: Record<string, string> = { h: 'hour', d: 'day', w: 'week', m: 'month', y: 'year' };

/** Where a code or #+BEGIN part that starts at `at` ends, or -1 when it never does. */
function endOf(lines: string[], at: number): number {
  const line = lines[at].replace(/^[\t ]*- /, '');
  const fence = FENCE.exec(line);
  const org = ORG_FROM.exec(line);
  if (!fence && !org) return -1;
  const done = fence ? new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`) : orgTo(org![1]);
  for (let i = at + 1; i < lines.length; i++) if (done.test(lines[i])) return i;
  return -1;
}

const DAY = /[ \t]*\b(SCHEDULED|DEADLINE):[ \t]*<(\d{4}-\d{2}-\d{2})([^>\n]*)>/g;
/** The days written in a line, taken out of it. */
function takeDays(line: string, b: LsBlock): string {
  return line.replace(DAY, (_, kind: string, day: string, more: string) => {
    const time = /(?:^|\s)(\d{1,2}):(\d{2})(?!\d)/.exec(more);
    const again = /(\.\+|\+\+|\+)(\d+)([hdwmy])/.exec(more);
    const n = Number(again?.[2]);
    const unit = again && n > 0 ? UNITS[again[3]] : '';
    const said: LsDay = { day, ...(time ? { time: `${time[1].padStart(2, '0')}:${time[2]}` } : {}), ...(unit ? { repeat: `every ${n === 1 ? unit : `${n} ${unit}s`}${again![1] === '.+' ? ' when done' : ''}` } : {}) };
    if (kind === 'DEADLINE') b.due ??= said;
    else b.planned ??= said;
    return '';
  });
}

/** A page's text as its properties and its blocks. */
export function parseLogseq(text: string): { props: [string, string][]; blocks: LsBlock[] } {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const props: [string, string][] = [];
  const blocks: LsBlock[] = [];
  let i = 0;
  // Page properties: "key:: value" lines before anything else.
  for (; i < lines.length && (!lines[i].trim() || PROP.test(lines[i].trim())); i++) {
    const m = PROP.exec(lines[i].trim());
    if (m) props.push([m[1], m[2] ?? '']);
  }
  let cur: LsBlock | null = null;
  let lead = '';
  /** A code or #+BEGIN part runs to here: nothing in it is a bullet, a property or a day. */
  let whole = -1;
  let clock = false;
  let blank = false;
  /** A line under a bullet, without the bullet's own indent; what is indented further keeps it. */
  const under = (raw: string) => (raw.startsWith(lead) ? raw.slice(lead.length) : raw.replace(/^[\t ]+/, '')).replace(/^(?: {1,2}|\t)/, '');
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (i <= whole) {
      cur!.lines.push(cur!.plain ? raw : under(raw));
      continue;
    }
    const bullet = /^([\t ]*)-(?:[ \t]+(.*))?$/.exec(raw);
    if (bullet) {
      lead = bullet[1];
      cur = { depth: Math.floor(lead.replace(/\t/g, '  ').length / 2), lines: [], props: [] };
      blocks.push(cur);
      clock = blank = false;
      whole = endOf(lines, i);
      const m = whole < 0 ? PROP.exec((bullet[2] ?? '').trim()) : null;
      if (m) keepProp(cur, m[1], m[2] ?? '');
      else cur.lines.push(whole < 0 ? takeDays(bullet[2] ?? '', cur) : (bullet[2] ?? ''));
      continue;
    }
    const inside = !!cur && !cur.plain && raw.trim() && raw.startsWith(lead) && /^[\t ]/.test(raw.slice(lead.length));
    // Words with no bullet and no indent, after a gap, are plain Markdown somebody put in the folder.
    if (!cur || (!cur.plain && !inside && raw.trim() && blank)) {
      if (!raw.trim()) continue;
      cur = { depth: 0, lines: [], props: [], plain: true };
      lead = '';
      blocks.push(cur);
    }
    blank = !raw.trim();
    whole = endOf(lines, i);
    if (cur.plain) {
      cur.lines.push(raw);
      continue;
    }
    if (whole >= 0) {
      cur.lines.push(under(raw));
      continue;
    }
    const t = raw.trim();
    if (/^:LOGBOOK:$/i.test(t)) clock = true;
    if (clock) {
      const m = /=>\s*(\d+):(\d{2}):(\d{2})/.exec(t);
      if (m) cur.spent = (cur.spent ?? 0) + Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60;
      if (/^:END:$/i.test(t)) clock = false;
      continue;
    }
    const m = PROP.exec(t);
    if (m) {
      keepProp(cur, m[1], m[2] ?? '');
      continue;
    }
    const left = takeDays(under(raw), cur);
    if (left.trim() || !raw.trim()) cur.lines.push(left);
  }
  for (const b of blocks) while (b.lines.length && !b.lines[b.lines.length - 1].trim()) b.lines.pop();
  // The first block holding only properties is the page's properties.
  if (!props.length && blocks[0] && !blocks[0].lines.length && blocks[0].props.length) props.push(...blocks.shift()!.props);
  return { props, blocks };
}

function keepProp(b: LsBlock, key: string, value: string): void {
  if (/^id$/i.test(key)) b.id = value.trim();
  else if (/^logseq\.order-list-type$/i.test(key)) b.numbered = value.trim() === 'number';
  // A heading set from the menu is a level, or "true" for one that follows its depth.
  else if (/^heading$/i.test(key) && b.lines[0] && !/^#{1,6} /.test(b.lines[0])) b.lines[0] = `${'#'.repeat(Math.min(6, Number(value) || b.depth + 2))} ${b.lines[0]}`;
  else b.props.push([key, value]);
}

// ── Written as a note ───────────────────────────────────────────────────────────────────────────────────────────────

export interface PageHelp {
  /** A line's words with its links, pictures and macros made into the note's own. */
  words(line: string): string;
  /** The day's note, as a link. */
  dayLink(day: string): string;
  /** The mark a block carries when something points at it ("" when nothing does). */
  mark(b: LsBlock): string;
  /** Something draws this block in another place, so it stays one piece. */
  drawnElsewhere(b: LsBlock): boolean;
  /** A picture made from a marked part of a PDF. */
  area(b: LsBlock): string | null;
}

const TASK = /^(TODO|DOING|NOW|LATER|WAITING|WAIT|IN-PROGRESS|DONE|CANCELED|CANCELLED)(?:\s+|$)/;
const RANK: Record<string, string> = { A: '⏫', B: '🔼', C: '🔽' };
const BOX: Record<string, string> = { DOING: '/', NOW: '/', 'IN-PROGRESS': '/', DONE: 'x', CANCELED: '-', CANCELLED: '-' };

/** A bullet's first line, with its task word, rank, days, repeat and time as Ironleaf writes them. */
function firstLine(b: LsBlock, help: PageHelp): string {
  const said = b.lines[0] ?? '';
  const m = TASK.exec(said);
  if (!m) {
    const at = (d: LsDay, how: string) => ` (${how} ${help.dayLink(d.day)}${d.time ? ` at ${d.time}` : ''}${d.repeat ? `, ${d.repeat}` : ''})`;
    return `${help.words(said)}${b.planned ? at(b.planned, 'planned for') : ''}${b.due ? at(b.due, 'due') : ''}`;
  }
  const mark = BOX[m[1]] ?? ' ';
  const rest = said.slice(m[0].length);
  const rank = /^\[#([ABC])\]\s*/.exec(rest);
  const words = help.words(rank ? rest.slice(rank[0].length) : rest).replace(/^#{1,6} /, '');
  const open = mark !== 'x' && mark !== '-';
  // A plan with a time and no other day is an appointment: that day and time are when it is due.
  const due = b.due ?? (b.planned?.time ? b.planned : undefined);
  const planned = b.planned && b.planned !== due ? b.planned : undefined;
  const again = b.due?.repeat ?? b.planned?.repeat;
  const hourly = again?.includes('hour');
  const parts = [
    words,
    m[1].startsWith('WAIT') ? '#waiting' : '',
    planned?.time ? `(from ${planned.time})` : '',
    hourly ? `(${again})` : '',
    rank ? RANK[rank[1]] : '',
    again && !hourly && open ? `🔁 ${again}` : '',
    planned ? `⏳ ${planned.day}` : '',
    due ? `📅 ${due.day}${due.time ? ` ${due.time}` : ''}` : '',
    b.spent && b.spent >= 1 ? `[spent:: ${minutesText(b.spent)}]` : '',
  ];
  return `[${mark}] ${parts.filter(Boolean).join(' ')}`;
}

type Piece = { kind: 'words' | 'alone'; lines: string[] };
const CALLOUT: Record<string, string> = { note: 'note', tip: 'tip', important: 'tip', caution: 'warning', warning: 'warning', pinned: 'info' };

/** A block's lines in pieces: words, and what stands by itself (code, a table, a quote, a box). */
function pieces(lines: string[], help: PageHelp): Piece[] {
  const out: Piece[] = [];
  const words = (l: string) => {
    const last = out[out.length - 1];
    if (last?.kind === 'words') last.lines.push(l);
    else out.push({ kind: 'words', lines: [l] });
  };
  for (let i = 0; i < lines.length; i++) {
    const end = endOf(lines, i);
    const org = end > 0 ? ORG_FROM.exec(lines[i]) : null;
    if (org) {
      const kind = org[1].toLowerCase();
      const inner = lines.slice(i + 1, end);
      const quoted = (ls: string[]) => ls.map((l) => (l.trim() ? `> ${help.words(l)}` : '>'));
      if (CALLOUT[kind]) out.push({ kind: 'alone', lines: [`> [!${CALLOUT[kind]}]`, ...quoted(inner)] });
      else if (kind === 'quote' || kind === 'verse') out.push({ kind: 'alone', lines: quoted(inner) });
      else if (kind === 'center') inner.forEach((l) => words(help.words(l)));
      else out.push({ kind: 'alone', lines: [`\`\`\`${kind === 'src' ? org[2].trim().split(/\s/)[0] : kind === 'query' ? 'clojure' : ''}`, ...inner, '```'] });
      i = end;
    } else if (end > 0) {
      out.push({ kind: 'alone', lines: lines.slice(i, end + 1) });
      i = end;
    } else if (/^\s*\|/.test(lines[i]) && /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(lines[i + 1] ?? '')) {
      const table: string[] = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) table.push(help.words(lines[i].trim()));
      i--;
      out.push({ kind: 'alone', lines: table });
    } else if (/^>/.test(lines[i])) {
      const quote: string[] = [];
      for (; i < lines.length && /^>/.test(lines[i]); i++) quote.push(help.words(lines[i]));
      i--;
      out.push({ kind: 'alone', lines: quote });
    } else words(lines[i]);
  }
  return out;
}

/** Whether a line is only a picture, a file, another note drawn here or a video that plays. */
const only = (line: string) => /^(?:\uE000embed-(?:file|note)\uE001[^\uE002]*\uE002|!\[[^\]\n]*\]\([^\s]+\))$/.test(line) || !!mediaOf(line);

export function writeLogseq(blocks: LsBlock[], help: PageHelp): string {
  const out: string[] = [];
  /** The bullets this one is inside, with how far each pushes in what is under it. */
  let within: { depth: number; width: number }[] = [];
  let after: 'list' | 'other' | null = null;
  const count = new Map<number, number>();
  const gap = () => out.length && out[out.length - 1] !== '' && out.push('');
  const inset = () => within.reduce((s, w) => s + w.width, 0);
  const alone = (lines: string[], mark = '') => {
    gap();
    out.push(...lines, ...(mark ? [mark] : []));
    after = 'other';
  };
  const item = (depth: number, bullet: string, lines: string[]) => {
    if (after === 'other') {
      // After something that stood alone, a list that starts far in would be read as code: it keeps one step at most.
      while (inset() > 3) within = within.slice(1);
      gap();
    }
    const pad = ' '.repeat(inset());
    lines.forEach((l, n) => out.push(n ? (l.trim() ? `${pad}${' '.repeat(bullet.length)}${l}` : '') : `${pad}${bullet}${l}`.trimEnd()));
    within.push({ depth, width: bullet.length });
    after = 'list';
  };
  blocks.forEach((b, n) => {
    if (b.plain) {
      within = [];
      alone(b.lines.map((l) => help.words(l)));
      return;
    }
    const kids = !!blocks[n + 1] && !blocks[n + 1].plain && blocks[n + 1].depth > b.depth;
    const own = b.props.filter(([k]) => !ITS_OWN.test(k));
    const area = help.area(b);
    const mark = help.mark(b);
    if (!area && !b.lines.some((l) => l.trim()) && !own.length && !mark && !kids) return;
    within = within.filter((w) => w.depth < b.depth);
    for (const d of count.keys()) if (d > b.depth) count.delete(d);
    if (b.numbered) count.set(b.depth, (count.get(b.depth) ?? 0) + 1);
    else count.delete(b.depth);
    const bullet = b.numbered ? `${count.get(b.depth)}. ` : '- ';
    const fields = own.map(([k, v]) => `${k}:: ${help.words(v)}`.trimEnd());
    const all = area ? [{ kind: 'alone' as const, lines: [area] }] : pieces(b.lines, help);
    const first = all[0]?.kind === 'words' ? all.shift()! : null;
    const said = first ? [firstLine(b, help), ...first.lines.slice(1).map((l) => help.words(l))] : [];
    const heading = /^#{1,6} /.test(said[0] ?? '');
    if (heading && !inset() && !b.numbered && !help.drawnElsewhere(b)) {
      alone([`${said[0]}${mark ? ` ${mark}` : ''}`]);
      if (said.length > 1 || fields.length) alone([...said.slice(1), ...fields]);
      out.push('');
      within = [];
    } else if (said.length === 1 && only(said[0]) && !fields.length && !b.numbered) {
      alone(said, mark);
    } else if (said.length || fields.length || !all.length) {
      const lines = said.length ? said : [''];
      if (mark) lines[lines.length - 1] = `${lines[lines.length - 1]} ${mark}`.trimStart();
      item(b.depth, bullet, lines[0] || !fields.length ? [...lines, ...fields] : fields);
    }
    all.forEach((p, k) => alone(p.kind === 'words' ? p.lines.map((l) => help.words(l)) : p.lines, !said.length && !fields.length && k === all.length - 1 ? mark : ''));
  });
  const text = out.join('\n').replace(/^\n+/, '').trimEnd();
  return text ? `${text}\n` : '';
}

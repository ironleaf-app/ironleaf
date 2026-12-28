// SPDX-License-Identifier: AGPL-3.0-or-later
// A note as a story to be set: its parts, each with its words, tables, lists and what it can show. Read from the blocks a
// branded document is made of (brand-document.ts), so what is private, secret or only for the writer is already gone.
// Nothing here knows how it will look. Pure.

import type { BrandContent } from '../brand-document';
import { fromListItems, fromMermaid, kindsOf, others } from '../figure/find';
import { ownLines } from '../lines-apart';
import { missing } from '../figure/draw';
import type { Run } from '../figure/ink';
import { figureKind, type FigureKind, type FigureSpec } from '../figure/spec';
import { fromGrid, readFigure, type Grid } from '../figure/text';

export type { Run } from '../figure/ink';

export interface Item {
  runs: Run[];
  deep: number;
  /** Its number, as it is said: "3." */
  n?: string;
  tick?: boolean;
}
export interface TableBlock {
  k: 'table';
  head: Run[][];
  rows: Run[][][];
  align: ('left' | 'right' | 'center')[];
  /** Who does what by when, from the note's own tasks. */
  actions?: boolean;
  /** Its last row adds the others up. */
  totals?: boolean;
  /** Where it stands in a design, once one is planned. */
  id?: string;
}
export interface FigureBlock {
  k: 'figure';
  spec: FigureSpec;
  also: FigureKind[];
  sure: number;
  /** The table it was read from: shown with it when the figure leaves something out. */
  table?: TableBlock;
}
export type Block =
  | { k: 'text'; runs: Run[] }
  | { k: 'head'; level: 3 | 4; runs: Run[] }
  | { k: 'list'; items: Item[] }
  | TableBlock
  | FigureBlock
  | { k: 'quote'; paras: Run[][]; cite?: string }
  | { k: 'callout'; tone: 'note' | 'good' | 'warn' | 'bad'; title: string; paras: Run[][] }
  | { k: 'code'; text: string; lang?: string }
  | { k: 'maths'; html: string; tex: string }
  | { k: 'picture'; src: string; alt: string; w?: number };

export type Role = 'summary' | 'decision' | 'next' | 'risks' | 'plan' | 'appendix' | 'plain';
export interface Part {
  id: string;
  title: string;
  role: Role;
  blocks: Block[];
}
export interface Story {
  title: string;
  /** What it is: Meeting minutes, a Project brief. */
  label: string;
  dek: string;
  sub: string[];
  numbers: { value: string; label: string; note?: string }[];
  people: { label: string; names: string[] }[];
  parts: Part[];
  confidential: boolean;
  foot: string;
}

// ── HTML of our own making, back to words ────────────────────────────────────────────────────────────────────────────

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };
const unent = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENT[e]).replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)));

/** Inline HTML as runs of words that look alike. */
export function runsOf(html: string): Run[] {
  const out: Run[] = [];
  const on = { b: 0, i: 0, m: 0, s: 0, hl: 0, sup: 0, sub: 0 };
  const links: string[] = [];
  const put = (t: string) => {
    if (!t) return;
    const r: Run = { t, ...(on.b ? { b: true } : {}), ...(on.i ? { i: true } : {}), ...(on.m ? { m: true } : {}), ...(on.s ? { s: true } : {}), ...(on.hl ? { hl: true } : {}), ...(on.sup ? { up: 'sup' as const } : on.sub ? { up: 'sub' as const } : {}), ...(links.at(-1) ? { a: links.at(-1) } : {}) };
    const last = out.at(-1);
    const same = (a: Run, b: Run) => (['b', 'i', 'm', 's', 'hl', 'up', 'a'] as const).every((k) => a[k] === b[k]);
    if (last && same(last, r)) last.t += t;
    else out.push(r);
  };
  const tex = html.replace(/<math\b[^>]*\bdata-tex="([^"]*)"[^>]*>[\s\S]*?<\/math>/g, (_, t: string) => `<i>${t}</i>`).replace(/<br\s*\/?>/gi, '\n');
  for (const m of tex.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi)) {
    if (m[4] !== undefined) {
      put(unent(m[4]).replace(/[ \t\n\r]+/g, (s) => (s.includes('\n') ? '\n' : ' ')));
      continue;
    }
    const d = m[1] ? -1 : 1;
    const tag = m[2].toLowerCase();
    if (tag === 'b' || tag === 'strong') on.b += d;
    else if (tag === 'i' || tag === 'em') on.i += d;
    else if (tag === 'code' || tag === 'kbd') on.m += d;
    else if (tag === 's' || tag === 'del') on.s += d;
    else if (tag === 'mark') on.hl += d;
    else if (tag === 'sup') on.sup += d;
    else if (tag === 'sub') on.sub += d;
    else if (tag === 'a') {
      if (d > 0) links.push(unent(/href="([^"]*)"/.exec(m[3])?.[1] ?? ''));
      else links.pop();
    }
  }
  // No space hangs at either end.
  if (out[0]) out[0].t = out[0].t.trimStart();
  if (out.length) out.at(-1)!.t = out.at(-1)!.t.trimEnd();
  return out.filter((r) => r.t);
}
export const wordsOf = (runs: readonly Run[]): string => runs.map((r) => r.t).join('').replace(/\s+/g, ' ').trim();
export const plainRun = (t: string): Run[] => (t ? [{ t }] : []);

function listOf(html: string): Item[] {
  const items: Item[] = [];
  const stack: { n: number | null }[] = [];
  let text = '';
  let open: Item | null = null;
  const close = () => {
    if (open) {
      let body = text;
      const tick = /^\s*(?:<[^>]+>)*\s*([\u2610\u2611\u2612])\s*/.exec(body);
      if (tick) body = body.replace(tick[1], '');
      open.runs = runsOf(body);
      if (tick) open.tick = tick[1] !== '\u2610';
      if (open.runs.length) items.push(open);
    }
    open = null;
    text = '';
  };
  for (const m of html.matchAll(/<(\/?)(ul|ol|li)\b([^>]*)>|((?:(?!<\/?(?:ul|ol|li)\b)[\s\S])+)/gi)) {
    if (m[4] !== undefined) {
      text += m[4];
      continue;
    }
    const tag = m[2].toLowerCase();
    if (tag === 'li') {
      close();
      if (!m[1]) {
        const at = stack.at(-1);
        const n = at?.n;
        if (at && n !== null && n !== undefined) at.n = n + 1;
        open = { runs: [], deep: Math.max(0, stack.length - 1), ...(n !== null && n !== undefined ? { n: `${n}.` } : {}) };
      }
    } else {
      close();
      if (m[1]) stack.pop();
      else stack.push({ n: tag === 'ol' ? Number(/start="(\d+)"/.exec(m[3])?.[1] ?? 1) : null });
    }
  }
  close();
  return items;
}

function tableOf(html: string): TableBlock {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<(t[dh])\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map((c) => ({ runs: runsOf(c[3]), align: /text-align:\s*(right|center)/i.exec(c[2])?.[1] as 'right' | 'center' | undefined, bold: /font-weight:\s*600/.test(c[2]) })));
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const pad = (r: Run[][]) => Array.from({ length: cols }, (_, i) => r[i] ?? []);
  const align = Array.from({ length: cols }, (_, i): 'left' | 'right' | 'center' => {
    const own = rows.flatMap((r) => (r[i]?.align ? [r[i].align!] : []))[0];
    if (own) return own;
    const cells = rows.slice(1).map((r) => wordsOf(r[i]?.runs ?? [])).filter(Boolean);
    return cells.length && cells.filter((c) => /^[\s(~<>\u2248$\u20ac\u00a3A-Z+\u2212-]{0,5}\d[\d,. ]*\s*(?:%|[a-zA-Z/]{0,6})\)?$/.test(c)).length > cells.length * 0.7 ? 'right' : 'left';
  });
  return { k: 'table', head: pad(rows[0]?.map((c) => c.runs) ?? []), rows: rows.slice(1).map((r) => pad(r.map((c) => c.runs))), align, ...(/class="[^"]*\bactions\b/.test(html) ? { actions: true } : {}), ...(rows.length > 2 && rows.at(-1)!.length && ((rows.at(-1)!.every((c) => c.bold || !c.runs.length) && rows.at(-1)!.some((c) => c.bold)) || /^(?:grand\s+)?(?:totals?|sum)$/i.test(wordsOf(rows.at(-1)![0].runs).trim())) ? { totals: true } : {}) };
}
export const gridOf = (t: TableBlock): Grid => ({ head: t.head.map(wordsOf), rows: t.rows.map((r) => r.map(wordsOf)) });

/** A table's figure, when it is one: the table goes along. */
export function figureOf(t: TableBlock): FigureBlock | null {
  if (t.actions) return null;
  const g = gridOf(t);
  const kinds = kindsOf(g);
  // A table with more to say than its numbers stays a table until somebody asks for the picture.
  if (kinds.length && figureKind(kinds[0].kind).shelf === 'numbers' && kinds[0].kind !== 'scorecard') {
    const words = g.head.map((_, i) => i).filter((i) => i > 0 && g.rows.filter((r) => /[a-z]{3}/i.test(r[i]) || /\d[./:]\d+[./:]/.test(r[i])).length > g.rows.length / 2);
    if (words.length) for (const k of kinds) k.sure = Math.min(k.sure, 0.5);
  }
  return kinds.length ? { k: 'figure', spec: fromGrid(kinds[0].kind, g), also: kinds.slice(1).map((k) => k.kind), sure: kinds[0].sure, table: t } : null;
}

const TONE: [RegExp, 'good' | 'warn' | 'bad' | 'note'][] = [
  [/success|tip|check|done|good/i, 'good'],
  [/warn|caution|attention|important/i, 'warn'],
  [/danger|error|bug|fail|bad/i, 'bad'],
];

export function blocksOf(html: string, under: string): Block[] {
  const tag = /^\s*<([a-z0-9]+)\b([^>]*)>/i.exec(html);
  const name = tag?.[1].toLowerCase() ?? '';
  const attrs = tag?.[2] ?? '';
  if (name === 'h3' || name === 'h4') return [{ k: 'head', level: name === 'h3' ? 3 : 4, runs: runsOf(html) }];
  if (name === 'p') {
    // A short line wholly in bold is a heading in all but name.
    const runs = runsOf(html);
    const words = wordsOf(runs).trim();
    if (runs.length && runs.every((r) => r.b || !r.t.trim()) && words.length < 72 && !/[.!?,;]$/.test(words)) return [{ k: 'head', level: 3, runs: [{ t: words.replace(/:$/, '') }] }];
  }
  if (name === 'table' || /<table\b/i.test(html)) {
    const t = tableOf(html);
    if (!t.head.length) return [];
    return [figureOf(t) ?? t];
  }
  if (name === 'pre') {
    const lang = unent(/data-lang="([^"]*)"/.exec(attrs)?.[1] ?? '');
    const text = unent(html.replace(/<[^>]+>/g, ''));
    const spec = /^figure\b/i.test(lang) ? readFigure(text, lang.replace(/^figure\s*/i, '')) : /^mermaid\b/i.test(lang) ? fromMermaid(text) : null;
    if (spec && !missing(spec)) return [{ k: 'figure', spec, also: others(spec), sure: 1 }];
    return text.trim() ? [{ k: 'code', text: text.replace(/\s+$/, ''), ...(lang ? { lang } : {}) }] : [];
  }
  if (/<math\b[^>]*display="block"/.test(html)) return [{ k: 'maths', html: /<math[\s\S]*<\/math>/.exec(html)![0], tex: unent(/data-tex="([^"]*)"/.exec(html)?.[1] ?? '') }];
  if (/<img\b/i.test(html)) {
    const pics = [...html.matchAll(/<img\b([^>]*)>/gi)].map((m): Block => ({ k: 'picture', src: unent(/src="([^"]*)"/.exec(m[1])?.[1] ?? ''), alt: unent(/alt="([^"]*)"/.exec(m[1])?.[1] ?? ''), ...(/width="(\d+)"/.test(m[1]) ? { w: Number(/width="(\d+)"/.exec(m[1])![1]) } : {}) }));
    const words = runsOf(html.replace(/<img\b[^>]*>/gi, '').replace(/<figcaption[\s\S]*?<\/figcaption>/gi, ''));
    return [...pics, ...(words.length ? [{ k: 'text', runs: words } as Block] : [])];
  }
  if (name === 'ul' || name === 'ol' || /^\s*<div[^>]*>\s*<(?:ul|ol)\b/i.test(html)) {
    if (/\btoc\b/.test(attrs)) return [];
    const items = listOf(html);
    if (!items.length) return [];
    const found = items.some((i) => i.tick !== undefined) ? null : fromListItems(items.map((i) => ({ deep: i.deep * 2, n: !!i.n, text: i.runs.map((r) => (r.b ? `**${r.t.trim()}**${/\s$/.test(r.t) ? ' ' : ''}` : r.t)).join('') })), under);
    const list: Block = { k: 'list', items };
    // Only what a list surely is takes its place; the rest stays words.
    return [found && found.sure >= 0.78 && found.spec.items!.every((x) => (x.note?.length ?? 0) < 140) ? { k: 'figure', spec: found.spec, also: found.also, sure: found.sure } : list];
  }
  if (name === 'blockquote' || name === 'aside') {
    const inner = html.replace(/^\s*<[^>]+>/, '').replace(/<\/(?:blockquote|aside)>\s*$/, '');
    const kind = unent(/data-callout="([^"]*)"/.exec(attrs)?.[1] ?? '');
    const said = unent(/data-said="([^"]*)"/.exec(attrs)?.[1] ?? '');
    // A callout's title is said once, above its words.
    const body = said ? inner.replace(/^\s*<p><b>[\s\S]*?\.<\/b>\s*/, '<p>') : inner;
    const paras = body.split(/<\/p>|<\/li>|<br\s*\/?>\s*<br\s*\/?>/i).map(runsOf).filter((r) => r.length);
    if (kind && !/^(?:quote|cite)$/.test(kind)) return [{ k: 'callout', tone: TONE.find(([re]) => re.test(kind))?.[1] ?? 'note', title: said.toLowerCase() === kind ? said[0].toUpperCase() + said.slice(1) : said, paras }];
    const last = paras.length > 1 ? wordsOf(paras.at(-1)!) : '';
    const cite = /^(?:\u2014|\u2013|-)\s*(.{2,60})$/.exec(last)?.[1];
    return paras.length ? [{ k: 'quote', paras: cite ? paras.slice(0, -1) : paras, ...(cite ? { cite } : {}) }] : [];
  }
  if (name === 'hr') return [];
  const runs = runsOf(html);
  return runs.length ? linesApart(runs) : [];
}

/** Lines somebody wrote one under another ("09:12 first call", "Day 2: Devonport") are lines, not one run of words; a
 *  paragraph an editor broke at its edge is a paragraph. */
function linesApart(runs: Run[]): Block[] {
  const lines: Run[][] = [[]];
  for (const r of runs)
    r.t.split('\n').forEach((t, i) => {
      if (i) lines.push([]);
      if (t) lines.at(-1)!.push({ ...r, t });
    });
  const own = lines.filter((l) => wordsOf(l).trim());
  const said = own.map((l) => wordsOf(l).trim());
  if (!ownLines(said)) return [{ k: 'text', runs }];
  const out: Block[] = [];
  const bold = (l: Run[]) => l.every((r) => r.b || !r.t.trim()) && wordsOf(l).length < 70 && !/[.!?]$/.test(wordsOf(l).trim());
  const trim = (l: Run[]): Run[] => l.map((r, i) => ({ ...r, t: i === 0 ? r.t.trimStart() : i === l.length - 1 ? r.t.trimEnd() : r.t }));
  for (let i = 0; i < own.length; ) {
    if (bold(own[i])) {
      out.push({ k: 'head', level: 3, runs: [{ t: said[i].replace(/:$/, '') }] });
      i++;
      continue;
    }
    let j = i;
    while (j < own.length && !bold(own[j])) j++;
    // Times down the side make a table of what happened when.
    let k = i;
    while (k < j && /^\d{1,2}[:.]\d{2}(?:\s?[ap]\.?m\.?)?\s+\S/i.test(said[k])) k++;
    if (k - i > 2) {
      const rows = said.slice(i, k).map((t) => /^(\S+(?:\s?[ap]\.?m\.?)?)\s+(.*)$/i.exec(t)!).map((m) => [[{ t: m[1] }], [{ t: m[2].replace(/^[-\u2013\u2014:]\s*/, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase()) }]]);
      const t: TableBlock = { k: 'table', head: [[{ t: 'Time' }], [{ t: 'What happened' }]], rows, align: ['left', 'left'] };
      out.push(figureOf(t) ?? t);
      i = k;
      continue;
    }
    const some = own.slice(i, j).map(trim);
    if (some.length > 2) out.push({ k: 'list', items: some.map((l) => ({ runs: l, deep: 0 })) });
    else out.push(...some.map((l): Block => ({ k: 'text', runs: l })));
    i = j;
  }
  return out;
}

const ROLE: [RegExp, Role][] = [
  [/^(?:executive |management )?(?:summary|overview|at a glance|in short|tl;?dr|key points|the short version|abstract|highlights)\b/i, 'summary'],
  [/^(?:the )?(?:decision|recommendation|what we recommend|the ask|what we (?:need|ask)|ask|proposal|approval)/i, 'decision'],
  [/^(?:next|next steps?|actions?|action items|what(?:'|\u2019)?s next|to ?do|follow.?ups?)\b/i, 'next'],
  [/risk/i, 'risks'],
  [/^(?:plan|schedule|timeline|roadmap|milestones|timetable|programme)\b/i, 'plan'],
  [/^(?:appendix|annex|references|sources|glossary|notes)\b/i, 'appendix'],
];
export const roleOf = (title: string): Role => ROLE.find(([re]) => re.test(title.trim()))?.[1] ?? 'plain';

/** The story a note tells. What stands before its first heading is what it opens with. */
export function storyOf(c: BrandContent): Story {
  const parts: Part[] = [{ id: 'top', title: '', role: 'plain', blocks: [] }];
  // A part keeps its id when others are written before it: what somebody chose for it stays with it.
  const idOf = (title: string) => {
    const base = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'part';
    for (let n = 1; ; n++) {
      const id = n > 1 ? `${base}-${n}` : base;
      if (!['top', 'short'].includes(id) && !parts.some((p) => p.id === id)) return id;
    }
  };
  for (const html of c.blocks) {
    const h = /^\s*<h2\b[^>]*>([\s\S]*?)<\/h2>\s*$/i.exec(html);
    if (h) {
      const title = wordsOf(runsOf(h[1]));
      parts.push({ id: idOf(title), title, role: roleOf(title), blocks: [] });
      continue;
    }
    parts.at(-1)!.blocks.push(...blocksOf(html, parts.at(-1)!.title));
  }
  const open = parts[0];
  // The first words say what it is about, unless there is a lot of them.
  let dek = '';
  const first = open.blocks[0];
  if (first?.k === 'text') {
    const words = wordsOf(first.runs);
    if (words.split(' ').length <= 46) {
      dek = words;
      open.blocks.shift();
    }
  }
  return {
    title: c.title,
    label: c.label && c.label !== 'Note' ? c.label : '',
    dek,
    sub: c.sub,
    numbers: c.figures,
    people: c.people,
    parts: parts.filter((p) => p.title || p.blocks.length),
    confidential: c.confidential,
    foot: c.foot,
  };
}

/** Every figure in a story, with where it stands. */
export const figuresIn = (s: Story): { part: number; block: number; figure: FigureBlock }[] => s.parts.flatMap((p, part) => p.blocks.flatMap((b, block) => (b.k === 'figure' ? [{ part, block, figure: b }] : [])));

/** The day a note says it is about, in its own words, when it says one. */
export function dayIn(story: Story): string {
  for (const x of story.sub) {
    const m = /\b(\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec) \d{4})\b/.exec(x);
    if (m) return m[1];
  }
  return '';
}

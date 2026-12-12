// SPDX-License-Identifier: AGPL-3.0-or-later
// The Design studio's templates (12 Dec 2026): hand-designed layouts for every kind, with named slots. The AI no longer
// invents the page: it reads the note and answers with the words for the slots as JSON (a headline, a dek, the figures,
// the sections and which of the note's blocks they hold, a quote, the decision, the next steps). Ironleaf checks that
// JSON (its shape, its copy lengths, and that every number in it is the note's own), picks the layout variant that suits
// the content (how many figures, whether there is a table, how much there is to say), and renders the pages itself.
// The printed page is then measured by the same page script as before (src/shared/design-doc.ts), and most of what it
// finds is fixed here without another turn: copy trimmed, a heading rebalanced, a roomier variant chosen.
//
// The look follows the house rules (docs/DESIGN.md, "Designed documents"): one reading measure, a real type scale in two
// shipped typefaces, colour used once or twice a page, labels in sentence case, no circles, no chips, no middle dots.
//
//   templateSystem   what the AI is told in template mode (about 1,200 tokens: the role, the schema, the copy limits
//                    and the facts rules).
//   templateAsk      the job: the kind, what the person asked, the note's words in numbered blocks.
//   readFill         the AI's JSON, parsed, cleaned, clamped and checked: the fill and what is wrong with it.
//   chooseVariant    the layout variant for a fill, from its content.
//   renderTemplate   the pages as HTML (sections the page script places, measures and prints).
//   fillFromNote     a fill made from the note alone (no AI): the golden tests' fills.

import { esc, type BrandContent } from './brand-document';
import type { DesignKind, DesignKindInfo } from './design-doc';

// ── The fill: what the AI writes ─────────────────────────────────────────────────────────────────────────────────────

export interface TFigure { value: string; label: string; delta?: string }
export interface TFinding { title: string; text: string }
export interface TBar { label: string; value: number; text?: string }
export interface TChart { title?: string; bars: TBar[] }
export interface TStep { when: string; what: string }
export type TShow = 'text' | 'table' | 'chart' | 'quote' | 'timeline';
export interface TSection { title: string; lead?: string; points?: string[]; blocks?: string[]; show?: TShow; figure?: TFigure; chart?: TChart; timeline?: TStep[] }
export interface TQuote { text: string; cite?: string }
export interface TNext { what: string; who?: string; when?: string }
export type TSlideType = 'statement' | 'number' | 'chart' | 'comparison' | 'timeline' | 'table' | 'quote' | 'points';
export interface TSlide { type: TSlideType; headline: string; label?: string; text?: string; points?: string[]; figure?: TFigure; chart?: TChart; left?: { title: string; points: string[] }; right?: { title: string; points: string[] }; steps?: TStep[]; blocks?: string[]; quote?: TQuote }

export interface TemplateFill {
  variant?: string;
  label?: string;
  headline: string;
  dek?: string;
  meta?: { label: string; value: string }[];
  summary?: { title: string; text: string };
  figures: TFigure[];
  findings: TFinding[];
  sections: TSection[];
  quote?: TQuote;
  decision?: string;
  next: TNext[];
  slides?: TSlide[];
}

/** The copy limits, in words: what makes a page read as edited rather than poured. */
export const wordLimits = { headline: 9, dek: 28, label: 4, figureLabel: 4, delta: 6, sectionTitle: 7, lead: 40, point: 16, findingTitle: 6, findingText: 24, summaryText: 45, quote: 30, cite: 8, decision: 28, nextWhat: 12, slideText: 25, slidePoint: 12 };
/** Figures a kind holds (a one-pager three, a report four). */
const MAX_FIGURES: Record<DesignKind, number> = { report: 4, proposal: 4, 'one-pager': 3, handout: 3, poster: 1, slides: 4 };
const MAX_SECTIONS: Record<DesignKind, number> = { report: 8, proposal: 8, 'one-pager': 3, handout: 4, poster: 0, slides: 0 };
const SLIDE_TYPES: TSlideType[] = ['statement', 'number', 'chart', 'comparison', 'timeline', 'table', 'quote', 'points'];

/** The layout variants of each kind, in the order they are tried. */
export const VARIANTS: Record<DesignKind, string[]> = {
  report: ['editorial'],
  proposal: ['editorial'],
  'one-pager': ['story', 'decision', 'numbers'],
  handout: ['figures', 'steps'],
  poster: ['colour', 'paper'],
  slides: ['deck'],
};

// ── What the AI is told ──────────────────────────────────────────────────────────────────────────────────────────────

const SCHEMA_PAGE = `{
  "label": "a 1-4 word label, e.g. Quarterly review",
  "headline": "the document's message, at most ${wordLimits.headline} words",
  "dek": "one or two sentences under the headline, at most ${wordLimits.dek} words",
  "meta": [{"label": "Prepared for", "value": "…"}],
  "summary": {"title": "the summary's own headline, at most ${wordLimits.headline} words", "text": "at most ${wordLimits.summaryText} words"},
  "figures": [{"value": "$412,000", "label": "at most ${wordLimits.figureLabel} words", "delta": "optional, e.g. +18% on last spring"}],
  "findings": [{"title": "at most ${wordLimits.findingTitle} words", "text": "at most ${wordLimits.findingText} words"}],
  "sections": [{"title": "at most ${wordLimits.sectionTitle} words", "lead": "at most ${wordLimits.lead} words", "points": ["at most ${wordLimits.point} words each"], "blocks": ["b3"], "show": "text|table|chart|quote|timeline", "figure": {"value": "…", "label": "…"}, "chart": {"title": "…", "bars": [{"label": "…", "value": 412000, "text": "$412k"}]}, "timeline": [{"when": "March", "what": "…"}]}],
  "quote": {"text": "words someone in the note actually said, at most ${wordLimits.quote} words", "cite": "who said it"},
  "decision": "the decision or ask, at most ${wordLimits.decision} words",
  "next": [{"what": "at most ${wordLimits.nextWhat} words", "who": "…", "when": "…"}]
}`;

const SCHEMA_SLIDES = `{
  "label": "a 1-4 word label",
  "headline": "the deck's title, at most ${wordLimits.headline} words",
  "dek": "one line under the title, at most ${wordLimits.dek} words",
  "meta": [{"label": "Date", "value": "…"}],
  "figures": [{"value": "…", "label": "…", "delta": "…"}],
  "slides": [{"type": "statement|number|chart|comparison|timeline|table|quote|points", "headline": "the slide's point as a sentence, at most ${wordLimits.headline + 3} words", "text": "at most ${wordLimits.slideText} words", "points": ["at most ${wordLimits.slidePoint} words each, at most 4"], "figure": {"value": "…", "label": "…", "delta": "…"}, "chart": {"title": "…", "bars": [{"label": "…", "value": 38, "text": "38"}]}, "left": {"title": "…", "points": ["…"]}, "right": {"title": "…", "points": ["…"]}, "steps": [{"when": "…", "what": "…"}], "blocks": ["b5"], "quote": {"text": "…", "cite": "…"}}],
  "decision": "the decision or ask for the closing slide",
  "next": [{"what": "…", "who": "…", "when": "…"}]
}`;

const KIND_NOTES: Record<DesignKind, string> = {
  report: 'A report: a cover, a summary page (summary, up to 4 figures, exactly 3 findings), then 3 to 6 sections in reading order, each with a lead and the blocks that carry its evidence, then the decision and next steps.',
  proposal: 'A proposal: a cover, the ask (decision is required: what is being asked for), why (3 findings), up to 4 figures (cost, timing, return), then 3 to 6 sections (the options, the plan, the costs, the risks), then the next steps.',
  'one-pager': 'A one-pager: one page a busy reader takes in at a glance. Up to 3 figures, 2 or 3 short sections written in your own words (lead and up to 3 points each; blocks only for one table), a decision when the note has one, up to 4 next steps. Leave things out rather than squeeze them in.',
  handout: 'A two-page handout for a meeting: up to 3 figures, 3 or 4 short sections in your own words (lead and up to 4 points each; blocks only for one table), a quote when the note has one, up to 5 next steps.',
  poster: 'A poster: one bold page. A headline of at most 7 words, a dek, at most one figure, the decision as the call to action (or the first next step), and nothing else.',
  slides: 'A slide deck: 5 to 8 content slides between a title slide and a closing slide (both made for you). One idea per slide, each a different type from the one before. Use "number" for one hero figure with up to 3 points, "chart" only with 3 or more numbers that share a unit, "comparison" for two options or before and after, "timeline" for 3 to 5 dated steps, "table" to show one of the note\'s tables (its block), "quote" only for words someone in the note said, "statement" for one big sentence, "points" for up to 4 short points.',
};

export function templateSystem(kind: DesignKindInfo): string {
  const slides = kind.id === 'slides';
  return `You are the editor inside Ironleaf, a notes app. Ironleaf's designers have already laid out the pages of a ${kind.name.toLowerCase()}; your job is to write the words that go into them, from the person's note. Write like a senior editor at a good magazine: plain, specific, confident, short.

${KIND_NOTES[kind.id]}

Reply with JSON only (no code fence, no words around it), in this shape. Leave out any key you have nothing true for:
${slides ? SCHEMA_SLIDES : SCHEMA_PAGE}

Copy limits (hard: longer words are cut):
- headline at most ${wordLimits.headline} words: say the point ("Wholesale carried a strong spring"), not the topic ("Spring review").
- dek at most ${wordLimits.dek} words; labels at most ${wordLimits.figureLabel} words; section leads at most ${wordLimits.lead} words; points at most ${wordLimits.point} words.
- At most ${MAX_FIGURES[kind.id]} figures. Sentence case everywhere, no capitals for emphasis, no emoji, no Markdown, no HTML.

Facts (the most important rule):
- Use only what the note says. Never invent a number, name, date, quote or outcome. Every figure, bar and date must appear in the note (you may round $412,000 to $412k, or give a change the note states). A plan is not a result; a decision still needed is not a decision made.
- A quote must be words the note puts in someone's mouth, with who said it; otherwise leave "quote" out.
- "blocks" places the note's own blocks whole (refs like "b3"), never retyped: use them for tables and detailed evidence. Place each block at most once, and never a block that is only a heading.${kind.id === 'report' || kind.id === 'proposal' ? '\n- Every table in the note goes in a section (show "table"). A section lead says what the section\'s blocks add up to in one sentence; it never repeats their words.\n- The next steps go in "next" only, not in a section of their own.' : ''}
- A "decision" only when the note asks for one or records one. Owners and dates in "next" only when the note gives them; otherwise leave "who" and "when" out.`;
}

/** The note's blocks for the AI: tables marked, pictures named, addresses never sent. */
const forTheAi = (html: string) => html.replace(/\s(src|href|srcset)="[^"]*"/gi, (_m, a: string) => ` ${a}="(${a === 'href' ? 'link' : 'picture'})"`);
const TEMPLATE_BLOCK_CHARS = 48_000;

export function templateAsk(kind: DesignKindInfo, content: BrandContent, brief: string, direction = ''): string {
  const lines = [`Write the words for a ${kind.name.toLowerCase()}.`];
  const asked = brief.trim();
  lines.push(asked ? `What the person asked for: ${asked.slice(0, 2000)}` : 'The person asked for nothing more: use your judgement.');
  if (direction) lines.push(`Art direction: ${direction}`);
  lines.push('', 'The note:', `Title: ${content.title}`);
  if (content.label) lines.push(`Label: ${content.label}`);
  for (const s of content.sub) lines.push(`Subtitle line: ${s}`);
  if (content.figures.length) lines.push(`Key figures: ${content.figures.map((f) => `${f.value} (${f.label})`).join('; ')}`);
  for (const p of content.people) lines.push(`${p.label}: ${p.names.join(', ')}`);
  lines.push('', 'The blocks:');
  let used = 0;
  for (const [i, b] of content.blocks.entries()) {
    let html = forTheAi(b);
    if (used + html.length > TEMPLATE_BLOCK_CHARS) {
      const plain = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      html = plain.slice(0, 300);
    }
    used += html.length;
    const tag = /<table\b/i.test(b) ? ' (a table)' : headingOnly(b) ? ' (a heading)' : '';
    lines.push(`<nv-block ref="b${i + 1}"${tag ? ` note="${tag.slice(2, -1)}"` : ''}>${html}</nv-block>`);
    if (used > TEMPLATE_BLOCK_CHARS * 1.4) {
      lines.push(`(${content.blocks.length - i - 1} more blocks not shown.)`);
      break;
    }
  }
  return lines.join('\n');
}

/** A repair turn: the JSON did not read, or broke the rules. */
export const templateRepair = (issues: string[]) => `That answer needs fixing before it can be laid out:\n${issues.slice(0, 12).map((i) => `- ${i}`).join('\n')}\nReply with the whole JSON again, corrected. JSON only.`;

/** A change the person asked for, applied to the words. */
export const templateChange = (words: string) => `The person looked at the designed pages and asks for this change: ${words.trim().slice(0, 2000)}\nIf the change is to the words or to what is shown, reply with the whole JSON again with the change made. If it can only be done by laying the pages out differently, reply with the single word LAYOUT.`;

// ── Reading the AI's answer ──────────────────────────────────────────────────────────────────────────────────────────

const plainText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
export const headingOnly = (html: string) => /^\s*<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>\s*$/i.test(html);
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const wordsOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}$%.]+/gu, ' ').split(' ').filter((w) => w.length > 2);
/** How much of a's words b already says (0 to 1): a lead that only repeats the paragraph under it says nothing. */
export function repeats(a: string, b: string): number {
  const aw = wordsOf(a);
  if (!aw.length) return 0;
  const bw = new Set(wordsOf(b));
  return aw.filter((w) => bw.has(w)).length / aw.length;
}

/** Words cleaned for a slot: no tags, no Markdown marks, one line. */
function clean(v: unknown, max = 400): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\*\*|__|`|^#+\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Words past a limit: cut at the last clause break inside it when there is one, else at the limit (no ellipsis). */
export function clampWords(s: string, limit: number): string {
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length <= limit) return s;
  const head = words.slice(0, limit).join(' ');
  const at = Math.max(head.lastIndexOf('. '), head.lastIndexOf('; '), head.lastIndexOf(': '), head.lastIndexOf(', '), head.lastIndexOf(' – '), head.lastIndexOf(' — '));
  const cut = at > head.length * 0.5 ? head.slice(0, at) : head;
  return cut.replace(/[,;:–—-]+$/, '').trim() + (/[.!?]$/.test(s) && !/[.!?]$/.test(cut) && at > 0 && head[at] === '.' ? '.' : '');
}

/** The numbers a text holds, as values (412,000 and $412k are both 412000; 18% is 18). */
export function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of String(s).matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m|bn|million|billion|thousand)?\b/gi)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n)) continue;
    const mult = /^k|thousand/i.test(m[2] ?? '') ? 1e3 : /^(m|million)$/i.test(m[2] ?? '') ? 1e6 : /^b/i.test(m[2] ?? '') ? 1e9 : 1;
    out.push(n * mult);
  }
  return out;
}

/** Every number the note holds, for checking that the AI's figures are the note's own. */
export function noteNumbers(content: BrandContent): number[] {
  const text = [content.title, content.label, ...content.sub, ...content.figures.flatMap((f) => [f.value, f.label]), ...content.people.flatMap((p) => p.names), ...content.blocks.map(plainText)].join(' ');
  return numbersIn(text);
}

/** Whether a number is the note's (exactly, or the same when rounded to what was written: $412k for $412,350). */
function known(n: number, pool: number[]): boolean {
  if (n <= 12 && Number.isInteger(n)) return true; // small counts ("three", "2 baristas") are written many ways
  return pool.some((p) => p === n || (n !== 0 && Math.abs(p - n) / Math.abs(n) < 0.006) || (n >= 1000 && Math.abs(p - n) < 1000 && String(Math.round(p)).startsWith(String(Math.round(n)).replace(/0+$/, ''))));
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** The JSON object in an answer (a code fence or words around it dropped, trailing commas forgiven), or null. */
export function parseJson(text: string): Record<string, unknown> | null {
  let t = String(text ?? '');
  const fence = /```(?:json)?\s*\n?([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1];
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  t = t.slice(a, b + 1);
  for (const attempt of [t, t.replace(/,\s*([}\]])/g, '$1'), t.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')]) {
    try {
      const v = JSON.parse(attempt);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* the next attempt */
    }
  }
  return null;
}

export interface FillRead { fill: TemplateFill; issues: string[]; invented: string[] }

/**
 * The AI's JSON as a fill for this kind: every string cleaned and clamped, every list capped, block refs checked against
 * the note, numbers checked against the note. `issues` are worth a repair turn (missing headline, copy far over its
 * limit, a block placed twice, a number the note does not hold); `invented` names the numbers alone. Null when there is
 * no JSON object in the answer at all.
 */
export function readFill(text: string, kind: DesignKindInfo, content: BrandContent): FillRead | null {
  const raw = parseJson(text);
  if (!raw) return null;
  const issues: string[] = [];
  const invented: string[] = [];
  const pool = noteNumbers(content);
  const used = new Set<number>();
  const limit = (field: string, v: unknown, n: number, max = 600): string => {
    const s = clean(v, max);
    const w = wordCount(s);
    if (w > n * 1.4) issues.push(`${field} is ${w} words: keep it to ${n} at most`);
    return clampWords(s, Math.ceil(n * 1.2));
  };
  const facts = (field: string, s: string): boolean => {
    const bad = numbersIn(s).filter((n) => !known(n, pool));
    if (bad.length) {
      invented.push(`${field} "${s}"`);
      issues.push(`${field} "${s}" has a number the note does not hold (${bad.join(', ')}): use only the note's numbers`);
      return false;
    }
    return true;
  };
  const refs = (v: unknown, where: string): string[] => {
    const out: string[] = [];
    for (const r of asArray(v)) {
      const m = /^b(\d+)$/i.exec(String(r).trim());
      const i = m ? Number(m[1]) - 1 : -1;
      if (i < 0 || i >= content.blocks.length) {
        issues.push(`${where} names block "${String(r).slice(0, 12)}", which the note does not have`);
        continue;
      }
      if (headingOnly(content.blocks[i])) continue;
      if (used.has(i)) {
        issues.push(`block b${i + 1} is placed more than once`);
        continue;
      }
      used.add(i);
      out.push(`b${i + 1}`);
    }
    return out;
  };
  const figure = (v: unknown, where: string): TFigure | null => {
    const o = obj(v);
    const value = clean(o.value, 24);
    if (!value || !/\d/.test(value)) return null;
    if (!facts(where, value)) return null;
    const label = limit(`${where} label`, o.label, wordLimits.figureLabel + 2, 80);
    const delta = clean(o.delta, 80);
    const f: TFigure = { value, label };
    if (delta && facts(`${where} change`, delta)) f.delta = clampWords(delta, wordLimits.delta + 2);
    return f;
  };
  const chart = (v: unknown, where: string): TChart | undefined => {
    const o = obj(v);
    const bars: TBar[] = [];
    for (const b of asArray(o.bars).slice(0, 8)) {
      const bo = obj(b);
      const value = typeof bo.value === 'number' ? bo.value : Number(String(bo.value ?? '').replace(/[^\d.-]/g, ''));
      const label = clean(bo.label, 60);
      if (!label || !Number.isFinite(value) || value < 0) continue;
      const shown = clean(bo.text, 24) || String(value);
      if (!known(value, pool) && !numbersIn(shown).every((n) => known(n, pool))) {
        invented.push(`${where} bar "${label}"`);
        issues.push(`${where} has the bar "${label}" with ${shown}, a number the note does not hold`);
        continue;
      }
      bars.push({ label, value, text: shown });
    }
    return bars.length >= 2 ? { title: clean(o.title, 80) || undefined, bars } : undefined;
  };
  const steps = (v: unknown): TStep[] => asArray(v).slice(0, 6).map((s) => ({ when: clean(obj(s).when, 40), what: clampWords(clean(obj(s).what, 200), 14) })).filter((s) => s.when && s.what);
  const quote = (v: unknown): TQuote | undefined => {
    const o = obj(v);
    const t = clean(o.text, 400).replace(/^["“‘']+|["”’']+$/g, '');
    if (!t) return undefined;
    // A quote must be the note's own words: most of its words appear in the note.
    const note = content.blocks.map(plainText).join(' ').toLowerCase();
    const ws = t.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    if (ws.length && ws.filter((w) => note.includes(w)).length / ws.length < 0.7) {
      issues.push('the quote is not words from the note: leave it out or use words someone in the note said');
      return undefined;
    }
    return { text: clampWords(t, wordLimits.quote + 6), cite: clean(o.cite, 80) || undefined };
  };

  const headline = limit('headline', raw.headline, wordLimits.headline, 200) || clean(content.title, 120);
  if (!clean(raw.headline)) issues.push('there is no headline');
  const fill: TemplateFill = {
    headline,
    label: clampWords(clean(raw.label, 60), wordLimits.label) || undefined,
    dek: limit('dek', raw.dek, wordLimits.dek, 400) || undefined,
    figures: [],
    findings: [],
    sections: [],
    next: [],
  };
  fill.meta = asArray(raw.meta).slice(0, 3).map((m) => ({ label: clampWords(clean(obj(m).label, 40), 3), value: clampWords(clean(obj(m).value, 80), 8) })).filter((m) => m.label && m.value);
  const sum = obj(raw.summary);
  if (clean(sum.title) || clean(sum.text)) fill.summary = { title: limit('summary title', sum.title, wordLimits.headline, 200), text: limit('summary text', sum.text, wordLimits.summaryText, 800) };
  for (const [i, f] of asArray(raw.figures).entries()) {
    const g = figure(f, `figure ${i + 1}`);
    if (g && fill.figures.length < MAX_FIGURES[kind.id]) fill.figures.push(g);
  }
  fill.findings = asArray(raw.findings).slice(0, 3).map((f, i) => ({ title: limit(`finding ${i + 1} title`, obj(f).title, wordLimits.findingTitle, 120), text: limit(`finding ${i + 1} text`, obj(f).text, wordLimits.findingText, 400) })).filter((f) => f.title || f.text);
  for (const [i, sv] of asArray(raw.sections).slice(0, Math.max(MAX_SECTIONS[kind.id], 0)).entries()) {
    const o = obj(sv);
    const title = limit(`section ${i + 1} title`, o.title, wordLimits.sectionTitle, 120);
    if (!title) continue;
    const show = (['text', 'table', 'chart', 'quote', 'timeline'] as TShow[]).find((x) => x === o.show) ?? 'text';
    const sec: TSection = { title, lead: limit(`section ${i + 1} lead`, o.lead, wordLimits.lead, 600) || undefined, show };
    const points = asArray(o.points).slice(0, 5).map((p) => clampWords(clean(p, 300), wordLimits.point + 2)).filter(Boolean);
    if (points.length) sec.points = points;
    const blocks = refs(o.blocks, `section ${i + 1}`);
    if (blocks.length) sec.blocks = blocks;
    const fig = o.figure ? figure(o.figure, `section ${i + 1} figure`) : null;
    if (fig) sec.figure = fig;
    const ch = o.chart ? chart(o.chart, `section ${i + 1} chart`) : undefined;
    if (ch) sec.chart = ch;
    const tl = steps(o.timeline);
    if (tl.length >= 2) sec.timeline = tl;
    if (sec.show === 'chart' && !sec.chart) sec.show = 'text';
    if (sec.show === 'timeline' && !sec.timeline) sec.show = 'text';
    fill.sections.push(sec);
  }
  const q = quote(raw.quote);
  if (q) fill.quote = q;
  const decision = limit('decision', raw.decision, wordLimits.decision, 400);
  if (decision) fill.decision = decision;
  const given = (v: unknown, max: number) => {
    const s = clean(v, max);
    return s && !/^(not (specified|given|stated|known)|unknown|tbc|tbd|n\/?a|none|-|—|unassigned|to be (confirmed|decided))$/i.test(s) ? s : undefined;
  };
  fill.next = asArray(raw.next).slice(0, 6).map((n) => ({ what: clampWords(clean(obj(n).what, 300), wordLimits.nextWhat + 4), who: given(obj(n).who, 60), when: given(obj(n).when, 40) })).filter((n) => n.what);
  if (kind.id === 'report' || kind.id === 'proposal') {
    // The next steps are the closing table's: a section that only repeats them goes.
    if (fill.next.length) fill.sections = fill.sections.filter((s) => !/^(next steps?|next quarter|actions?|action items|what happens next|the plan ahead)$/i.test(s.title));
    // No table of the note is lost: one the AI left out joins the section named like the heading above it, or comes
    // in as a section of its own, in the note's order.
    for (const [i, b] of content.blocks.entries()) {
      if (!/<table\b/i.test(b) || used.has(i) || (fill.next.length && /<table\b[^>]*\bactions\b/i.test(b))) continue;
      let h = '';
      for (let j = i - 1; j >= 0 && !h; j--) if (headingOnly(content.blocks[j])) h = plainText(content.blocks[j]);
      const home = h ? fill.sections.find((s) => s.title.toLowerCase().includes(h.toLowerCase()) || h.toLowerCase().includes(s.title.toLowerCase())) : undefined;
      used.add(i);
      if (home) {
        home.blocks = [...(home.blocks ?? []), `b${i + 1}`];
        if (home.show === 'text') home.show = 'table';
        continue;
      }
      const at = fill.sections.findIndex((s) => (s.blocks ?? []).some((r) => Number(r.slice(1)) - 1 > i));
      const sec: TSection = { title: clampWords(h || 'The numbers', wordLimits.sectionTitle), blocks: [`b${i + 1}`], show: 'table' };
      if (at < 0) fill.sections.push(sec);
      else fill.sections.splice(at, 0, sec);
    }
  }
  if (kind.id === 'slides') {
    const slides: TSlide[] = [];
    for (const [i, sv] of asArray(raw.slides).slice(0, 10).entries()) {
      const o = obj(sv);
      const type = SLIDE_TYPES.find((t) => t === o.type) ?? 'points';
      const s: TSlide = { type, headline: limit(`slide ${i + 1} headline`, o.headline, wordLimits.headline + 3, 200) };
      if (!s.headline) continue;
      const label = clampWords(clean(o.label, 60), wordLimits.label);
      if (label) s.label = label;
      const t = limit(`slide ${i + 1} text`, o.text, wordLimits.slideText, 400);
      if (t) s.text = t;
      const pts = asArray(o.points).slice(0, 4).map((p) => clampWords(clean(p, 200), wordLimits.slidePoint + 2)).filter(Boolean);
      if (pts.length) s.points = pts;
      const fig = o.figure ? figure(o.figure, `slide ${i + 1} figure`) : null;
      if (fig) s.figure = fig;
      const ch = o.chart ? chart(o.chart, `slide ${i + 1} chart`) : undefined;
      if (ch) s.chart = ch;
      const side = (v: unknown) => {
        const so = obj(v);
        const title = clampWords(clean(so.title, 80), 5);
        const points = asArray(so.points).slice(0, 4).map((p) => clampWords(clean(p, 200), wordLimits.slidePoint + 2)).filter(Boolean);
        return title || points.length ? { title, points } : undefined;
      };
      const l = side(o.left);
      const r = side(o.right);
      if (l) s.left = l;
      if (r) s.right = r;
      const st = steps(o.steps);
      if (st.length) s.steps = st;
      const bl = refs(o.blocks, `slide ${i + 1}`);
      if (bl.length) s.blocks = bl.slice(0, 1);
      const sq = o.quote ? quote(o.quote) : undefined;
      if (sq) s.quote = sq;
      // A slide whose type has nothing to show becomes the plainest that does.
      if (s.type === 'number' && !s.figure) s.type = s.points?.length ? 'points' : 'statement';
      if (s.type === 'chart' && (!s.chart || s.chart.bars.length < 3)) s.type = s.points?.length ? 'points' : 'statement';
      if (s.type === 'comparison' && !(s.left && s.right)) s.type = s.points?.length ? 'points' : 'statement';
      if (s.type === 'timeline' && (!s.steps || s.steps.length < 2)) s.type = s.points?.length ? 'points' : 'statement';
      if (s.type === 'table' && !s.blocks?.some((b) => /<table\b/i.test(content.blocks[Number(b.slice(1)) - 1] ?? ''))) s.type = s.points?.length ? 'points' : 'statement';
      if (s.type === 'quote' && !s.quote) s.type = 'statement';
      slides.push(s);
    }
    if (slides.length < 3) issues.push(`there are too few slides: write 5 to 8`);
    fill.slides = slides;
  } else if (!fill.sections.length && kind.id !== 'poster') issues.push('there are no sections');
  if (kind.id === 'proposal' && !fill.decision) issues.push('a proposal needs its decision: what is being asked for');
  return { fill, issues, invented };
}

/** Whatever the fill holds that the note does not back is taken out (after a repair turn that didn't fix it). */
export function dropInvented(fill: TemplateFill, content: BrandContent): TemplateFill {
  const pool = noteNumbers(content);
  const ok = (s?: string) => !s || numbersIn(s).every((n) => known(n, pool));
  const fig = (f?: TFigure): TFigure | undefined => (f && ok(f.value) ? { ...f, delta: ok(f.delta) ? f.delta : undefined } : undefined);
  return {
    ...fill,
    figures: fill.figures.map(fig).filter((f): f is TFigure => !!f),
    sections: fill.sections.map((s) => ({ ...s, figure: fig(s.figure), chart: s.chart && s.chart.bars.every((b) => known(b.value, pool)) ? s.chart : undefined })),
    slides: fill.slides?.map((s) => ({ ...s, figure: fig(s.figure), chart: s.chart && s.chart.bars.every((b) => known(b.value, pool)) ? s.chart : undefined })),
  };
}

// ── Choosing the layout ──────────────────────────────────────────────────────────────────────────────────────────────

const hasTable = (content: BrandContent, refs: string[] = []) => refs.some((r) => /<table\b/i.test(content.blocks[Number(r.slice(1)) - 1] ?? ''));

/** The variant that suits a fill: the person's or the AI's when it is one of the kind's, else chosen from the content. */
export function chooseVariant(kind: DesignKindInfo, fill: TemplateFill, content: BrandContent): string {
  const list = VARIANTS[kind.id];
  if (fill.variant && list.includes(fill.variant)) return fill.variant;
  const words = [fill.dek, ...fill.sections.flatMap((s) => [s.lead, ...(s.points ?? [])])].join(' ');
  const tables = fill.sections.some((s) => hasTable(content, s.blocks) || s.chart);
  switch (kind.id) {
    case 'one-pager':
      if (fill.decision && fill.figures.length < 3) return 'decision';
      if (fill.figures.length >= 2 && tables) return 'numbers';
      return wordCount(words) < 120 && fill.decision ? 'decision' : 'story';
    case 'handout':
      return fill.figures.length < 2 && (fill.next.length >= 3 || fill.sections.some((s) => s.timeline)) ? 'steps' : 'figures';
    case 'poster':
      return wordCount(fill.headline) <= 6 ? 'colour' : 'paper';
    default:
      return list[0];
  }
}

/** The next variant to try when one didn't come out well (the judge's gate, a page left empty). */
export const nextVariant = (kind: DesignKind, current: string): string | null => {
  const list = VARIANTS[kind];
  const i = list.indexOf(current);
  return list.length > 1 ? list[(i + 1) % list.length] : null;
};

// ── Rendering ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface TemplateCtx {
  kind: DesignKindInfo;
  content: BrandContent;
  brandName: string;
  /** The cover's treatment: paper, a band of the brand colour across the top, or the whole page in it. */
  cover: 'paper' | 'band' | 'colour';
  variant: string;
  /** Copy trimmed by the page's measure (each step leaves out a little more). */
  trim?: number;
}

const e = (s: unknown) => esc(String(s ?? ''));
/** The small label: the AI's, else the note's own (a plain "Note" says nothing), else the kind. */
const labelOf = (fill: TemplateFill, ctx: TemplateCtx) => fill.label || (ctx.content.label && ctx.content.label !== 'Note' ? ctx.content.label : ctx.kind.name);
const logo = (role: 'primary' | 'onDark', mm: number) => `<nv-logo role="${role}" style="height:${mm}mm"></nv-logo>`;
const footer = (ctx: TemplateCtx) => `<footer class="nv-foot"><span>${e(ctx.content.foot || ctx.brandName || ctx.content.title)}</span><nv-page-number></nv-page-number></footer>`;
const sizes = (list: number[]) => `data-sizes="${list.join(',')}"`;

function fig(f: TFigure, cls = ''): string {
  return `<div${cls ? ` class="${cls}"` : ''}><b class="t-fig-v">${e(f.value)}</b><span class="t-fig-l">${e(f.label)}</span>${f.delta ? `<small class="t-fig-d">${e(f.delta)}</small>` : ''}</div>`;
}
const figs = (list: TFigure[], cls = '') => (list.length ? `<div class="t-figs t-n${list.length}${cls ? ` ${cls}` : ''}">${list.map((f) => fig(f)).join('')}</div>` : '');

function bars(c: TChart, cls = ''): string {
  const max = Math.max(...c.bars.map((b) => b.value), 1);
  return `<figure class="t-chart${cls ? ` ${cls}` : ''}">${c.title ? `<figcaption class="t-label">${e(c.title)}</figcaption>` : ''}<div class="bars">${c.bars.map((b, i) => `<div class="bar${i === c.bars.findIndex((x) => x.value === max) ? ' t-max' : ''}" style="--v:${(b.value / max).toFixed(3)}"><span>${e(b.label)}</span><b>${e(b.text ?? b.value)}</b></div>`).join('')}</div></figure>`;
}
const timeline = (steps: TStep[], cls = '') => `<ol class="timeline t-timeline${cls ? ` ${cls}` : ''}">${steps.map((s) => `<li><b>${e(s.when)}</b>${e(s.what)}</li>`).join('')}</ol>`;
const quoteHtml = (q: TQuote, cls = '') => `<blockquote class="pull t-quote${cls ? ` ${cls}` : ''}"><p>${e(q.text)}</p>${q.cite ? `<cite>${e(q.cite)}</cite>` : ''}</blockquote>`;
const points = (list?: string[]) => (list?.length ? `<ul class="t-points">${list.map((p) => `<li>${e(p)}</li>`).join('')}</ul>` : '');
const blocks = (refs?: string[], cls = '') => (refs ?? []).map((r) => `<nv-block ref="${r}"${cls ? ` class="${cls}"` : ''}></nv-block>`).join('');

function nextTable(next: TNext[], cls = ''): string {
  if (!next.length) return '';
  const who = next.some((n) => n.who);
  const when = next.some((n) => n.when);
  return `<table class="t-next${cls ? ` ${cls}` : ''}"><thead><tr><th>What</th>${who ? '<th>Who</th>' : ''}${when ? '<th>When</th>' : ''}</tr></thead><tbody>${next.map((n) => `<tr><td>${e(n.what)}</td>${who ? `<td>${e(n.who ?? '')}</td>` : ''}${when ? `<td>${e(n.when ?? '')}</td>` : ''}</tr>`).join('')}</tbody></table>`;
}

/** The meta row of a cover: what the AI gave, else what the note knows (its subtitle lines, people). */
function metaRow(fill: TemplateFill, ctx: TemplateCtx): string {
  const items = fill.meta?.length ? fill.meta : [...ctx.content.sub.slice(0, 2).map((s, i) => ({ label: i ? 'When' : 'About', value: s })), ...ctx.content.people.slice(0, 1).map((p) => ({ label: p.label, value: p.names.slice(0, 4).join(', ') }))];
  const row = items.slice(0, 3);
  if (ctx.brandName && row.length < 3 && !row.some((m) => m.value === ctx.brandName)) row.push({ label: 'From', value: ctx.brandName });
  return row.length ? `<dl class="t-meta">${row.map((m) => `<div><dt>${e(m.label)}</dt><dd>${e(m.value)}</dd></div>`).join('')}</dl>` : '';
}

/** Display sizes for a headline by its length: short ones set enormous, long ones a step or two down. */
function displaySizes(text: string, page: 'cover' | 'poster' | 'slide' | 'page'): number[] {
  const n = text.length;
  if (page === 'poster') return n <= 44 ? [104, 80, 60] : n <= 72 ? [80, 60, 44] : [60, 44, 32];
  if (page === 'slide') return n <= 28 ? [80, 60, 44] : n <= 56 ? [60, 44, 32] : [44, 32, 24];
  if (page === 'cover') return n <= 22 ? [104, 80, 60] : n <= 50 ? [80, 60, 44] : [60, 44, 32];
  // A headline never drops below 32pt to make room: the words are trimmed instead (design-studio's settle step).
  return n <= 56 ? [44, 32] : [32];
}

function cover(fill: TemplateFill, ctx: TemplateCtx): string {
  const treat = ctx.cover;
  const onColour = treat === 'colour';
  const label = labelOf(fill, ctx);
  return `<section class="page t-page t-cover t-cover-${treat}">
<header class="t-cover-top">${logo(onColour || treat === 'band' ? 'onDark' : 'primary', 10)}<span class="t-label">${e(label)}</span></header>
<div class="t-cover-body">${treat === 'paper' ? '<div class="t-rule"></div>' : ''}<h1 class="t-display" data-fit="4" ${sizes(displaySizes(fill.headline, 'cover'))}>${e(fill.headline)}</h1>${fill.dek ? `<p class="t-dek">${e(fill.dek)}</p>` : ''}</div>
${metaRow(fill, ctx)}
</section>`;
}

const runHead = (ctx: TemplateCtx) => `<header class="t-run"><span>${e(ctx.content.title)}</span><span>${e(ctx.brandName || (ctx.content.label && ctx.content.label !== 'Note' ? ctx.content.label : ctx.kind.name))}</span></header>`;

function summaryPage(fill: TemplateFill, ctx: TemplateCtx): string {
  const proposal = ctx.kind.id === 'proposal';
  const title = proposal && fill.decision ? fill.decision : fill.summary?.title || fill.dek || fill.headline;
  const said = (title || '').toLowerCase().replace(/\W+/g, ' ').trim();
  const raw = fill.summary?.text || (proposal ? fill.dek : '');
  // The lead never repeats the title above it.
  const text = raw && !raw.toLowerCase().replace(/\W+/g, ' ').trim().startsWith(said.slice(0, 60)) ? raw : '';
  const [hero, ...rest] = fill.figures;
  const findings = fill.findings.slice(0, 3);
  if (!(hero && (findings.length >= 2 || text)) && findings.length < 3) return '';
  return `<section class="page t-page t-fixed t-summary" data-grow-max="2.6">
${runHead(ctx)}
<p class="t-label">${proposal ? 'The proposal' : 'Summary'}</p>
<h1 class="t-h1" data-fit="3" ${sizes(title.length > 70 ? [24, 18] : [32, 24])}>${e(title)}</h1>
${text ? `<p class="t-lead">${e(text)}</p>` : ''}
${hero ? `<div class="t-hero-band${rest.length ? '' : ' t-solo'}"><div class="t-hero"><b class="t-hero-v">${e(hero.value)}</b><span class="t-fig-l">${e(hero.label)}</span>${hero.delta ? `<small class="t-fig-d">${e(hero.delta)}</small>` : ''}</div>${rest.length ? figs(rest, 't-figs-side') : ''}</div>` : ''}
${findings.length ? `<div class="t-findings t-n${findings.length}${hero ? '' : ' t-rows'}">${proposal ? '<p class="t-label t-findings-label">Why</p>' : ''}${findings.map((f) => `<div><h3>${e(f.title)}</h3><p>${e(f.text)}</p></div>`).join('')}</div>` : ''}
${footer(ctx)}
</section>`;
}

/** A section of a running document: its opener, an optional margin figure, then what it shows. */
function flowSection(s: TSection, ctx: TemplateCtx, i: number, shown: TFigure[] = []): string {
  // A lead that the section's first paragraph already says is left out; so is a margin figure the summary already shows.
  const first = s.blocks?.[0] ? plainText(ctx.content.blocks[Number(s.blocks[0].slice(1)) - 1] ?? '') : '';
  const lead = s.lead && !(first && repeats(s.lead, first) >= 0.75) ? s.lead : '';
  const opener = `<div class="t-open${i === 0 ? ' t-first' : ''}"><h2>${e(s.title)}</h2>${lead ? `<p class="t-lead">${e(lead)}</p>` : ''}</div>`;
  const note = s.figure && !shown.some((f) => f.value === s.figure!.value) ? `<aside class="t-note t-keep">${fig(s.figure)}</aside>` : '';
  const body: string[] = [];
  if (s.show === 'chart' && s.chart) body.push(bars(s.chart));
  if (s.show === 'timeline' && s.timeline) body.push(timeline(s.timeline));
  if (s.points?.length && !(s.blocks?.length)) body.push(points(s.points));
  for (const r of s.blocks ?? []) body.push(blocks([r], hasTable(ctx.content, [r]) ? 't-table' : ''));
  return opener + note + body.join('');
}

function closing(fill: TemplateFill, ctx: TemplateCtx, decided = false): string {
  // A proposal whose summary page already leads with the decision closes on the steps alone (said once is enough).
  const decision = decided && fill.next.length ? '' : fill.decision;
  if (!decision && !fill.next.length && !fill.quote) return '';
  const proposal = ctx.kind.id === 'proposal';
  return `<div class="t-close"><h2>${fill.next.length ? 'What happens next' : proposal ? 'The decision' : 'Where this leaves us'}</h2>${decision ? `<p class="t-label">${proposal ? 'The ask' : 'Decision'}</p><p class="callout t-decision">${e(decision)}</p>` : ''}${nextTable(fill.next)}${fill.quote ? quoteHtml(fill.quote, 't-close-quote') : ''}</div>`;
}

function reportPages(fill: TemplateFill, ctx: TemplateCtx): string {
  const summary = summaryPage(fill, ctx);
  const proposal = ctx.kind.id === 'proposal';
  const decided = !!summary && proposal && !!fill.decision;
  // The decision said on the summary page is not said again by a section of its own.
  const secs = decided ? fill.sections.filter((s) => !(/^(the )?(ask|decision|recommendation|proposal)$/i.test(s.title.trim()) && !hasTable(ctx.content, s.blocks))) : fill.sections;
  const sections = (secs.length ? secs : fill.sections).map((s, i) => flowSection(s, ctx, i, summary ? fill.figures : [])).join('\n');
  const flow = `<section class="flow t-flow" data-head="${e(ctx.content.title)}" data-side="${e(ctx.brandName || fill.label || ctx.kind.name)}">${sections}${closing(fill, ctx, decided)}</section>`;
  return [cover(fill, ctx), summary, flow].filter(Boolean).join('\n');
}

/** The top of a fixed page: the logo or the business name, and the label. */
const top = (fill: TemplateFill, ctx: TemplateCtx) => `<header class="t-top">${logo('primary', 9)}<span class="t-label">${e(labelOf(fill, ctx))}</span></header>`;

function sectionBlock(s: TSection, ctx: TemplateCtx, h = 'h2'): string {
  const body = s.show === 'chart' && s.chart ? bars(s.chart) : s.show === 'timeline' && s.timeline ? timeline(s.timeline, 't-vertical') : '';
  const table = (s.blocks ?? []).filter((r) => hasTable(ctx.content, [r])).slice(0, 1);
  // A table says what its points would: the points step aside for it.
  return `<div class="t-sec"><${h}>${e(s.title)}</${h}>${s.lead ? `<p>${e(s.lead)}</p>` : ''}${table.length ? '' : points(s.points)}${body}${blocks(table, 't-table')}</div>`;
}

/** The side column of a one-pager or handout: the best thing the fill has to show beside the words. */
function sideOf(fill: TemplateFill, ctx: TemplateCtx, sections: TSection[], figures?: TFigure[]): { html: string; used: TSection | null } {
  // A chart sits in the side column; a table never does (it needs the width).
  const data = sections.find((s) => s.show === 'chart' && s.chart && !hasTable(ctx.content, s.blocks));
  if (data) return { html: sectionBlock(data, ctx, 'h2'), used: data };
  if (fill.quote) return { html: quoteHtml(fill.quote), used: null };
  if (figures?.length) return { html: figs(figures, 't-figs-stack'), used: null };
  // Findings that only repeat a section's own heading say nothing new beside it.
  const titles = new Set(fill.sections.map((s) => s.title.toLowerCase()));
  const fresh = fill.findings.filter((f) => !titles.has(f.title.toLowerCase()));
  if (fresh.length) return { html: `<div class="t-sec"><h2>In short</h2>${fresh.map((f) => `<div class="t-finding"><h3>${e(f.title)}</h3><p>${e(f.text)}</p></div>`).join('')}</div>`, used: null };
  return { html: '', used: null };
}

function onePager(fill: TemplateFill, ctx: TemplateCtx): string {
  const v = ctx.variant;
  const secs = fill.sections.slice(0, Math.max(1, 3 - (ctx.trim ?? 0)));
  const hero = v === 'numbers' ? fill.figures[0] : undefined;
  const all = v === 'numbers' ? fill.figures.slice(1) : fill.figures;
  const side = sideOf(fill, ctx, secs, all);
  const main = secs.filter((s) => s !== side.used);
  const figures = side.html.includes('t-figs-stack') ? [] : all;
  const decision = fill.decision ? `<div class="t-decide"><p class="t-label">Decision</p><p class="callout t-decision">${e(fill.decision)}</p></div>` : '';
  const head = hero
    ? `<div class="t-headline-hero"><div class="t-hero"><b class="t-hero-v">${e(hero.value)}</b><span class="t-fig-l">${e(hero.label)}</span>${hero.delta ? `<small class="t-fig-d">${e(hero.delta)}</small>` : ''}</div><div><h1 class="t-h1" data-fit="3" ${sizes([32, 24])}>${e(fill.headline)}</h1>${fill.dek ? `<p class="t-lead">${e(fill.dek)}</p>` : ''}</div></div>`
    : `<h1 class="t-h1" data-fit="3" ${sizes(displaySizes(fill.headline, 'page'))}>${e(fill.headline)}</h1>${fill.dek ? `<p class="t-lead">${e(fill.dek)}</p>` : ''}`;
  return `<section class="page t-page t-fixed t-one t-v-${v}" data-grow-max="1.8">
${top(fill, ctx)}
${head}
${v === 'decision' ? decision : ''}
${figs(figures)}
<div class="t-cols${side.html ? '' : ' t-single'}"><div class="t-main">${main.map((s) => sectionBlock(s, ctx)).join('')}</div>${side.html ? `<aside class="t-side">${side.html}</aside>` : ''}</div>
${v !== 'decision' && fill.decision ? decision : ''}
${fill.next.length ? `<div class="t-next-wrap"><h2>Next steps</h2>${nextTable(fill.next.slice(0, 4))}</div>` : ''}
${footer(ctx)}
</section>`;
}

function handout(fill: TemplateFill, ctx: TemplateCtx): string {
  const secs = fill.sections.slice(0, Math.max(2, 4 - (ctx.trim ?? 0)));
  const steps = secs.find((s) => s.timeline)?.timeline ?? (fill.next.length >= 3 ? fill.next.map((n) => ({ when: n.when || n.who || '', what: n.what })).filter((s) => s.when) : []);
  // The steps front needs steps with their times; without them it is the figures front.
  const v = ctx.variant === 'steps' && steps.length < 2 ? 'figures' : ctx.variant;
  // The front carries the headline and the figures, so it takes fewer sections when there are few to share.
  const shows = v === 'steps' ? steps.length >= 2 : fill.figures.length > 0;
  const split = secs.length >= 4 || !shows ? 2 : 1;
  const first = secs.slice(0, split);
  const rest = secs.slice(split);
  const side = sideOf(fill, ctx, rest.length ? rest : secs.slice(1));
  const restMain = rest.filter((s) => s !== side.used);
  const p1 = `<section class="page t-page t-fixed t-hand t-hand-1 t-v-${v}" data-grow-max="2.6">
${top(fill, ctx)}
<h1 class="t-h1" data-fit="3" ${sizes(displaySizes(fill.headline, 'page'))}>${e(fill.headline)}</h1>
${fill.dek ? `<p class="t-lead">${e(fill.dek)}</p>` : ''}
${v === 'steps' && steps.length >= 2 ? timeline(steps.slice(0, 5), 't-wide') : figs(fill.figures)}
<div class="t-cols ${first.length > 1 ? 't-even' : 't-single'}">${first.filter((s) => s !== side.used).map((s) => sectionBlock(s, ctx)).join('')}</div>
${footer(ctx)}
</section>`;
  // A light back page (a short note) sets its words a size up, as the front does, rather than leave half a page bare.
  const backWords = restMain.reduce((n, s) => n + wordCount([s.title, s.lead ?? '', ...(s.points ?? [])].join(' ')) + (hasTable(ctx.content, s.blocks) ? 40 : 0), 0) + fill.next.reduce((n, x) => n + wordCount(x.what), 0) + (side.html ? 60 : 0);
  const p2 = `<section class="page t-page t-fixed t-hand t-hand-2${backWords < 140 ? ' t-roomy' : ''}" data-grow-max="${backWords < 140 ? 3.4 : 2.6}">
${runHead(ctx)}
${v === 'steps' && steps.length >= 2 && fill.figures.length ? figs(fill.figures) : ''}
<div class="t-cols${side.html ? '' : ' t-single'}"><div class="t-main">${restMain.map((s) => sectionBlock(s, ctx)).join('') || (fill.findings.length ? fill.findings.map((f) => `<div class="t-sec"><h2>${e(f.title)}</h2><p>${e(f.text)}</p></div>`).join('') : '')}</div>${side.html ? `<aside class="t-side">${side.html}</aside>` : ''}</div>
${fill.decision ? `<div class="t-decide"><p class="t-label">Decision</p><p class="callout t-decision">${e(fill.decision)}</p></div>` : ''}
${fill.next.length ? `<div class="t-next-wrap"><h2>What happens next</h2>${nextTable(fill.next.slice(0, 5))}</div>` : ''}
${footer(ctx)}
</section>`;
  return p1 + '\n' + p2;
}

function poster(fill: TemplateFill, ctx: TemplateCtx): string {
  const v = ctx.variant;
  // The hero number is one the headline does not already say.
  const hero = fill.figures.find((f) => !fill.headline.includes(f.value));
  const act = fill.decision || fill.next[0]?.what || '';
  const when = fill.next[0]?.when || ctx.content.sub[0] || '';
  return `<section class="page t-page t-fixed t-poster t-poster-${v}" data-grow-max="2.4">
<header class="t-cover-top">${logo(v === 'colour' ? 'onDark' : 'primary', 12)}<span class="t-label">${e(labelOf(fill, ctx))}</span></header>
<div class="t-poster-body">${v === 'paper' ? '<div class="t-rule"></div>' : ''}<h1 class="t-display" data-fit="4" ${sizes(displaySizes(fill.headline, 'poster'))}>${e(fill.headline)}</h1>${fill.dek ? `<p class="t-dek">${e(fill.dek)}</p>` : ''}</div>
${hero ? `<div class="t-poster-hero"><b class="t-hero-v">${e(hero.value)}</b><span class="t-fig-l">${e(hero.label)}</span></div>` : ''}
${act ? `<div class="t-poster-act"><p class="t-act">${e(act)}</p>${when ? `<p class="t-when">${e(when)}</p>` : ''}</div>` : ''}
</section>`;
}

// ── Slides ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const slideFoot = (ctx: TemplateCtx) => `<footer class="nv-foot"><span>${e(ctx.brandName || ctx.content.title)}</span><nv-page-number></nv-page-number></footer>`;
const slideHead = (s: TSlide) => `<header class="t-slide-head">${s.label ? `<p class="t-label">${e(s.label)}</p>` : ''}<h2 class="t-slide-h" data-fit="2" ${sizes(s.headline.length > 60 ? [24, 18] : [32, 24])}>${e(s.headline)}</h2></header>`;

function slideBody(s: TSlide): string {
  switch (s.type) {
    case 'number':
      return `<div class="t-s-number${s.text || s.points?.length ? '' : ' t-solo'}"><div class="t-hero"><b class="t-hero-v">${e(s.figure!.value)}</b><span class="t-fig-l">${e(s.figure!.label)}</span>${s.figure!.delta ? `<small class="t-fig-d">${e(s.figure!.delta)}</small>` : ''}</div><div class="t-s-side">${s.text ? `<p>${e(s.text)}</p>` : ''}${points(s.points)}</div></div>`;
    case 'chart':
      return `<div class="t-s-chart">${bars(s.chart!)}${s.text ? `<p class="t-caption">${e(s.text)}</p>` : ''}</div>`;
    case 'comparison':
      return `<div class="t-s-compare${(s.left!.points?.length ?? 0) + (s.right!.points?.length ?? 0) <= 2 ? ' t-few' : ''}"><div><h3>${e(s.left!.title)}</h3>${points(s.left!.points)}</div><div class="t-s-pick"><h3>${e(s.right!.title)}</h3>${points(s.right!.points)}</div></div>`;
    case 'timeline':
      return `<div class="t-s-timeline">${timeline(s.steps!.slice(0, 5))}${s.text ? `<p class="t-caption">${e(s.text)}</p>` : ''}</div>`;
    case 'table':
      return `<div class="t-s-table">${blocks(s.blocks, 't-table')}${s.text ? `<p class="t-caption">${e(s.text)}</p>` : ''}</div>`;
    case 'points':
      if (!s.points?.length) return `<div class="t-s-points"><p class="t-s-big">${e(s.text ?? '')}</p></div>`;
      // Two to four short points stand side by side, each under its own rule, in the slide's larger reading size.
      if (s.points.length >= 2 && s.points.length <= 4 && s.points.every((p) => wordCount(p) <= 18))
        return `<div class="t-s-points t-s-row">${s.text ? `<p class="t-s-text">${e(s.text)}</p>` : ''}<ul class="t-s-cols t-n${s.points.length}">${s.points.map((p) => `<li>${e(p)}</li>`).join('')}</ul></div>`;
      return `<div class="t-s-points">${s.text ? `<p class="t-s-text">${e(s.text)}</p>` : ''}${points(s.points)}</div>`;
    default:
      return `<div class="t-s-points">${s.text ? `<p class="t-s-text">${e(s.text)}</p>` : ''}${points(s.points)}</div>`;
  }
}

function slides(fill: TemplateFill, ctx: TemplateCtx): string {
  const out: string[] = [];
  const label = labelOf(fill, ctx);
  const meta = fill.meta?.length ? fill.meta : ctx.content.sub.slice(0, 2).map((s, i) => ({ label: i ? 'When' : 'About', value: s }));
  out.push(`<section class="page t-slide t-fixed t-title">
<header class="t-cover-top">${logo('onDark', 10)}<span class="t-label">${e(label)}</span></header>
<div class="t-title-body"><h1 class="t-display" data-fit="3" ${sizes(displaySizes(fill.headline, 'slide'))}>${e(fill.headline)}</h1>${fill.dek ? `<p class="t-dek">${e(fill.dek)}</p>` : ''}</div>
${meta.length ? `<dl class="t-meta">${meta.slice(0, 3).map((m) => `<div><dt>${e(m.label)}</dt><dd>${e(m.value)}</dd></div>`).join('')}</dl>` : ''}
</section>`);
  for (const s of fill.slides ?? []) {
    if (s.type === 'statement' || s.type === 'quote' || (s.type === 'points' && !s.points?.length)) {
      const words = s.type === 'quote' && s.quote ? s.quote : null;
      out.push(`<section class="page t-slide t-fixed t-statement">
${s.label ? `<p class="t-label">${e(s.label)}</p>` : ''}
${words ? `<blockquote class="t-s-quote"><p data-fit="4" ${sizes([32, 24])}>${e(words.text)}</p>${words.cite ? `<cite>${e(words.cite)}</cite>` : ''}</blockquote>` : `<h2 class="t-s-statement" data-fit="3" ${sizes(s.headline.length > 60 ? [32, 24] : [44, 32])}>${e(s.headline)}</h2>${s.text ? `<p class="t-s-text">${e(s.text)}</p>` : ''}`}
${slideFoot(ctx)}
</section>`);
      continue;
    }
    out.push(`<section class="page t-slide t-fixed t-s-${s.type}-slide" data-grow-max="1.6">
${slideHead(s)}
<div class="t-slide-body">${slideBody(s)}</div>
${slideFoot(ctx)}
</section>`);
  }
  // Steps already shown on a slide of their own (the note's actions table) are not shown twice: the close keeps the decision.
  const stepsShown = (fill.slides ?? []).some((s) => (s.blocks ?? []).some((r) => /<table\b[^>]*\bactions\b/i.test(ctx.content.blocks[Number(r.slice(1)) - 1] ?? '')));
  const closeSteps = stepsShown ? [] : fill.next;
  if (fill.decision && !closeSteps.length) {
    // The decision alone closes like a statement: set big, on its own.
    out.push(`<section class="page t-slide t-fixed t-statement t-closing">
<p class="t-label">The decision</p>
<h2 class="t-s-statement" data-fit="3" ${sizes(fill.decision.length > 60 ? [32, 24] : [44, 32])}>${e(fill.decision)}</h2>
${slideFoot(ctx)}
</section>`);
  } else if (closeSteps.length) {
    out.push(`<section class="page t-slide t-fixed t-closing" data-grow-max="1.6">
<header class="t-slide-head"><p class="t-label">${closeSteps.length ? 'Next steps' : 'The decision'}</p><h2 class="t-slide-h" data-fit="2" ${sizes((fill.decision ?? '').length > 70 ? [24, 18] : [32, 24])}>${e(fill.decision || 'What happens next')}</h2></header>
<div class="t-slide-body">${nextTable(closeSteps.slice(0, 5))}</div>
${slideFoot(ctx)}
</section>`);
  }
  return out.join('\n');
}

/** The pages for a fill: HTML sections the page script places, measures and prints (src/shared/design-doc.ts). */
export function renderTemplate(fill: TemplateFill, ctx: TemplateCtx): string {
  switch (ctx.kind.id) {
    case 'report':
    case 'proposal':
      return reportPages(fill, ctx);
    case 'one-pager':
      return onePager(fill, ctx);
    case 'handout':
      return handout(fill, ctx);
    case 'poster':
      return poster(fill, ctx);
    case 'slides':
      return slides(fill, ctx);
  }
}

/** A fill trimmed one step (a fixed page that ran over): the longest section loses its last point, then a section goes. */
export function trimFill(fill: TemplateFill): TemplateFill {
  const f: TemplateFill = JSON.parse(JSON.stringify(fill));
  const longest = [...f.sections].sort((a, b) => (b.points?.length ?? 0) - (a.points?.length ?? 0))[0];
  if (longest?.points && longest.points.length > 2) longest.points.pop();
  else if (f.next.length > 3) f.next.pop();
  else if (f.sections.length > 2) f.sections.pop();
  else if (f.findings.length > 2) f.findings.pop();
  else if (f.figures.length > 2) f.figures.pop();
  else if (f.sections.some((s) => s.points?.length)) f.sections.forEach((s) => s.points?.splice(1));
  else if (f.dek && wordCount(f.dek) > 14) f.dek = clampWords(f.dek, 14);
  for (const s of f.slides ?? []) if (s.points && s.points.length > 3) s.points.pop();
  return f;
}

// ── A fill from the note alone ───────────────────────────────────────────────────────────────────────────────────────

const firstSentence = (s: string, words: number) => clampWords((/^(.+?[.!?])(\s|$)/.exec(s)?.[1] ?? s).trim(), words);

/** A fill made from the note alone, with no AI: its title, its sections by heading, its lists and tables. */
export function fillFromNote(kind: DesignKindInfo, content: BrandContent): TemplateFill {
  const sections: TSection[] = [];
  let cur: TSection | null = null;
  let intro = '';
  const firstText = new Map<TSection, string>();
  const listItems = (html: string) => [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => plainText(m[1]));
  for (const [i, b] of content.blocks.entries()) {
    if (headingOnly(b)) {
      cur = { title: clampWords(plainText(b), wordLimits.sectionTitle), show: 'text' };
      sections.push(cur);
      continue;
    }
    const text = plainText(b);
    if (!cur) {
      if (!intro && text) intro = text;
      continue;
    }
    if (/<table\b[^>]*\bactions\b/i.test(b)) {
      // A note's next steps come in as an actions table: its rows are the points (what, who, when).
      cur.points = [...b.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => plainText(c[1]))).filter((r) => r.length > 1 && r[1]).map((r) => clampWords(r[1], wordLimits.point + 4));
    } else if (/<table\b/i.test(b)) {
      cur.blocks = [...(cur.blocks ?? []), `b${i + 1}`];
      cur.show = 'table';
    } else if (/<[uo]l\b/i.test(b)) {
      cur.points = [...(cur.points ?? []), ...listItems(b).map((p) => clampWords(p, wordLimits.point + 4))].slice(0, 4);
      if (kind.id === 'report' || kind.id === 'proposal') cur.blocks = [...(cur.blocks ?? []), `b${i + 1}`];
    } else if (kind.id === 'report' || kind.id === 'proposal') {
      cur.blocks = [...(cur.blocks ?? []), `b${i + 1}`];
    } else if (!cur.lead) cur.lead = firstSentence(text, wordLimits.lead);
    if (text && !firstText.has(cur) && !/<(table|[uo]l)\b/i.test(b)) firstText.set(cur, text);
  }
  const nextSec = sections.find((s) => /next|action|plan|step/i.test(s.title));
  const next = (nextSec?.points ?? []).slice(0, 4).map((p) => ({ what: clampWords(p, wordLimits.nextWhat + 8) }));
  const body = sections.filter((s) => s !== nextSec);
  const pages = kind.id === 'report' || kind.id === 'proposal';
  const keep = pages ? body : body.slice(0, kind.id === 'one-pager' ? 3 : 4).map((s) => ({ ...s, blocks: s.blocks?.filter((r) => hasTable(content, [r])).slice(0, 1) }));
  const figures = content.figures.slice(0, MAX_FIGURES[kind.id]).map((f) => ({ value: f.value, label: clampWords(f.label, wordLimits.figureLabel) }));
  const findings = body.slice(0, 3).map((s) => ({ title: s.title, text: clampWords(s.lead ?? firstText.get(s) ?? s.points?.[0] ?? '', wordLimits.findingText) })).filter((f) => f.text);
  const fill: TemplateFill = {
    headline: clampWords(content.title, wordLimits.headline),
    label: content.label && content.label !== 'Note' ? content.label : kind.name,
    dek: intro ? firstSentence(intro, wordLimits.dek) : content.sub[0],
    figures,
    findings,
    sections: keep,
    next,
    summary: intro ? { title: clampWords(content.title, wordLimits.headline), text: clampWords(intro, wordLimits.summaryText) } : undefined,
  };
  const askSec = body.find((s) => /ask|decision|propos|recommend/i.test(s.title));
  if (kind.id === 'proposal') fill.decision = firstSentence((askSec && (firstText.get(askSec) ?? askSec.lead)) || intro || content.title, wordLimits.decision);
  if (kind.id === 'slides') {
    const ss: TSlide[] = [];
    if (fill.dek) ss.push({ type: 'statement', headline: clampWords(fill.dek, wordLimits.headline + 3) });
    if (figures[0]) ss.push({ type: 'number', headline: clampWords(body[0]?.title ?? content.title, wordLimits.headline + 3), figure: figures[0], points: body[0]?.points?.slice(0, 3) });
    for (const s of body.slice(figures[0] ? 1 : 0, 6)) {
      const table = s.blocks?.find((r) => hasTable(content, [r]));
      if (table) ss.push({ type: 'table', headline: s.title, blocks: [table] });
      else ss.push({ type: 'points', headline: s.title, text: s.lead && !s.points?.length ? s.lead : undefined, points: s.points?.slice(0, 4) });
    }
    fill.slides = ss.slice(0, 7);
  }
  return fill;
}

// ── The look ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The templates' styles (added to every designed page beside the parts; the AI's own layouts never use these classes
 * unless shown them). Sizes come from the type scale (--fs-0 7.5pt to --fs-10 104pt); var(--g) is the spacing factor
 * the page script grows a fixed page by until it is full (and --gt a gentler one for display type).
 */
export const TEMPLATE_CSS = `
.t-label{font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--muted);letter-spacing:.01em;line-height:1.3;margin:0}
.t-rule{width:24mm;height:1.2mm;background:var(--accent);margin:0 0 calc(var(--g,1)*8mm)}
section.page.t-page{padding:16mm var(--margin) 11mm}
.t-page .nv-foot{margin-top:auto}
.t-run{display:flex;justify-content:space-between;gap:var(--sp-4);font-family:var(--font-label);font-size:var(--fs-0);color:var(--muted);margin:0 0 12mm;line-height:1.3}
.t-top{display:flex;justify-content:space-between;align-items:center;gap:var(--sp-4);margin:0 0 calc(var(--g,1)*12mm);min-height:9mm}
.t-top .nv-logo{height:9mm}
.t-h1{font-size:var(--fs-6);line-height:1.04;margin:0 0 calc(var(--g,1)*4mm);max-width:160mm}
.t-lead{font-size:calc(var(--gb,1)*var(--fs-3));line-height:1.36;color:var(--ink);margin:0;max-width:128mm;text-wrap:pretty}
.t-display{font-family:var(--font-head);font-weight:var(--display-weight);letter-spacing:var(--display-tracking);line-height:.95;margin:0;text-wrap:balance;font-size:var(--fs-8)}
.t-dek{font-size:calc(var(--gb,1)*var(--fs-3));line-height:1.36;margin:calc(var(--g,1)*7mm) 0 0;max-width:128mm;text-wrap:pretty}
.t-figs{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:var(--gutter);margin:calc(var(--g,1)*10mm) 0 0}
.t-figs.t-n1{--n:1}.t-figs.t-n2{--n:2}.t-figs.t-n3{--n:3}.t-figs.t-n4{--n:4}
.t-figs>div{border-top:.75pt solid var(--accent);padding-top:var(--sp-2);min-width:0}
.t-fig-v{display:block;font-family:var(--font-head);font-weight:var(--display-weight);letter-spacing:var(--head-tracking);font-size:calc(var(--gt,1)*var(--fs-6));line-height:1;white-space:nowrap;font-variant-numeric:tabular-nums lining-nums;color:var(--ink)}
.t-fig-l{display:block;font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--muted);margin-top:var(--sp-2);line-height:1.3}
.t-fig-d{display:block;font-size:var(--fs-0);color:var(--muted);margin-top:.8mm;line-height:1.3}
.t-points{margin:var(--sp-2) 0 0;padding-left:4mm}
.t-points li{margin:0 0 1.4mm}
.t-chart{margin:0}
.t-chart figcaption{margin:0 0 var(--sp-3)}
.t-chart .bars{gap:var(--sp-3)}
.t-chart .bar::after{background:linear-gradient(90deg,var(--ink) calc(var(--v,0)*100%),var(--hair) 0)}
.t-chart .bar.t-max::after{background:linear-gradient(90deg,var(--accent) calc(var(--v,0)*100%),var(--hair) 0)}
.t-quote{margin:0}
.t-next{margin:var(--sp-2) 0 0}
.t-next td:first-child{width:62%}
.t-decision{margin:var(--sp-2) 0 0;max-width:150mm}
.t-decide{margin:calc(var(--g,1)*9mm) 0 0;padding-top:var(--sp-4);position:relative}
.t-decide::before{content:"";position:absolute;left:0;top:0;width:16mm;height:1.2mm;background:var(--accent)}
.t-decide>.t-label{color:var(--accent-strong)}
.t-decide .callout{padding:0}
.t-decide .callout::before{content:none}
.t-figs-stack{grid-template-columns:1fr;gap:calc(var(--g,1)*6mm);margin:0}
/* Cover */
section.page.t-cover{padding:0;display:flex;flex-direction:column}
.t-cover-top{display:flex;justify-content:space-between;align-items:center;gap:var(--sp-4);padding:16mm var(--margin) 0;min-height:26mm}
.t-cover-body,section.page>.t-cover-body{flex:1 1 auto;display:flex;flex-direction:column;justify-content:flex-end;padding:0 var(--margin) 16mm}
.t-cover .t-display{max-width:174mm}
.t-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--gutter);margin:0 var(--margin) 16mm;padding-top:var(--sp-3);border-top:.75pt solid currentColor}
.t-meta>div{min-width:0}
.t-meta dt{font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--muted);margin:0 0 1mm}
.t-meta dd{margin:0;font-size:var(--fs-1);line-height:1.35}
.t-cover-band .t-cover-top{background:var(--accent);color:var(--on-accent);min-height:104mm;align-items:flex-end;padding-top:16mm;padding-bottom:11mm}
/* The band says what the document is, at a size the band can carry (12 Dec 2026: a tiny label left it looking bare). */
.t-cover-band .t-cover-top .t-label{color:var(--on-accent);font-size:var(--fs-3);font-weight:500;letter-spacing:0}
.t-cover-band .t-cover-body{justify-content:flex-start;padding-top:16mm}
section.page.t-cover-colour{background:var(--accent);color:var(--on-accent)}
.t-cover-colour :is(.t-label,.t-display,.t-dek,.t-meta dt,.t-meta dd){color:var(--on-accent)}
.t-cover-colour .t-meta dt{opacity:.8}
/* Summary */
.t-summary .t-label{margin:0 0 var(--sp-3)}
.t-summary .t-lead{margin:calc(var(--g,1)*4mm) 0 0}
.t-hero-band{display:grid;grid-template-columns:7fr 5fr;gap:var(--gutter);align-items:end;margin:calc(var(--g,1)*14mm) 0 0;border-top:.75pt solid var(--ink);padding-top:calc(var(--g,1)*6mm)}
.t-hero-band.t-solo{grid-template-columns:1fr}
.t-hero{min-width:0}
.t-hero-v{display:block;color:var(--accent);font-family:var(--font-head);font-weight:var(--display-weight);letter-spacing:var(--display-tracking);font-size:calc(var(--gt,1)*var(--fs-9));line-height:.92;white-space:nowrap;font-variant-numeric:tabular-nums lining-nums;color:var(--ink)}
.t-hero .t-fig-l{font-size:var(--fs-1);margin-top:var(--sp-3)}
.t-hero .t-fig-d{font-size:var(--fs-1)}
.t-figs-side{grid-template-columns:1fr;margin:0;gap:var(--sp-4)}
.t-figs-side .t-fig-v{font-size:calc(var(--gt,1)*var(--fs-5))}
.t-findings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--gutter);margin:calc(var(--g,1)*14mm) 0 0}
.t-findings.t-n2{grid-template-columns:repeat(2,minmax(0,1fr))}
.t-findings-label{grid-column:1/-1;margin:0}
.t-findings>div{border-top:.4pt solid var(--line);padding-top:var(--sp-3)}
.t-findings h3,.t-finding h3{font-size:var(--fs-2);margin:0 0 var(--sp-2)}
.t-findings p{margin:0}
.t-findings.t-rows{grid-template-columns:1fr;gap:0}
.t-findings.t-rows>div{display:grid;grid-template-columns:5fr 7fr;gap:var(--gutter);padding:var(--sp-4) 0 calc(var(--g,1)*6mm)}
.t-findings.t-rows h3{font-size:calc(var(--gb,1)*var(--fs-4));line-height:1.2}
.t-page.t-fixed .t-findings.t-rows p{font-size:calc(var(--gb,1)*var(--fs-3));line-height:1.4}
/* Running body pages */
.t-body{display:flow-root}
.t-body>*{max-width:var(--measure)}
.t-body>:is(.nv-b.t-table,.t-chart,.t-close,.t-timeline,.nv-b:has(>table),.t-open){max-width:none}
.t-body>.t-open>.t-lead{max-width:var(--measure)}
.t-body>.nv-b{margin:0 0 var(--sp-3)}
.t-body>.nv-b.t-table,.t-body>.t-chart,.t-body>.t-timeline{clear:right;margin:var(--sp-3) 0 var(--sp-5)}
.t-open{border-top:1.5pt solid var(--accent);padding-top:var(--sp-3);margin:12mm 0 var(--sp-5);clear:both}
.t-body>.t-open:first-child{margin-top:0}
.t-open h2{font-size:var(--fs-5);line-height:1.1;margin:0;max-width:150mm}
.t-open .t-lead{margin:var(--sp-3) 0 0}
.t-note{float:right;clear:right;width:44mm;margin:1mm 0 var(--sp-4) var(--gutter);max-width:none}
.t-note>div{border-top:.75pt solid var(--accent);padding-top:var(--sp-2)}
.t-note .t-fig-v{font-size:var(--fs-5)}
.t-close{border-top:1.5pt solid var(--accent);background:color-mix(in srgb,var(--accent) 6%,var(--paper));padding:var(--sp-4) var(--sp-5) var(--sp-5);margin:12mm 0 0;break-inside:avoid;clear:both}
/* A last page pulled back onto the one before (design-doc.ts paginateEvidence): the same rhythm, a little closer. */
.t-snug .t-open,.t-snug .t-close{margin-top:7mm}.t-snug .t-open{margin-bottom:var(--sp-3)}.t-snug .t-body>.nv-b{margin-bottom:var(--sp-2)}.t-snug .t-body>:is(.nv-b.t-table,.t-chart,.t-timeline){margin:var(--sp-2) 0 var(--sp-3)}
.t-close h2{font-size:var(--fs-5);line-height:1.1;margin:0 0 var(--sp-5)}
.t-close .t-label{margin:0 0 var(--sp-1)}
.t-close .t-decision{margin:0 0 var(--sp-6)}
.t-close-quote{margin-top:var(--sp-6)}
/* Fixed pages: one-pager and handout */
.t-cols{display:grid;grid-template-columns:7fr 5fr;gap:calc(var(--g,1)*6mm) 10mm;margin:calc(var(--g,1)*11mm) 0 0;align-items:start}
.t-cols.t-single{grid-template-columns:minmax(0,130mm)}
.t-cols.t-even{grid-template-columns:1fr 1fr}
.t-main,.t-side{display:flex;flex-direction:column;gap:calc(var(--g,1)*7mm);min-width:0}
.t-sec{min-width:0}
.t-sec h2{font-size:var(--fs-4);margin:0 0 var(--sp-2);line-height:1.15}
.t-sec>p{margin:0}
.t-page.t-fixed :is(.t-sec>p,.t-points li,.t-next td,.t-finding p,.t-findings p){font-size:calc(var(--gb,1)*var(--fs-1))}
.t-page.t-fixed .t-sec h2,.t-page.t-fixed .t-next-wrap h2{font-size:calc(var(--gb,1)*var(--fs-4))}
.t-page.t-fixed.t-roomy :is(.t-sec>p,.t-points li,.t-next td){font-size:calc(var(--gb,1)*var(--fs-3))}
.t-hand .t-sec>.nv-b.t-table{max-width:none}
.t-hand .t-sec>.nv-b.t-table table{width:100%}
.t-page.t-fixed.t-roomy :is(.t-sec h2,.t-next-wrap h2){font-size:calc(var(--gb,1)*var(--fs-5))}
.t-sec .t-chart,.t-sec .nv-b{margin-top:var(--sp-3)}
.t-finding{border-top:.4pt solid var(--line);padding-top:var(--sp-2);margin-top:var(--sp-3)}
.t-finding p{margin:0}
.t-side .t-quote,.t-side .pull{max-width:none}
.t-next-wrap{margin:calc(var(--g,1)*10mm) 0 0}
.t-next-wrap h2{font-size:var(--fs-4);margin:0 0 var(--sp-2)}
.t-headline-hero{display:grid;grid-template-columns:5fr 7fr;gap:var(--gutter);align-items:end}
.t-v-numbers .t-hero-v{font-size:calc(var(--gt,1)*var(--fs-8))}
.t-v-numbers .t-headline-hero .t-h1{margin-bottom:var(--sp-3)}
.timeline.t-wide{margin:calc(var(--g,1)*10mm) 0 0}
.timeline.t-vertical{grid-auto-flow:row;border-top:0}
.timeline.t-vertical>li{border-top:.4pt solid var(--line)}
/* Poster */
section.page.t-poster{padding:0}
section.page>.t-poster-body{flex:1 1 auto;display:flex;flex-direction:column;justify-content:flex-end;padding:0 var(--margin) calc(var(--g,1)*10mm)}
.t-poster .t-display{font-size:var(--fs-10)}
.t-poster .t-dek{font-size:var(--fs-4);line-height:1.3;max-width:150mm}
.t-poster>.t-poster-hero:last-child{margin-bottom:16mm}
.t-poster-hero{margin:0 var(--margin);border-top:.75pt solid currentColor;padding:calc(var(--g,1)*5mm) 0 0}
.t-poster-hero .t-hero-v{font-size:calc(var(--gt,1)*var(--fs-8))}
.t-poster-act{margin:calc(var(--g,1)*8mm) var(--margin) 16mm;display:flex;justify-content:space-between;align-items:baseline;gap:var(--sp-5);border-top:.75pt solid currentColor;padding-top:var(--sp-3)}
.t-act{font-family:var(--font-head);font-weight:var(--head-weight);font-size:var(--fs-4);line-height:1.2;margin:0;max-width:120mm}
.t-when{font-family:var(--font-label);font-weight:600;font-size:var(--fs-2);margin:0;text-align:right}
section.page.t-poster-colour{background:var(--accent);color:var(--on-accent)}
.t-poster-colour :is(.t-label,.t-display,.t-dek,.t-hero-v,.t-fig-l,.t-act,.t-when){color:var(--on-accent)}
.t-poster-paper .t-poster-act{border-top-color:var(--accent)}
/* Slides (297 x 167 mm): nothing under 14pt but the footer */
section.page.t-slide{padding:13mm 16mm 15mm;justify-content:flex-start;font-size:var(--fs-3);line-height:1.38}
.t-slide>.nv-foot{position:absolute;left:16mm;right:16mm;bottom:5mm;margin:0;font-size:var(--fs-1);border-top:0;padding:0}
.t-slide .t-label{font-size:var(--fs-3);font-weight:600}
.t-slide-head{margin:0 0 calc(var(--g,1)*8mm)}
.t-slide-head .t-label{margin:0 0 var(--sp-2)}
.t-slide-h{font-size:var(--fs-6);line-height:1.08;margin:0;max-width:250mm}
section.page>.t-slide-body{flex:1 1 auto;display:flex;flex-direction:column;justify-content:flex-start;min-height:0}
.t-slide .nv-logo-name{font-size:var(--fs-3)}
.t-slide .t-points{padding-left:6mm;margin:0}
.t-s-row{display:flex;flex-direction:column;flex:1 1 auto;justify-content:center}
.t-s-cols{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:calc(var(--g,1)*8mm)}
.t-s-cols.t-n2{--n:2}.t-s-cols.t-n3{--n:3}.t-s-cols.t-n4{--n:4}
.t-s-cols li{border-top:.75pt solid var(--ink);padding-top:var(--sp-3);font-size:min(calc(var(--gb,1)*var(--fs-4)),var(--fs-5));line-height:1.25;text-wrap:pretty}
.t-s-cols.t-n2 li{font-size:min(calc(var(--gb,1)*var(--fs-5)),var(--fs-6))}
.t-s-cols.t-n4 li{font-size:var(--fs-4)}
.t-slide .t-points li{font-size:calc(var(--gb,1)*var(--fs-4));line-height:1.3;margin:0 0 calc(var(--g,1)*3mm)}
.t-slide .t-hero-v{font-size:calc(var(--gt,1)*var(--fs-10))}
.t-slide .t-fig-l,.t-slide .t-fig-d{font-size:var(--fs-3)}
.t-s-number{display:grid;grid-template-columns:6fr 5fr;gap:14mm;align-items:center}
.t-s-number.t-solo{grid-template-columns:1fr}
.t-s-compare.t-few li{font-size:calc(var(--gb,1)*var(--fs-6));font-family:var(--font-head);line-height:1.1;list-style:none}
.t-s-compare.t-few ul{padding-left:0}
.t-s-number.t-solo>.t-s-side{display:none}
.t-s-number-slide>.t-slide-body:has(.t-solo){justify-content:center}
.t-s-number.t-solo .t-hero-v{font-size:calc(var(--gt,1)*var(--fs-10))}
.t-s-side{border-left:.75pt solid var(--line);padding-left:8mm}
.t-s-side p{font-size:calc(var(--gb,1)*var(--fs-4));line-height:1.3;margin:0 0 var(--sp-4)}
.t-s-text{font-size:calc(var(--gb,1)*var(--fs-4));line-height:1.32;margin:0 0 var(--sp-4);max-width:200mm}
.t-s-chart .bar{grid-template-columns:62mm 1fr 34mm;font-size:var(--fs-3);gap:var(--sp-4)}
.t-s-chart .bar::after{height:calc(var(--g,1)*7mm)}
.t-s-chart .bar>b{font-family:var(--font-head);font-size:var(--fs-4);text-align:right}
.t-s-chart .bars{gap:calc(var(--g,1)*4mm)}
.t-s-big{font-family:var(--font-head);font-size:calc(var(--gt,1)*var(--fs-5));line-height:1.22;margin:0;max-width:230mm;text-wrap:pretty}
.t-caption{font-size:var(--fs-3);color:var(--muted);margin:var(--sp-4) 0 0}
.t-s-compare{display:grid;grid-template-columns:1fr 1fr;gap:12mm}
.t-s-compare>div{border-top:.75pt solid var(--ink);padding-top:var(--sp-3)}
.t-s-compare>div.t-s-pick{border-top:1.4mm solid var(--accent);padding-top:calc(var(--sp-3) - 1mm)}
.t-s-compare h3{font-size:var(--fs-5);margin:0 0 var(--sp-4)}
section.page .t-s-timeline ol.timeline>li{font-size:calc(var(--gb,1)*var(--fs-3));line-height:1.3;padding-top:var(--sp-4)}
section.page .t-s-timeline ol.timeline>li>b{font-size:calc(var(--gb,1)*var(--fs-5));font-family:var(--font-head);font-weight:var(--head-weight);line-height:1.1;color:var(--ink);margin-bottom:var(--sp-3)}
.t-s-table table{font-size:calc(var(--gb,1)*var(--fs-3))}
.t-s-table th{font-size:calc(var(--gb,1)*var(--fs-3))}
.t-s-table :is(td,th){padding:calc(var(--g,1)*2.2mm) 5mm calc(var(--g,1)*2.2mm) 0}
section.page.t-title{padding:0;background:var(--accent);color:var(--on-accent)}
.t-title :is(.t-label,.t-display,.t-dek,.t-meta dt,.t-meta dd){color:var(--on-accent)}
.t-title .t-cover-top{padding:13mm 16mm 0;min-height:22mm}
section.page>.t-title-body{flex:1 1 auto;display:flex;flex-direction:column;justify-content:flex-end;padding:0 16mm 10mm}
.t-title .t-dek{font-size:var(--fs-4);line-height:1.3;max-width:210mm;margin-top:calc(var(--g,1)*6mm)}
.t-title .t-meta{margin:0 16mm 12mm;font-size:var(--fs-3)}
.t-title .t-meta dt,.t-title .t-meta dd{font-size:var(--fs-3)}
.t-title .t-meta dt{opacity:.8}
section.page.t-statement{justify-content:center;padding:16mm 16mm 15mm}
.t-statement .t-label{margin:0 0 var(--sp-4)}
.t-s-statement{font-size:var(--fs-7);line-height:1.04;margin:0;max-width:240mm}
.t-statement .t-s-text{margin-top:var(--sp-5);color:var(--muted)}
/* A statement slide is the deck's pause: set on the accent, so the deck has a colour rhythm beyond its title (12 Dec 2026). */
section.page.t-statement{background:var(--accent);color:var(--on-accent)}
section.page.t-statement *{color:var(--on-accent)}
.t-statement .t-s-text,.t-statement .nv-foot{opacity:.82}
.t-s-quote{margin:0;padding:var(--sp-5) 0 0;position:relative;border:0}
.t-s-quote::before{content:"";position:absolute;left:0;top:0;width:16mm;height:1.2mm;background:var(--accent)}
.t-s-quote p{font-family:var(--font-serif);font-size:var(--fs-6);line-height:1.18;margin:0;max-width:240mm;text-wrap:balance}
.t-s-quote cite{display:block;font-style:normal;font-family:var(--font-label);font-weight:600;font-size:var(--fs-3);color:var(--muted);margin-top:var(--sp-5)}
.t-closing .t-next{font-size:var(--fs-3)}
.t-closing .t-next td{font-size:calc(var(--gb,1)*var(--fs-3))}
.t-closing .t-next th{font-size:var(--fs-3)}
.t-closing .t-next :is(td,th){padding:calc(var(--g,1)*2.4mm) 5mm calc(var(--g,1)*2.4mm) 0}
`;

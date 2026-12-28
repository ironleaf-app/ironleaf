// SPDX-License-Identifier: AGPL-3.0-or-later
// A design's words made from the note alone, with no AI: its title, its sections by heading, its lists and its tables.
// The Design page shows every template with them before anything is made, and the checks print every template with them.

import { SHAPED_MATHS, type BrandContent } from './brand-document';
import type { DesignKindInfo } from './design-doc';
import { clampWords, headingOnly, wordLimits, type TemplateFill } from './design-templates';

type TSection = TemplateFill['sections'][number];
type TSlide = NonNullable<TemplateFill['slides']>[number];
const FIGURES: Record<DesignKindInfo['id'], number> = { report: 4, proposal: 4, 'one-pager': 3, handout: 3, poster: 1, slides: 4 };
const plainText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').replace(/ (?=[,;:.!?](\s|$))/g, '').trim();
/** Words with a formula in them that a line of plain words can't say. Its paragraph is placed whole, or not at all. */
const SHAPED = new RegExp(`<(?:${SHAPED_MATHS.replaceAll(',', '|')})\\b`);
const hasTable = (content: BrandContent, refs: string[] = []) => refs.some((r) => /<table\b/i.test(content.blocks[Number(r.slice(1)) - 1] ?? ''));

const firstSentence = (s: string, words: number) => clampWords((/^(.+?[.!?])(\s|$)/.exec(s)?.[1] ?? s).trim(), words);

/** Whether a note holds enough to show a template with: a few parts, and words in them. */
export const fillsPage = (fill: TemplateFill, content: BrandContent): boolean => fill.sections.length >= 2 && content.blocks.reduce((n, b) => n + plainText(b).split(' ').length, 0) >= 60;

export function fillFromNote(kind: DesignKindInfo, content: BrandContent): TemplateFill {
  const sections: TSection[] = [];
  let cur: TSection | null = null;
  let intro = '';
  const firstText = new Map<TSection, string>();
  const listItems = (html: string) => [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].filter((m) => !SHAPED.test(m[1])).map((m) => plainText(m[1]));
  for (const [i, b] of content.blocks.entries()) {
    if (headingOnly(b)) {
      cur = { title: clampWords(plainText(b), wordLimits.sectionTitle), show: 'text' };
      sections.push(cur);
      continue;
    }
    const text = SHAPED.test(b) ? '' : plainText(b);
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
    } else if (!cur.lead && text) cur.lead = firstSentence(text, wordLimits.lead);
    if (text && !firstText.has(cur) && !/<(table|[uo]l)\b/i.test(b)) firstText.set(cur, text);
  }
  const nextSec = sections.find((s) => /next|action|plan|step/i.test(s.title));
  // What is next is what is still to do, said without its box.
  const next = (nextSec?.points ?? []).filter((p) => !p.startsWith('☑')).slice(0, 4).map((p) => ({ what: clampWords(p.replace(/^☐\s*/, ''), wordLimits.nextWhat + 8) }));
  const body = sections.filter((s) => s !== nextSec);
  const pages = kind.id === 'report' || kind.id === 'proposal';
  const keep = pages ? body : body.slice(0, kind.id === 'one-pager' ? 3 : 4).map((s) => ({ ...s, blocks: s.blocks?.filter((r) => hasTable(content, [r])).slice(0, 1) }));
  const figures = content.figures.slice(0, FIGURES[kind.id]).map((f) => ({ value: f.value, label: clampWords(f.label, wordLimits.figureLabel) }));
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

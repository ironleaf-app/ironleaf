// SPDX-License-Identifier: AGPL-3.0-or-later
// The Design studio's reference designs (rebuilt 12 Dec 2026): one finished design of each shape — a page (one-pager,
// handout), a poster, a deck (slides) and a document (report, proposal) — shown to the AI in the custom layout mode as
// the standard expected. Each is rendered from Ironleaf's own templates (src/shared/design-templates.ts) with words for
// an invented bakery, so it follows the house rules by construction: sentence-case labels, no middle dots, no numbered
// markers, one footer name, colour used once or twice a page, and no note block it never sees.

import type { BrandContent } from './brand-document';
import type { DesignKindInfo } from './design-doc';
import { renderTemplate, type TemplateFill } from './design-templates';

const BAKERY: BrandContent = { title: 'Second bakery and wholesale kitchen', label: 'Project brief', sub: ['For the board', 'March to August'], figures: [], people: [], blocks: [], confidential: false, foot: 'Crumb and Co' };

const SECTIONS = [
  { title: 'Why a second shop now', lead: 'The original shop sells out by eleven most days, and wholesale orders now need the oven overnight.', points: ['Queues past the door on Saturdays', 'Overnight baking for cafés is wearing the team down'] },
  { title: 'What it costs', lead: 'The fit-out and the shared kitchen lease come to $184k, paid back in about 22 months.', points: ['Ovens and fit-out $126k', 'Shared kitchen lease $58k a year'] },
  { title: 'The risks we are carrying', lead: 'Rent in the new street is higher than ours, and the kitchen lease runs three years.', points: ['A slower first winter', 'Hiring two bakers in a tight market'] },
];

const FILLS: Record<'page' | 'document' | 'poster' | 'deck', TemplateFill> = {
  page: {
    label: 'Project brief',
    headline: 'A second shop, with wholesale moved out',
    dek: 'Opening in the new street lets the original shop stop baking overnight for cafés.',
    figures: [{ value: '$184k', label: 'Total budget' }, { value: '22 months', label: 'Payback' }, { value: '9', label: 'New jobs' }],
    findings: [],
    sections: SECTIONS.slice(0, 2),
    quote: { text: 'We can’t keep baking for the cafés at three in the morning and open the shop at seven.', cite: 'Head baker' },
    decision: 'Approve the $184k budget and the kitchen lease.',
    next: [{ what: 'Sign the kitchen lease', who: 'Owner', when: 'April' }, { what: 'Order the ovens', who: 'Head baker', when: 'May' }],
  },
  document: {
    label: 'Project brief',
    headline: 'A second shop, with wholesale moved out',
    dek: 'Opening in the new street lets the original shop stop baking overnight for cafés.',
    summary: { title: 'Grow without baking through the night', text: 'A second shop and a shared kitchen add capacity where the queues are and take wholesale out of the original oven.' },
    figures: [{ value: '$184k', label: 'Total budget' }, { value: '22 months', label: 'Payback' }, { value: '9', label: 'New jobs' }],
    findings: [{ title: 'Demand is there', text: 'The original shop sells out by eleven most days.' }, { title: 'Wholesale needs room', text: 'Café orders now take the oven overnight.' }, { title: 'The numbers work', text: 'Payback in about 22 months on today’s sales.' }],
    sections: SECTIONS,
    decision: 'Approve the $184k budget and the kitchen lease.',
    next: [{ what: 'Sign the kitchen lease', who: 'Owner', when: 'April' }, { what: 'Order the ovens', who: 'Head baker', when: 'May' }],
  },
  poster: {
    label: 'Opening soon',
    headline: 'Fresh bread on the new street',
    dek: 'Our second shop opens in August, with the sourdough you know.',
    figures: [{ value: '7am', label: 'Open daily' }],
    findings: [],
    sections: [],
    decision: 'Come in for a free loaf on opening day.',
    next: [{ what: 'Opening day', when: 'Saturday 2 August' }],
  },
  deck: {
    label: 'Board briefing',
    headline: 'A second shop, with wholesale moved out',
    dek: 'What we propose, what it costs and what we need from the board.',
    figures: [],
    findings: [],
    sections: [],
    slides: [
      { type: 'statement', headline: 'We sell out by eleven, and bake for cafés overnight' },
      { type: 'number', headline: 'The whole plan costs $184k', figure: { value: '$184k', label: 'Total budget' }, points: ['Ovens and fit-out $126k', 'Kitchen lease $58k a year', 'Paid back in about 22 months'] },
      { type: 'comparison', headline: 'Moving wholesale out frees the original oven', left: { title: 'Today', points: ['Baking from 3am', 'Shop sells out by eleven'] }, right: { title: 'With the new kitchen', points: ['Shop bakes for the shop', 'Cafés served from the kitchen'] } },
      { type: 'timeline', headline: 'Open in August if we sign in April', steps: [{ when: 'April', what: 'Sign the lease' }, { when: 'May', what: 'Order the ovens' }, { when: 'June', what: 'Hire two bakers' }, { when: 'August', what: 'Open the shop' }] },
    ],
    decision: 'Approve the $184k budget and the kitchen lease.',
    next: [{ what: 'Sign the kitchen lease', who: 'Owner', when: 'April' }, { what: 'Order the ovens', who: 'Head baker', when: 'May' }],
  },
};

const VARIANT: Record<keyof typeof FILLS, string> = { page: 'story', document: 'editorial', poster: 'colour', deck: 'deck' };

/** The bakery's words for a kind of design: what a template shows with before it has a note. */
export function exampleOf(kind: DesignKindInfo): { fill: TemplateFill; content: BrandContent; variant: string } {
  const shape = kind.shape === 'deck' ? 'deck' : kind.shape;
  const fill = FILLS[shape];
  const figures = fill.figures.map((f) => (f.value === '22 months' ? { value: '22', label: 'Months to pay back' } : f));
  return { fill: { ...fill, figures, ...(kind.id === 'handout' && { sections: SECTIONS }) }, content: BAKERY, variant: kind.id === 'handout' ? 'figures' : VARIANT[shape] };
}

/** The reference design for a kind's shape, rendered from the templates (the custom layout mode shows it to the AI). */
export function designExemplar(kind: DesignKindInfo): string {
  const shape = kind.shape === 'deck' ? 'deck' : kind.shape;
  return renderTemplate(FILLS[shape], { kind, content: BAKERY, brandName: 'Crumb and Co', cover: 'paper', variant: VARIANT[shape] });
}

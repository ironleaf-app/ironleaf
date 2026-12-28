// SPDX-License-Identifier: AGPL-3.0-or-later
// The Design studio's document (22 Nov 2026, phase 1): a note designed by the person's own AI into a finished PDF in
// their brand. The AI lays the pages out; Ironleaf owns everything around it. Pure: words in, words (HTML) out.
//
//   designTheme     the brand kit as a whole theme of tokens: the accent and its tints, words that read on it, ink,
//                   greys, a type scale and a spacing scale (after Astryx's themes, MIT: a theme is a set of custom
//                   properties, and the designer uses only those). No kit: a quiet neutral theme, never Ironleaf's own.
//   designSystem    what the AI is told: the page system, the tokens, the frames to start from, how to design well.
//   designWords     the note's cleaned words in numbered blocks.
//   designAsk       the job: what to make, what the person asked, and those words.
//   designFeedback  how it printed, measured (and the pages as pictures, for a model that sees): fix what is wrong.
//   readDesign      the AI's answer as the document's HTML (its one style and its sections), scrubbed.
//   designPage      the page the hidden print window opens: the theme, the base styles, the AI's layout and the
//                   note's blocks as data, and the page's own script that cleans the layout again (an allow list),
//                   places the blocks and logo, measures every page and says what is wrong.
//
// The note's words come from the branded document's own reading (brandContent in src/shared/brand-document.ts):
// secrets, private paths, front matter and the transcript never reach the AI or the page. The AI places the person's
// words by number and never retypes them; in a shortened kind it may also write short words of its own from them.
// The print window is sealed (src/main/brand-print.ts: nothing remote is ever fetched) and this page adds its own
// fence: a Content-Security-Policy that runs only its own script, and a layout that may hold no picture, link, script,
// font or url() of the AI's own.

import { accentOf, contrastOf, esc, inkFor, letterFaces, TICK_CSS, typedMaths, type BrandContent, type DesignFonts } from './brand-document';
import type { LeftOut } from './ai-jobs';
import { cleanHex, fromHex, toHex, type BrandKit } from './assets';
import referenceData from './design-references.json';
import { designExemplar } from './design-exemplars';
import { TEMPLATE_CSS } from './design-templates';

const documentCompositions: Record<string, string> = {
  editorial: 'Lead with a sentence that carries the story. Use a reading column, a hanging caption for supporting evidence and one well-sourced quote when available.',
  technical: 'Use aligned labels, figures and tables. Pair each measurement with its unit, and keep caveats beside the evidence.',
  display: 'Build the opening around one message at display scale. Keep supporting detail compact, then use a quieter reading layout for the next page.',
  quiet: 'Keep to small, well-set type and generous margins. Let space, not boxes, group things; one accent moment at most.',
};
/** The four art directions (neutral: no other brand's name, colour or look). */
export const DESIGN_REFERENCES = referenceData as DesignReference[];
export interface DesignReference { id: string; name: string; line: string; accent: string; pairing: Pairing; face: 'serif' | 'sans'; weight: number; paper: string; cover: 'paper' | 'band' | 'colour'; composition: string }
export const referenceDirection = (id: unknown) => documentCompositions[designReference(id)?.composition ?? ''] ?? '';
/** An art direction by id; an unknown or retired id (the old reference list) is no direction at all: the default. */
export const designReference = (id: unknown): DesignReference | undefined => DESIGN_REFERENCES.find((entry) => entry.id === id);

// ── Kinds ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type DesignKind = 'report' | 'one-pager' | 'proposal' | 'handout' | 'poster' | 'slides';

export interface DesignKindInfo {
  id: DesignKind;
  name: string;
  /** One line on what it is, for the person and for the AI. */
  line: string;
  /** The page in millimetres. */
  page: { w: number; h: number };
  /** keep: every block placed, the person's words only. shorten: the AI may write short words of its own from them. */
  words: 'keep' | 'shorten';
  /** Exactly this many pages (one-pager, poster), else as many as the content needs. */
  pages?: number;

  /** Which reference design it is shown: a page, a deck or a document. */
  shape: 'page' | 'deck' | 'document' | 'poster';
  /** The proven page plan for this kind, page by page: the AI fills it rather than inventing a structure. */
  plan: string;
  /** What the AI is told about this kind, beyond the line. */
  brief: string;
}

const A4 = { w: 210, h: 297 };
/** A 16:9 slide on an A4-wide page. */
const SLIDE = { w: 297, h: 167 };

export const DESIGN_KINDS: DesignKindInfo[] = [
  { id: 'report', name: 'Report', line: 'Findings, supporting evidence and decisions, edited for the reader.', page: A4, words: 'shorten', shape: 'document', brief: 'Write an editorial report. Reconcile repeated updates by topic and date. Retain material uncertainty, conditions and conflicting evidence.', plan: 'Open with the current position and its consequence. Use the following pages for evidence, decisions and actions in order of importance. Name owners and deadlines only when supplied. Use a separate cover only when it earns a page. Add a dated evidence appendix only when the brief needs it.' },
  { id: 'one-pager', name: 'One-pager', line: 'The note on a single page: the headline, the key points, the figures.', page: A4, words: 'shorten', pages: 1, brief: 'A one-pager: exactly one page that a busy reader takes in at a glance. A strong headline, a short summary, the key points and figures from the note, the next steps when there are any. Shorten: choose what matters, never cram.', shape: 'page', plan: "Top: the logo and a small label on one line. A headline (two lines at most) and a two-line summary. Up to three key figures. Then two or three short sections in a 7 + 5 grid. The foot: the decision or the next steps (who, what, when). The footer. Leave things out rather than squeeze them in." },
  { id: 'proposal', name: 'Proposal', line: 'A decision, its rationale, the trade-offs and the plan.', page: A4, words: 'shorten', shape: 'document', brief: 'Make a case from the supplied evidence. Explain the requested commitment, alternatives and unresolved assumptions. Preserve quoted terms and distinguish estimates from commitments.', plan: 'Start with the ask and why it matters. Group evidence by decision criterion. Set cost, scope and dependencies beside the relevant option. Close with the agreed next step or outstanding decision.' },
  { id: 'handout', name: 'Handout', line: 'Two pages, visual and easy to skim, for a meeting or a customer.', page: A4, words: 'shorten', pages: 2, brief: 'A two-page handout: visual, easy to skim, with panels, figures and short sections. Shorten: the reader has two minutes.', shape: 'page', plan: "Page 1: the logo and label, a headline, a short summary, the key figures in a band, then two columns (span-7 and span-5) with the story and a chart. Page 2: the details people keep (a table, the steps, the people or dates), a pull quote or callout, and what happens next. Visual and skimmable: short paragraphs, many small headings." },
  { id: 'poster', name: 'Poster', line: 'One bold page: a big message, a few words, the brand.', page: A4, words: 'shorten', pages: 1, brief: 'A poster: one page, a big message in display type, a few supporting lines, the brand strong. Very few words.', shape: 'poster', plan: "One page: the brand strong (a full-bleed colour band or a page of the brand colour), the logo, one message in display type (fs-9 or fs-10, three lines at most), one hero number with its label, three short supporting lines at most, and the when or call to action at the foot." },
  { id: 'slides', name: 'Slides', line: 'A slide deck (16:9): one idea per slide.', page: SLIDE, words: 'shorten', brief: 'A slide deck of 16:9 slides, one section class="page" per slide, made like a top consultancy\'s board deck: every slide a headline that states its point, one idea, and a real visual structure (a hero number, a bar chart, a comparison in panels, a timeline, a table) set big enough to read across a room. Shorten: slides carry headlines and short phrases, never paragraphs.', shape: 'deck', plan: "Slide 1: the title slide in the brand colour (the logo, a small label, the title in display type, one line under it, a thin row of facts at its foot). Slide 2, at a glance: a headline of your own that says the whole story; under it, on the left, the main point or decision in a line or two of plain words (var(--fs-5), regular weight: never a second bold headline, never a paragraph block), and on the right the key figures set big, two by two (class=\"figures\": on a slide each figure stands on a brand-colour rule; class \"key\" on the one that matters most). Then one idea per slide, six to eight slides in all, each a different visual structure under a headline that states its point: a hero number beside its reasons, a timeline for the plan, a bar chart for the money or the scores, two panels side by side for a before and after or two options, the risks as numbered rows, and a closing slide with the decision in a brand-colour band and the next steps. At most five short lines of text on a slide, none longer than about 12 words." },
];

export const kindInfo = (id: unknown): DesignKindInfo => DESIGN_KINDS.find((k) => k.id === id) ?? DESIGN_KINDS[0];

// ── Between the window and the main side ─────────────────────────────────────────────────────────────────────────

/** A design asked for by the window: the note's cleaned content (brandContent's), its kit and its logos' addresses. */
export interface DesignStartIn {
  /** The note's vault path (its level is checked against what the AI may read). */
  path: string;
  reference?: string;
  /** template (the default): Ironleaf's own hand-made layout, the AI writes the words. custom: the AI lays the pages out. */
  layout?: DesignLayout;
  kind: DesignKind;
  brief: string;
  title: string;
  content: BrandContent;
  kit: BrandKit | null;
  logos: { primary?: string; onDark?: string };
  brandName: string;
}

/** Who lays the pages out: Ironleaf's templates (the AI fills the words) or the AI itself. */
export type DesignLayout = 'template' | 'custom';

/** A design as the window shows it. */
export interface DesignViewOut {
  id: string;
  kind: DesignKind;
  pages: number;
  /** The pages as pictures (data: addresses). */
  shots: string[];
  /** Headings actually printed on each physical page, in reading order. */
  pageHeadings: string[][];
  /** What is still wrong after the AI's rounds, in words. */
  problems: string[];
  /** How many times the AI looked at its printed pages and changed them. */
  rounds: number;
  /** The AI's last judgement of its printed pages (Astryx's five axes, 0 to 100), when its model sees pictures. */
  score?: { layout: number; hierarchy: number; spacing: number; parts: number; colour: number; mean: number };
  /** The files this design saves as, PDF first (phase 2): slides as PowerPoint, a page document as Word, a note with
   *  tables or key figures as Excel. */
  formats: DesignFormat[];
  /** Who laid the pages out: Ironleaf's template (the AI wrote the words) or the AI itself. */
  layout?: DesignLayout;
  /** What of the note the AI wasn't given, for a line beside the pages. */
  left?: LeftOut;
}

/** The files a design saves as. */
export type DesignFormat = 'pdf' | 'pptx' | 'docx' | 'xlsx';

export const DESIGN_FORMATS: Record<DesignFormat, { name: string; ext: string; filter: string }> = {
  pdf: { name: 'PDF', ext: 'pdf', filter: 'PDF' },
  pptx: { name: 'PowerPoint', ext: 'pptx', filter: 'PowerPoint presentation' },
  docx: { name: 'Word', ext: 'docx', filter: 'Word document' },
  xlsx: { name: 'Excel', ext: 'xlsx', filter: 'Excel workbook' },
};

export const isDesignFormat = (v: unknown): v is DesignFormat => v === 'pdf' || v === 'pptx' || v === 'docx' || v === 'xlsx';

// ── The theme ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface DesignTheme {
  /** Custom properties (name without --, value). */
  tokens: [string, string][];
  /** The theme's fonts by role, as CSS font-family lists. */
  head: string;
  body: string;
  /** Whether a brand kit set it (else the quiet neutral theme). */
  branded: boolean;
  /** The kit's other colours by token, for the AI's list. */
  extra: { token: string; name: string }[];
  /** Whether var(--highlight) is a colour of the kit's own beside the brand colour (else it is the brand colour). */
  highlight?: boolean;
  /** The kit's own font names (checked on the page: one this PC lacks is dropped for the pairing). */
  kitFonts?: string[];
  /** The pairing's own stacks, used when a kit font is missing. */
  pairing?: { head: string; body: string };
}

const mix = (a: string, b: string, t: number): string => {
  const x = fromHex(a);
  const y = fromHex(b);
  return toHex(Math.round(x[0] + (y[0] - x[0]) * t), Math.round(x[1] + (y[1] - x[1]) * t), Math.round(x[2] + (y[2] - x[2]) * t));
};

const fontOk = (name: string) => /^[\p{L}\p{N} ._-]{1,80}$/u.test(name);
/** The two typefaces Ironleaf ships for designed documents (resources/design-fonts, both SIL OFL): Geist for sans and
 *  Source Serif 4 for serif, each with a system fallback for a page opened where they are not loaded. */
export const SANS_STACK = '"Geist","Helvetica Neue",Helvetica,Arial,sans-serif';
export const SERIF_STACK = '"Source Serif 4","Source Serif Pro",Georgia,"Times New Roman",serif';

/** The type pairings: Editorial (serif headings, sans text), Modern (sans throughout), Classic (serif text, sans labels). */
export type Pairing = 'editorial' | 'modern' | 'classic';
export const PAIRINGS: Record<Pairing, { head: string; body: string; label: string; headWeight: number; headTracking: string; displayTracking: string }> = {
  editorial: { head: SERIF_STACK, body: SANS_STACK, label: SANS_STACK, headWeight: 600, headTracking: '-0.012em', displayTracking: '-0.03em' },
  modern: { head: SANS_STACK, body: SANS_STACK, label: SANS_STACK, headWeight: 650, headTracking: '-0.025em', displayTracking: '-0.04em' },
  classic: { head: SERIF_STACK, body: SERIF_STACK, label: SANS_STACK, headWeight: 600, headTracking: '-0.01em', displayTracking: '-0.025em' },
};

/** The type scale in points (print): labels 7.5, body 9.5, h3 11.5, lead 14, h2 18, then 24, 32, 44 for page titles and
 *  60, 80, 104 for display type. */
export const TYPE_SCALE = [7.5, 9.5, 11.5, 14, 18, 24, 32, 44, 60, 80, 104];
/** The spacing scale in millimetres: a 2mm rhythm. */
export const SPACE_SCALE = [2, 3, 4, 6, 8, 12, 16, 24];
/** The quiet default accent when there is no kit and no art direction: a deep ink blue, never Ironleaf's own. */
export const DEFAULT_ACCENT = '#1f3a5f';

export function designTheme(kit: BrandKit | null | undefined, referenceId?: string): DesignTheme {
  const reference = designReference(referenceId);
  const accent = accentOf(kit) ?? reference?.accent ?? DEFAULT_ACCENT;
  const onAccent = inkFor(accent);
  const ink = '#16191f';
  // A pale accent (a yellow, a pastel) can't carry words or rules on white: its strong step is darkened until it
  // reads, and headings use that.
  let strong = accent;
  for (let t = 0.15; contrastOf(strong, '#ffffff') < 4.5 && t <= 0.9; t += 0.15) strong = mix(accent, '#000000', t);
  const paper = reference?.paper && /^#[0-9a-f]{6}$/i.test(reference.paper) ? reference.paper : '#ffffff';
  const tokens: [string, string][] = [
    ['accent', accent],
    ['on-accent', onAccent],
    ['accent-strong', strong],
    ['accent-1', mix(accent, paper, 0.94)],
    ['accent-2', mix(accent, paper, 0.86)],
    ['accent-3', mix(accent, paper, 0.7)],
    ['accent-4', mix(accent, paper, 0.4)],
    ['accent-5', mix(accent, '#000000', 0.3)],
    ['ink', ink],
    ['muted', '#5b616b'],
    ['line', '#cfd3d8'],
    ['hair', '#e1e4e8'],
    ['soft', mix('#f3f4f5', paper, 0.2)],
    ['paper', paper],
    ['dark', '#16191f'],
    ['on-dark', '#ffffff'],
  ];
  const extra: { token: string; name: string }[] = [];
  const seen = new Set([accent]);
  for (const c of kit?.colours ?? []) {
    const hex = cleanHex(c.hex);
    if (!hex || seen.has(hex) || extra.length >= 3) continue;
    seen.add(hex);
    const token = `brand-${extra.length + 2}`;
    tokens.push([token, hex], [`on-${token}`, inkFor(hex)]);
    extra.push({ token, name: [c.name, c.use].filter(Boolean).join(', ') || hex });
  }
  // The highlight: the kit's first other colour that shows on white (a gold beside a green), for the one thing that
  // matters on a slide; without one, the brand colour itself.
  const hi = extra.map((e) => tokens.find(([k]) => k === e.token)?.[1] ?? '').find((hex) => hex && contrastOf(hex, '#ffffff') >= 1.6);
  tokens.push(['highlight', hi ?? strong]);
  TYPE_SCALE.forEach((pt, i) => tokens.push([`fs-${i}`, `${pt}pt`]));
  SPACE_SCALE.forEach((mm, i) => tokens.push([`sp-${i + 1}`, `${mm}mm`]));
  tokens.push(['r-1', '1mm'], ['r-2', '2mm'], ['r-3', '4mm']);
  tokens.push(['margin', '18mm'], ['foot', '22mm'], ['measure', '118mm'], ['gutter', '6mm']);
  const pair = PAIRINGS[reference?.pairing ?? 'editorial'];
  const fonts = (kit?.fonts ?? []).filter((f) => fontOk(f.name));
  const headFont = fonts.find((f) => /head|display|title/i.test(f.use ?? '')) ?? fonts[0];
  const bodyFont = fonts.find((f) => /body|text|copy|para/i.test(f.use ?? '')) ?? fonts[1] ?? fonts[0];
  // A kit's font comes first, the pairing behind it: the page checks the kit's font is on this PC and, when it is not,
  // drops it and says so (a font note), so a design never quietly falls to a system face.
  const head = headFont ? `"${headFont.name}",${pair.head}` : pair.head;
  const body = bodyFont ? `"${bodyFont.name}",${pair.body}` : pair.body;
  tokens.push(['display-weight', String(reference?.weight ?? pair.headWeight)], ['head-weight', String(headFont ? 650 : pair.headWeight)]);
  tokens.push(['head-tracking', headFont ? '-0.015em' : pair.headTracking], ['display-tracking', headFont ? '-0.03em' : pair.displayTracking]);
  tokens.push(['font-head', head], ['font-body', body], ['font-label', pair.label], ['font-serif', SERIF_STACK], ['font-sans', SANS_STACK]);
  return { tokens, head, body, branded: !!accentOf(kit), extra, highlight: !!hi, kitFonts: [headFont?.name, bodyFont?.name].filter((n): n is string => !!n), pairing: { head: pair.head, body: pair.body } };
}

/** Typefaces every copy of PowerPoint, Word and Excel has (Windows and Mac), with metric twins elsewhere. */
const OFFICE_FONTS = /^(arial|calibri|cambria|candara|consolas|constantia|corbel|georgia|helvetica|segoe ui|tahoma|times new roman|trebuchet ms|verdana|aptos|garamond|palatino linotype|book antiqua|century gothic|franklin gothic medium|gill sans mt|lucida sans|rockwell)$/i;

/** The theme set in typefaces an Office file can count on (phase 2): a kit font Office has is kept; any other (a web
 *  font, the app's own type) becomes Arial, or Georgia for a serif. A deck is laid out in these before it is read
 *  back for PowerPoint, so its words wrap there as they did here. */
export function officeTheme(theme: DesignTheme): DesignTheme {
  const pick = (stack: string, fallback: string) => {
    const first = stack.split(',')[0].replace(/["']/g, '').trim();
    return OFFICE_FONTS.test(first) ? `"${first}",${fallback}` : fallback;
  };
  // A kit's own web font becomes Arial (what kind of face it is is not known); the serif pairing becomes Georgia.
  const kitHead = (theme.kitFonts ?? []).includes(theme.head.split(',')[0].replace(/["']/g, '').trim());
  const head = pick(theme.head, !kitHead && /(?:^|,)serif$/i.test(theme.head) ? 'Georgia,serif' : 'Arial,sans-serif');
  const body = pick(theme.body, 'Arial,sans-serif');
  const label = 'Arial,sans-serif';
  const tokens = theme.tokens.map(([k, v]): [string, string] => (k === 'font-head' ? [k, head] : k === 'font-body' ? [k, body] : k === 'font-serif' ? [k, 'Georgia,serif'] : k === 'font-label' || k === 'font-sans' ? [k, label] : [k, v]));
  return { ...theme, tokens, head, body, kitFonts: [], pairing: { head, body } };
}

const rootCss = (t: DesignTheme) => `:root{${t.tokens.map(([k, v]) => `--${k}:${v}`).join(';')}}`;

// ── What the AI is told ──────────────────────────────────────────────────────────────────────────────────────────────

/** The parts the AI builds with (after Astryx: start from the system's parts, not from scratch): each a class on the
 *  page already, drawn in the brand's tokens, so a design is good before the AI writes a line of CSS of its own. */
export const DESIGN_PARTS = `- class="kicker": a small label above a title (7.5pt, muted, sentence case: never capitals).
- class="display": a very large title (the cover or a title slide). class="lead": a larger intro paragraph.
- class="figures" on a div holding 2-4 <div><b>$184k</b><span>Total budget</span><small>+12% on last year</small></div>: figures in ink, each under a thin brand rule, with a label and an optional change. Add "on-accent" or "on-dark" for a band in the brand colour or near-black.
- class="panel": a quiet grey box; "panel strong" for the brand colour with its words; "panel dark".
- class="callout": a decision or key message, large, under a short brand rule.
- class="pull" on a <blockquote> holding <p>the words</p><cite>who said it</cite>: a quote in the serif, under a short brand rule.
- class="stat" on a div holding <b>22 months</b><span>Payback</span>: one hero number, set enormous (the page's dominant element).
- class="grid" (12 columns, the standard gap) with children of class="span-3" … "span-12" (span-8 + span-4, span-7 + span-5: asymmetric beats equal).
- class="bleed" on a direct child of a page: runs to the page's left and right edges (a band of brand colour), its words kept on the page's margins.
- class="caption": a small muted line under a chart, figure or table.
- class="cols-2", "cols-3", "cols-2-1", "cols-1-2": columns with the standard gap. class="stack": items one under another with the standard gap.
- class="steps" on a single <ol> holding all its <li> steps: numbered steps with the numbers in the brand colour.
- class="bars" on a div holding <div class="bar" style="--v:0.5"><span>Ovens</span><b>$54k</b></div> rows: a bar chart, --v from 0 to 1 (the largest is 1).
- class="kv" on a <dl> of <div><dt>Owner</dt><dd>Sam</dd></div>: label and value pairs. class="timeline" on an <ol> of <li><b>March</b> what happens</li>.
- class="rule": a short brand-coloured line above a heading. class="muted": quieter words.
- class="nv-foot": the small footer (7.5pt, a hairline above, full width); put <nv-page-number></nv-page-number> in it.
- class="fill": takes the remaining height in a page laid out as a column (the page is display:flex;flex-direction:column by default).`;

/** The frames to start from, by kind: built from the parts and the tokens, never a finished design. */
function framesFor(kind: DesignKindInfo): string {
  if (kind.id === 'slides')
    return `Title slide:
<section class="page" style="background:var(--accent);color:var(--on-accent);padding:var(--sp-7)">
  <nv-logo role="onDark" style="height:12mm"></nv-logo>
  <div class="fill" style="display:flex;flex-direction:column;justify-content:center">
    <p class="kicker" style="color:var(--on-accent);opacity:.85">Board briefing</p>
    <h1 class="display" style="color:var(--on-accent)">The title, said in a few words</h1>
    <p class="lead" style="color:var(--on-accent)">One line on what it is</p>
  </div>
</section>
A slide with one idea and its proof (every content slide keeps this frame: the head in the same place, the body filling the rest):
<section class="page" style="padding:var(--sp-6) var(--sp-7) var(--sp-8)">
  <header style="margin:0 0 var(--sp-6)"><p class="kicker">The plan</p><h2 style="font-size:var(--fs-6);line-height:1.1;margin:0">One idea, said as a headline</h2></header>
  <div class="grid fill" style="align-items:stretch"><div class="span-5" style="display:flex;flex-direction:column;justify-content:center">…a hero number…</div><div class="span-7">…three rows sharing the height, or a chart as big as the area…</div></div>
  <footer class="nv-foot"><span>Name</span><nv-page-number></nv-page-number></footer>
</section>
A big-number slide:
<section class="page" style="padding:var(--sp-7);justify-content:center">
  <p class="kicker">Payback</p><p class="display" style="color:var(--accent-strong)">22 months</p><p class="lead">What it means, in one line</p>
</section>`;
  return `Cover page (the page has no padding; each band carries the page margins inside it):
<section class="page" style="padding:0">
  <header style="padding:var(--margin) var(--margin) 0;display:flex;justify-content:space-between;align-items:center">
    <nv-logo style="height:10mm"></nv-logo><span class="kicker" style="margin:0">Label</span>
  </header>
  <div class="fill" style="padding:0 var(--margin) var(--sp-7);display:flex;flex-direction:column;justify-content:flex-end">
    <div class="rule"></div>
    <h1 class="display">Title</h1>
    <p class="lead">Subtitle or the one-line summary</p>
  </div>
  <div class="figures" style="padding:var(--sp-5) var(--margin) var(--margin)">…the key figures…</div>
</section>
A designed page (a one-pager, or a page of a report):
<section class="page" style="padding:var(--margin) var(--margin) 12mm">
  <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--sp-6)"><nv-logo style="height:9mm"></nv-logo><span class="kicker" style="margin:0">Label</span></header>
  <h1 style="font-size:var(--fs-7)">Headline</h1><p class="lead">The summary in two lines.</p>
  <div class="figures" style="margin:var(--sp-6) 0">…</div>
  <div class="cols-2-1 fill"><div class="stack">…the main words…</div><aside class="stack"><blockquote class="pull">…</blockquote></aside></div>
  <footer class="nv-foot"><span>Name</span><nv-page-number></nv-page-number></footer>
</section>
`;
}

/** How a deck differs from paper (23 Nov 2026: slides scored lowest of the kinds on the first pass, 66-74, for parts
 *  set at paper size on a slide, content floated in the middle of empty space under the headline, a paragraph set large
 *  as the second slide, and slide after slide of the same hero number beside a list). */
const slidesDirection = (theme: DesignTheme) => `Slides are not paper (they are read across a room and taken in at a glance):
- One frame for every content slide: padding var(--sp-6) var(--sp-7) var(--sp-8) (the foot keeps room for the footer); at the top a kicker and the headline (var(--fs-6), one line, two at most), in the same place on every slide; under it, var(--sp-6) down, the body (class="fill"), which takes the rest; the footer sits at the foot by itself.
- Type at slide size: headlines var(--fs-6); the main words var(--fs-4) or var(--fs-5); supporting words, labels and captions var(--fs-3) (14pt, the smallest on a slide but the footer). Paper's sizes read as tiny on a slide.
- The body is filled by its content, never a small thing floating in the middle of empty space: columns and panels stretch to its full height (align-items:stretch), the rows of a list share its height (flex:1 on each, a hairline between), a chart is as big as the area allows. With little to show, make it bigger (a larger number, taller bars, larger words). Centre only a single statement or one number.
- Real visual structure on every slide, a different one from the slide before: a hero number beside its reasons, a bar chart, two panels compared (one quiet, one in the brand colour), a timeline, numbered rows, a table. Never a wall of bullets, never a paragraph of more than about 25 words, and a big number always says what it counts. A bar chart needs three values or more (two numbers are two big figures side by side, with the change between them), and a number that is one slide's hero is not another's.
- A band of colour runs to the slide's edges (across the top, or the whole slide), never floating in the middle; a figures band never repeats the slide's own hero number. A panel is as tall as what it holds, unless it stands beside another; never a panel left half empty.
- Colour: the brand colour carries the deck (the title slide, the big numbers, at most one panel or band a slide). ${theme.highlight ? 'var(--highlight), the brand\'s second colour, marks the single thing that matters on a slide (class="bar hi" on the bar that matters, a key date\'s marker, a short rule): never for words on white, never more than one thing a slide.' : 'Mark the single thing that matters on a slide with class="bar hi" on the bar that matters, or the brand colour at full strength.'}`;

export function designSystem(kind: DesignKindInfo, theme: DesignTheme, o: { logo: boolean; brandName: string }): string {
  const { w, h } = kind.page;
  const keep = kind.words === 'keep';
  const colours = [
    'var(--accent) the brand colour; var(--on-accent) words on it; var(--accent-strong) the brand colour for headings and rules on white (it always reads on white)',
    'var(--accent-1) … var(--accent-4) tints of it, palest first (panels, bands, table stripes); var(--accent-5) a deep shade',
    'var(--ink) body text and headings; var(--muted) quieter text; var(--line) and var(--hair) hairlines; var(--soft) a quiet grey panel; var(--paper) the page; var(--dark) and var(--on-dark) a near-black band and its words',
    ...theme.extra.map((e) => `var(--${e.token}) the brand's ${e.name}, with var(--on-${e.token}) for words on it`),
  ];
  const composition: Record<DesignKind, string> = {
    report: 'Lead with the finding and the evidence that supports it. Carry detailed evidence in sections with sequential heading levels.',
    proposal: 'Distinguish the requested decision, its rationale, trade-offs and any unresolved assumptions. Pair costs with their units and basis.',
    'one-pager': 'Make the reader’s decision or takeaway visible first. Set the strongest evidence beside it. End with an owner and date only when supplied.',
    handout: 'Make the first page useful during the conversation. Use the second for follow-up instructions, source detail or a checklist in execution order.',
    poster: 'Give the reader a message, then a single way to act. Size the essential message for distance before fitting supporting detail.',
    slides: 'Give each slide a unique descriptive title. Put its message, evidence and qualification in that reading order in the HTML. Label charts directly with metric, unit and period.',
  };
  return `You are the document designer built into Ironleaf, a notes app. You design one finished document, as HTML and CSS, that prints to PDF in the person's own brand. You design like a senior graphic designer: a clear hierarchy, generous but purposeful space, strong type, the brand used with intent. Never generic, never cluttered.

Reader and use: ${composition[kind.id]} Choose the visual structure from the material. Only compare values that share units and a basis. Use row and column headers for tabular data. Put an explanation next to a chart, and use words as well as colour to distinguish states.

Document construction rules for every format:
- Give each page a reader question and answer it in its heading or opening sentence. Distinguish current status, approved decisions, proposals and superseded figures. Consolidate repeated updates and keep source dates beside consequential claims when synthesising.
- Keep a heading with its first substantive paragraph, list item or table row. Keep a figure with its caption, a value with its unit and an action with its owner and due date. Split a long table between rows, repeat its column headings and identify the continuation. Keep footer space clear on every page.
- Use prose for explanation, columns for genuine comparisons, tables for repeated fields and a chart only when the relationship is informative. Avoid decorative charts, redundant summary cards and raw Markdown in finished copy.

The page system (already on the page: never write @page, html or body styles):
- Each page is <section class="page">…</section>: exactly one printed page of ${w} × ${h} mm with no margin of its own (give it padding). Nothing scrolls: anything past its edge is cut off and lost.
- Compose each physical page as a separate section class="page". Continue long material on a new designed page. Keep each section opener with its first evidence.
- ${kind.id === 'report' || kind.id === 'proposal' ? 'For supporting detail that runs over a page, write a separate <section class="flow evidence"> after the designed pages. Put headings, paragraphs, lists, and tables directly inside it. Long tables use a thead and one tbody. The document lays this section out into matching continuation pages with repeated table headers. Use it for evidence, figures with captions and registers that the reader will refer back to.' : 'Give supporting detail a planned place within the chosen format.'}
- ${kind.pages ? `This document is exactly ${kind.pages} ${kind.pages === 1 ? 'page' : 'pages'}.` : 'Choose the fewest pages that communicate the findings, evidence and next steps clearly.'}
- Lay pages out with CSS grid and flexbox. Measure in mm and pt (never px, vw or vh). Put your CSS in one <style> element and in style attributes.
- A page is a column (display:flex;flex-direction:column) unless you set otherwise; class="fill" on a child takes the height left, so a page ends where it should. A footer of class="nv-foot" sits at the foot of the page by itself.${kind.id === 'slides' ? ' A slide without a fill area is centred top to bottom by itself: never leave its content stuck at the top with the space below empty.' : ''}
- <nv-page-number></nv-page-number> prints "n of N" where you put it.

The parts (already styled in the brand: build with these first, and write CSS of your own only for what they don't cover; never restyle a part's insides — its numbers, figures, bars and labels — only place and size it):
${DESIGN_PARTS}

The brand (custom properties on :root: use only these, never a hex, rgb or colour name, never a font name):
- Colours: ${colours.join('. ')}.
- Type: var(--font-head) for headings, var(--font-body) for text, var(--font-label) for small labels. Sizes var(--fs-0) 7.5pt (labels), var(--fs-1) 9.5pt (body text), var(--fs-2) 11.5pt, var(--fs-3) 14pt (lead), var(--fs-4) 18pt, var(--fs-5) 24pt, var(--fs-6) 32pt, var(--fs-7) 44pt, var(--fs-8) 60pt, var(--fs-9) 80pt, var(--fs-10) 104pt.
- Spacing: var(--sp-1) 2mm, var(--sp-2) 3mm, var(--sp-3) 4mm, var(--sp-4) 6mm, var(--sp-5) 8mm, var(--sp-6) 12mm, var(--sp-7) 16mm, var(--sp-8) 24mm; var(--margin) 18mm (page sides), var(--measure) 118mm (a reading column). Corners var(--r-1), var(--r-2), var(--r-3).
- ${o.logo ? '<nv-logo role="primary"></nv-logo> places the logo for white or pale backgrounds; <nv-logo role="onDark"></nv-logo> the one for the brand colour or a dark band. Size it with a height in mm in its style. The logo goes on the first page.' : `There is no logo${o.brandName ? `: set the business name, "${o.brandName}", in type where a logo would go` : ': leave the brand to the colours and type'}.`}

The person's content:
- Their words come in numbered blocks, given below as <nv-block ref="b3">…its words…</nv-block>. In your design, an empty <nv-block ref="b3"></nv-block> places block b3 there, whole, as finished HTML (its headings, paragraphs, lists, tables and pictures are styled for you; style the box around it).
- ${keep ? 'Place every single block exactly once, as an empty <nv-block ref>, in an order that reads well (a section heading block goes with what follows it). Never retype, reword or summarise their words in place of a block. Long text goes in a flow section after your designed pages.' : 'You may write short words of your own from the blocks (a headline, a summary, key points, pull quotes, captions, labels) and place only the blocks that matter. Use only what the blocks say: never invent a fact, figure, name, date, quote or outcome (a decision still needed is not a decision made; a plan is not a result).'}
- Titles, labels, the key figures and the people given with the job are yours to set in type.
- Charts and diagrams: inline <svg> with a viewBox, drawn in the brand's tokens (style="fill:var(--accent)", style="stroke:var(--line)"), only with numbers from the content.
- Never <img>, links, scripts, forms, iframes, web fonts, @import or url(…): they are removed.

Design direction (Astryx's design conventions, Meta's open design system, set for paper):
- Space before boxes: closely related things sit tight, separate things sit apart, and the gap grows with each level of grouping (line < item < group < section). Group with space and alignment before reaching for another panel; never a panel inside a panel.
- The spacing system, used everywhere (this is where most designs lose marks): page sides var(--sp-7); between sections var(--sp-6); a heading to its own content var(--sp-2), with at least twice that above it; between items of a group var(--sp-3); inside a panel or band var(--sp-5) all round; grid and column gaps var(--sp-5) or var(--sp-6). Space comes from gap on a flex or grid container: set margin:0 on what sits inside one, so margins and gaps never add up to uneven steps. Nothing touches the edge of a band or panel, and nothing is stranded far from what it belongs to.
- Type contrast: each step of the hierarchy is clearly different (at least 1.25 times the size, or a real change of weight). Two text sizes on a body page plus one display size. Body text 9.5pt on 14pt, lines of 60 to 75 characters (var(--measure), 118 mm: use columns, never full-width body text), no justified or all-capital body text, letter-spacing only on small labels.
- Colour with emphasis: one or two things per page carry the brand colour; headings, tables and figures are ink; the rest is paper and greys. Words on colour use the matching on- token; never grey words on a coloured panel.
- Shapes: corners from the radius tokens; a box inside a rounded box has a smaller radius (outer radius minus the gap between them). Square is fine too: choose one and keep it.
- Alignment: every edge lines up with another edge; text blocks share a left edge; numbers in a column align right.
- The tells of AI-made design, never: a coloured stripe down one side of a rounded card; cards nested in cards; a glowing or coloured shadow; gradient text; every item emphasised; a border and a soft shadow together; centred paragraphs of body text; equal three-column grids of identical cards for everything.

Restraint is what makes it premium:
- Before you write, decide the document's one idea in a sentence and the single thing a reader must see. Build each page around that, and leave out what does not serve it.
- One dominant element per page (a big title, one hero number or one chart). Everything else is ink on paper, set small and well spaced.
- The brand colour appears once or twice a page at most: a rule, a hero number's rule, a cover. Headings, tables and figures are in ink.
- No decoration: no capitals labels, no numbered markers on things that are not a sequence, no middle dots between words, no chips, no circles.

${kind.id === 'slides' ? `${slidesDirection(theme)}

` : ''}Design well:
- ${kind.brief}
- Start from a frame below and make it yours for this content, built from the parts. Keep the side margins (var(--sp-7)) and the spacing rhythm.
- One dominant element per page, then headings, then text. ${kind.id === 'slides' ? 'On a slide the main words are var(--fs-4) or var(--fs-5), supporting words var(--fs-3), nothing smaller than var(--fs-3) (14pt) but the footer.' : 'Body text var(--fs-1) on 14pt; nothing smaller than var(--fs-0).'}
- The brand colour with intent: a band, a panel, a rule, a big number. Mostly paper and ink; never a page of solid colour behind long text.
- Fill each page well: nothing past an edge, and no large empty area anywhere on it (a gap in the middle or an empty lower fifth looks unfinished, the last page excepted). A designed page holds about 350 words at body size: past that, edit or continue the subject on a fresh page.
- Fill a page with scale, never with spreading: when there is room, make the title, the hero number or the chart bigger, or add a figure band. Never push sections apart with justify-content:space-between (or space-around, or flex-grow on spacers) down a page: it strands them with holes between. Sections keep the system's gaps, and any room left over sits in one deliberate place (a band of the brand colour at the foot, or the hero made larger).
- Words on the brand colour use var(--on-accent); on var(--dark) use var(--on-dark).

The plan for this kind (proven: fill it with this content rather than inventing a structure):
${kind.plan}

Frames (starting points, not finished designs):
${kind.id === 'report' ? 'Use the designed page frame: a header, a body with one coherent topic and a footer. Make further pages for distinct reader questions.' : framesFor(kind)}

A reference design at the standard expected, made for different content (an invented bakery). Match its quality, structure, restraint and finish; never copy its words, numbers or names:
${designExemplar(kind)}

Before you reply, check your design silently against this list and fix anything that fails, so the first version is the finished one:
- The logo (or the business name) is on the first page; every page but a cover or title slide has the small footer.
- Each page has one dominant element, then a clear path for the eye; nothing competes with it.
- Words fit: a designed page holds about 350 words at body size (a slide about 40); nothing runs past an edge or under the footer; no page is left mostly empty.${kind.id === 'slides' ? '\n- Slides: the head (kicker and headline) in the same place on every content slide; the body filling its area with no hole between the headline and the content; no text below var(--fs-3) but the footer; no two slides in a row with the same structure; no paragraph set large.' : ''}
- Spacing follows the system: sections var(--sp-6) apart, headings close to their own content, gap (not stacked margins) inside flex and grid; no space-between spreading sections down a page; edges line up; body text no wider than about 130 mm.
- Only tokens and parts: no hex colour, no px, no font name, no side-stripe card, no panel inside a panel.
- Every number, date, name and claim is from the note; nothing is decided or promised that the note doesn't say.
${keep ? '- Every block is placed once, as an empty <nv-block ref>.\n' : ''}
Reply with the document only: one <style> element, then the <section> elements. No explanation and no code fence.`;
}

/** An image's address never reaches the AI: a picture in a block reads as "(picture)". */
const forTheAi = (html: string) => typedMaths(html).replace(/\s(src|href|srcset)="[^"]*"/gi, (_m, a: string) => ` ${a}="(${a === 'href' ? 'link' : 'picture'})"`);

/** The cap on the note's blocks sent to the AI (characters of HTML). */
export const MAX_BLOCK_CHARS = 60_000;

/** How many of the note's blocks fit in what the AI is sent (the rest are added at the end as they are). */
export function blocksShown(content: BrandContent): number {
  let used = 0;
  let shown = 0;
  for (const [i, b] of content.blocks.entries()) {
    const n = `<nv-block ref="b${i + 1}"></nv-block>`.length + forTheAi(b).length;
    if (used + n > MAX_BLOCK_CHARS) break;
    used += n;
    shown++;
  }
  return shown;
}

/** Words a designed page holds at body size beside its title, figures and headings. */
const WORDS_A_PAGE = 350;

/** What the note says, for the AI: its title and figures, then its words in numbered blocks. They come from the person's
 *  notes, so they are put in the fence before they go in the ask. */
export function designWords(content: BrandContent): string {
  const lines = [`Title: ${content.title}`, `Label: ${content.label}`];
  for (const s of content.sub) lines.push(`Subtitle line: ${s}`);
  if (content.figures.length) lines.push(`Key figures: ${content.figures.map((f) => `${f.value} (${f.label})`).join('; ')}`);
  for (const p of content.people) lines.push(`${p.label}: ${p.names.join(', ')}`);
  if (content.foot) lines.push(`Footer words: ${content.foot}`);
  lines.push('', 'The blocks:');
  const shown = blocksShown(content);
  if (shown < content.blocks.length) {
    // Include both ends of the record. Late decisions frequently supersede the opening update.
    const count = Math.min(content.blocks.length, 240);
    const allowance = Math.floor(MAX_BLOCK_CHARS / count) - 46;
    for (let j = 0; j < count; j++) {
      const i = count === 1 ? 0 : Math.round(j * (content.blocks.length - 1) / (count - 1));
      const block = forTheAi(content.blocks[i]);
      const isTable = /<table\b/i.test(block);
      const plain = block.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const half = Math.floor((allowance - 3) / 2);
      const excerpt = plain.length <= allowance ? plain : plain.slice(0, half) + ' … ' + plain.slice(-half);
      lines.push(`<nv-block ref="b${i + 1}">${isTable ? 'Table excerpt: ' : ''}${excerpt}</nv-block>`);
    }
    return lines.join('\n');
  }
  for (const [i, b] of content.blocks.slice(0, shown).entries()) lines.push(`<nv-block ref="b${i + 1}">${forTheAi(b)}</nv-block>`);
  return lines.join('\n');
}

/** The job: what to make, what the person asked, and the note (`designWords`, in its fence). */
export function designAsk(kind: DesignKindInfo, content: BrandContent, brief: string, note: string): string {
  const lines = [`Design a ${kind.name.toLowerCase()}: ${kind.line} Page ${kind.page.w} × ${kind.page.h} mm.`];
  const asked = brief.trim();
  lines.push(asked ? `What the person asked for: ${asked.slice(0, 2000)}` : 'The person asked for nothing more: use your judgement.');
  lines.push('', 'The document:', note);
  if (content.confidential) lines.push('', 'It is confidential: say so small on the cover and in the footer.');
  const shown = blocksShown(content);
  if (shown < content.blocks.length) {
    lines.push('', 'Source excerpts in document order. You are seeing only excerpts, but Ironleaf can place each full original block. Return the listed reference as an empty <nv-block ref="bN"></nv-block> to include its complete content, including any links. Use the supporting evidence section for a long table in a report or proposal. Qualify conclusions where the excerpts leave gaps.');
    return lines.join('\n');
  }
  // The room, said up front: most first drafts that broke ran past the page because the words were never counted.
  const words = content.blocks.slice(0, shown).reduce((n, b) => n + b.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length, 0);
  if (kind.pages && words) {
    const room = kind.pages * WORDS_A_PAGE;
    lines.push('', `Room: the blocks hold about ${words} words; ${kind.pages === 1 ? 'one designed page holds' : `${kind.pages} designed pages hold`} about ${room} at body size beside the title, figures and headings.${words > room ? (kind.words === 'keep' ? ' That is more than fits: set the long blocks in two columns at var(--fs-1), keep the cover band and display parts compact, and give the words the room before any decoration.' : ` That is more than fits: choose what matters and leave the rest out (about ${room} words in all), rather than squeezing it in.`) : words < room * 0.55 ? ' That leaves room: use it for scale (a bigger title, a hero number, a chart) rather than leaving space empty.' : ''}`);
  }
  return lines.join('\n');
}

// ── What the page measured, said back to the AI ─────────────────────────────────────────────────────────────────────

export interface DesignProblem {
  page: number;
  /** over: runs past an edge. empty: a large empty area. small: text below 7.5pt. block: a block never placed or placed
   *  twice. contrast: words that didn't read on their background (set to ink or white by the page). logo: a kit with a
   *  logo, and none on the first page. widow: a heading's last word alone on its line. lines: a title past three lines.
   *  measure: body text wider than about 125 mm. sizes: more than four text sizes on a body page. accent: more than three
   *  pieces of text in the brand colour on a page. figsize: one band's figures at different sizes. trim: words within
   *  4 mm of the page's edge. font: a typeface that is not there (a kit's font this PC lacks). */
  kind: 'over' | 'empty' | 'small' | 'block' | 'count' | 'contrast' | 'logo' | 'narrow' | 'overlap' | 'widow' | 'lines' | 'measure' | 'sizes' | 'accent' | 'figsize' | 'trim' | 'font';
  words: string;
  /** over, past the bottom edge: how much smaller the page would have to be set to fit (per cent). */
  shrink?: number;
}

/** Keep export blockers visible even when the page reports many smaller design issues. */
export const DESIGN_EXPORT_BLOCKERS: readonly DesignProblem['kind'][] = ['over', 'overlap', 'count', 'block'];

export interface DesignReport {
  pages: number;
  moved: number;
  split: number;
  cut: string[];
  problems: DesignProblem[];
  /** Blocks the layout never placed (added at the end so no word is lost). */
  unused: string[];
  /** Each page's box on the screen (CSS pixels), for its picture. */
  boxes: { x: number; y: number; w: number; h: number }[];
  pageHeadings?: string[][];
}

const JUDGE_AXES = [
  '- layout: an intentional page: clear regions, a grid, every edge lining up',
  '- hierarchy: the squint test: one dominant element, then a clear path for the eye',
  '- spacing: gaps that grow with grouping, on the rhythm, nothing cramped or stranded',
  '- parts: the right part for each thing, none of the tells of AI-made design',
  '- colour: the brand used with intent, one strong emphasis, every word readable',
];

/** The judge alone: score the printed pages, a line back, no document (cheap: the first draft is usually finished). */
export function designJudgeOnly(report: DesignReport, kind: DesignKindInfo): string {
  return [
    `It printed as ${report.pages} ${report.pages === 1 ? 'page' : 'pages'}; the pages are attached as pictures, in order${report.pages > MAX_JUDGED_PAGES ? ` (the first ${MAX_JUDGED_PAGES})` : ''}. Nothing measured wrong.`,
    `Judge them the way Astryx's design judge does, 0 to 100 on each axis, strictly and honestly (a competent but ordinary ${kind.name.toLowerCase()} is 70; 90 is one a design studio would be proud to hand a client):`,
    ...JUDGE_AXES,
    'Reply with one line only, exactly like: Scores: layout 82, hierarchy 75, spacing 80, parts 85, colour 88',
  ].join('\n');
}

/** A rewrite: what was measured, the scores when there are any, and the axis to raise first. */
export function designRewrite(report: DesignReport, o: { kind: DesignKindInfo; pictures: boolean; scores?: { layout: number; hierarchy: number; spacing: number; parts: number; colour: number } | null }): string {
  const lines = [`It printed as ${report.pages} ${report.pages === 1 ? 'page' : 'pages'}.${o.pictures ? ' The pages are attached as pictures, in order.' : ''}`];
  if (o.kind.pages && report.pages !== o.kind.pages) lines.push(`It must be exactly ${o.kind.pages} ${o.kind.pages === 1 ? 'page' : 'pages'}.`);
  const measured = report.problems.filter((p) => p.kind !== 'contrast' && p.kind !== 'font');
  if (measured.length) {
    lines.push('Measured on the printed pages:');
    for (const p of measured.slice(0, 20)) lines.push(`- ${p.page ? `page ${p.page}: ` : ''}${p.words}`);
  }
  if (o.scores) {
    const axes = (['layout', 'hierarchy', 'spacing', 'parts', 'colour'] as const).map((k) => [k, o.scores![k]] as const).sort((a, b) => a[1] - b[1]);
    lines.push(`Judged on Astryx's axes: ${axes.map(([k, v]) => `${k} ${v}`).join(', ')} (the bar is ${JUDGE_BAR} on each). Raise ${axes[0][0]} first, then ${axes[1][0]}:`);
    lines.push(...JUDGE_AXES.filter((a) => a.startsWith(`- ${axes[0][0]}`) || a.startsWith(`- ${axes[1][0]}`)));
  }
  lines.push('Fix it in one go, keeping what works. Reply with the whole document: one <style> element, then the <section> elements.');
  return lines.join('\n');
}

/** How many pages the judge is shown. */
export const MAX_JUDGED_PAGES = 4;

/** Words the person typed to change the design ("bolder", "landscape", "put the figures first"). */
export const designChange = (words: string) => `The person looked at it and asks for this change: ${words.trim().slice(0, 2000)}\nMake the change, keep the rest, and reply with the whole document again in the same form.`;

/** The judge's scores from an answer's first line (Scores: layout 82, hierarchy 75, …), or null. */
export function readScores(text: string): { layout: number; hierarchy: number; spacing: number; parts: number; colour: number; mean: number } | null {
  const line = /scores?\s*:([^\n]*)/i.exec(String(text ?? '').slice(0, 2000))?.[1];
  if (!line) return null;
  const get = (k: string) => {
    const m = new RegExp(`${k}\\w*\\s*[:=]?\\s*(\\d{1,3})`, 'i').exec(line);
    return m ? Math.min(100, Number(m[1])) : NaN;
  };
  const v = { layout: get('layout'), hierarchy: get('hierarch'), spacing: get('spacing'), parts: get('parts'), colour: get('colou?r') };
  if (Object.values(v).some((n) => !Number.isFinite(n))) return null;
  return { ...v, mean: Math.round((v.layout + v.hierarchy + v.spacing + v.parts + v.colour) / 5) };
}

/** A design the judge calls finished: every axis at this score or more. */
export const JUDGE_BAR = 88;

// ── The AI's answer, scrubbed ────────────────────────────────────────────────────────────────────────────────────────

/** The cap on a layout's size (characters). */
export const MAX_LAYOUT_CHARS = 400_000;

/** A style sheet with nothing that reaches out: no url() but a reference to its own #id, no @import, @font-face,
 *  @page or @namespace, no old script hooks, no fixed boxes (a fixed box repeats on every printed page). */
export function scrubCss(css: string): string {
  return css
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@(import|font-face|page|namespace|charset)\b[^;{]*(;|\{[^{}]*(\{[^{}]*\}[^{}]*)*\})/gi, '')
    .replace(/url\s*\(\s*(?!['"]?#[\w-]+['"]?\s*\))[^)]*\)/gi, 'none')
    .replace(/(image-set|-webkit-image-set|src|expression|element)\s*\(/gi, 'none(')
    .replace(/(behavior|-moz-binding)\s*:[^;}]*/gi, '')
    .replace(/position\s*:\s*fixed/gi, 'position:absolute');
}

/**
 * The AI's answer as the layout's HTML: a code fence or a sentence around it dropped, then a first pass that removes
 * what must never run or reach out (the page's own script cleans it again against its allow list, in a document that
 * cannot run anything): scripts and other active elements, event handlers, addresses of any kind, and url() in styles.
 * Null when there is no layout in it.
 */
export function readDesign(text: string): string | null {
  let t = String(text ?? '');
  const fence = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1];
  const start = t.search(/<(style|section)\b/i);
  if (start < 0) return null;
  const end = t.toLowerCase().lastIndexOf('</section>');
  t = end > start ? t.slice(start, end + '</section>'.length) : t.slice(start);
  if (t.length > MAX_LAYOUT_CHARS) return null;
  t = t
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|iframe|object|embed|noscript|template|textarea|title|xmp|noembed|noframes)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|iframe|object|embed|link|meta|base|form|input|button|select|option|textarea|frame|frameset|applet|portal|img|image|picture|source|video|audio|track|canvas|foreignObject|use|a|animate|set|animateMotion|animateTransform|feImage)\b[^>]*>/gi, '')
    .replace(/\s(on[a-z]+|href|xlink:href|src|srcset|action|formaction|background|poster|data|ping|lowsrc|dynsrc)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
  // Styles scrubbed where they are: the style elements and every style attribute.
  t = t.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (_m, a: string, css: string, b: string) => `${a}${scrubCss(css)}${b}`);
  t = t.replace(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (_m, _q: string, d?: string, s?: string) => ` style="${scrubCss(d ?? s ?? '').replace(/"/g, '&quot;')}"`);
  return /<section\b/i.test(t) ? t : null;
}

// ── The page the print window opens ──────────────────────────────────────────────────────────────────────────────────

/** The design typefaces by file address: Geist (sans) and Source Serif 4 (serif), both variable. */
export type { DesignFonts };

export interface DesignPageInput {
  kind: DesignKindInfo;
  theme: DesignTheme;
  title: string;
  /** The AI's layout (readDesign's). */
  layout: string;
  /** The note's blocks of finished HTML (brandContent's), with vault pictures as file addresses. */
  blocks: string[];
  /** The logos' file addresses by role. */
  logos: { primary?: string; onDark?: string };
  brandName: string;
  /** The footer's words for flow pages. */
  foot: string;
  /** The design typefaces Ironleaf ships (Geist and Source Serif 4, resources/design-fonts), by file address. */
  fonts?: DesignFonts;
  /** Blocks the layout leaves out are added at the end (keep), or are fine to leave out (shorten). */
  keepAll: boolean;
  /** How many blocks the AI was sent (blocksShown): one it never saw is added at the end without a word to it. */
  asked?: number;
  /** The last look and the print: a page with too much on it is fitted (its type made smaller, to 72% at most). */
  fit?: boolean;
  /** A fresh random word for the page's one script. */
  nonce: string;
}

/** A slide is read from across a room, and taken in at a glance: its parts set at slide size, not paper size (a bar
 *  chart's 8pt labels, a 9pt table and a 10pt caption read as tiny on a 16:9 slide, the most common mark lost on decks).
 *  Under :where() so they weigh no more than the parts' own rules, and a design's own CSS still wins. */
const SLIDE_CSS = `section.page{justify-content:center;font-size:var(--fs-3);line-height:1.38}
section.page>.nv-foot{position:absolute;left:16mm;right:16mm;bottom:6mm;margin:0;font-size:var(--fs-1)}
:where(section.page) .kicker{font-size:var(--fs-3)}
:where(section.page) .lead{font-size:var(--fs-4);line-height:1.35;max-width:220mm}
:where(section.page) h3{font-size:var(--fs-4)}
:where(section.page) table{font-size:var(--fs-3)}
:where(section.page) th{font-size:var(--fs-3)}
:where(section.page) th,:where(section.page) td{padding:2.2mm 4mm 2.2mm 0}
:where(section.page) .caption{font-size:var(--fs-3)}
:where(section.page) .figures{gap:var(--sp-6);align-items:start}
:where(section.page) .figures b{font-size:var(--fs-8)}
:where(section.page) .figures span,:where(section.page) .figures small{font-size:var(--fs-3);line-height:1.35}
:where(section.page) .stat span{font-size:var(--fs-4)}
:where(section.page) .bars{gap:var(--sp-3)}
:where(section.page) .bar{grid-template-columns:64mm 1fr auto;gap:var(--sp-4);font-size:var(--fs-3);line-height:1.25}
:where(section.page) .bar::after{height:1.4em}
:where(section.page) .bar>b{font-family:var(--font-head);font-size:var(--fs-4)}
:where(section.page) ol.steps>li{font-size:var(--fs-4);line-height:1.35;padding-left:12mm;margin-bottom:var(--sp-4)}
:where(section.page) ol.steps>li::before{font-size:var(--fs-4)}
:where(section.page) .panel{padding:var(--sp-5)}
:where(section.page) .callout{font-size:var(--fs-5)}
:where(section.page) .pull p{font-size:var(--fs-6);max-width:230mm}
:where(section.page) .pull cite{font-size:var(--fs-3)}`;

function baseCss(d: DesignPageInput): string {
  const { w, h } = d.kind.page;
  return `${letterFaces(d.fonts)}
${rootCss(d.theme)}
@page{size:${w}mm ${h}mm;margin:0}
@page flow{size:${w}mm ${h}mm;margin:16mm 0 18mm;@bottom-left{content:"${esc(d.title).replace(/["\\]/g, '')}";font:7.5pt ${d.theme.body};color:#5b616b;padding-left:16mm}@bottom-right{content:counter(page) " of " counter(pages);font:7.5pt ${d.theme.body};color:#5b616b;padding-right:16mm}}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:#e9ebee;color:var(--ink);font-family:var(--font-body);font-size:var(--fs-1);line-height:1.474;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-rendering:optimizeLegibility;font-kerning:normal;font-optical-sizing:auto;font-variant-numeric:lining-nums;font-feature-settings:"kern"}
@media print{body{background:#fff}}
#doc{width:${w}mm;margin:0}
section.page{width:${w}mm;height:${h}mm;position:relative;overflow:hidden;background:var(--paper);break-after:page;page-break-after:always;break-inside:avoid;display:flex;flex-direction:column}
:where(section.page){padding:var(--margin) var(--margin) 12mm}
section.page>*{flex:none}
section.page>.fill,.fill{flex:1 1 auto;min-height:0}
section.page>.nv-foot{margin-top:auto}
section.page.nv-evidence{gap:var(--sp-3)}
.nv-evidence>.nv-evidence-head{border-bottom:.6pt solid var(--line);padding-bottom:var(--sp-2);color:var(--muted)}
.nv-evidence-head>p{font-size:var(--fs-0);margin:0 0 var(--sp-1)}
.nv-evidence-head>h1{font-size:var(--fs-3);color:var(--ink);margin:0;text-wrap:balance}
.nv-evidence .nv-evidence-body{display:flow-root}
.nv-evidence-body>:first-child,.nv-evidence-body>.nv-b:first-child>:first-child{margin-top:0}
.nv-evidence-body :is(h2,h3,h4){text-wrap:balance}
.nv-evidence-body p{max-inline-size:130mm;text-wrap:pretty}
.nv-evidence-body thead{display:table-header-group}
.nv-evidence-body tbody tr{break-inside:avoid}
.nv-evidence-body table.nv-table-continuation{table-layout:fixed}
section.flow{page:flow;width:${w}mm;background:var(--paper);padding:16mm 16mm 18mm;break-after:page}
section.flow .panel,section.flow .callout,section.flow .figures,section.flow figure,section.flow .bars,section.flow ol.steps>li{break-inside:avoid}
/* Every printed page is the page's full width: a flow page's side margins are its own padding, never the page's
   margins, or Chromium shrinks the whole document to the narrower width (178 of 210 mm: every page at 85%). */
@media print{section.flow{width:auto;padding:0 16mm}}
section:last-child{break-after:auto;page-break-after:auto}
@media print{
  #doc section.flow :is(table,ol,ul){break-inside:auto!important}
  #doc section.flow thead{display:table-header-group}
  #doc section.flow :is(tr,figure,figcaption,.callout,.panel,li){break-inside:avoid!important}
  #doc section.flow :is(h1,h2,h3,h4,h5,h6,.nv-b:has(>:is(h1,h2,h3,h4,h5,h6):last-child)){break-after:avoid!important}
  #doc section.flow p{orphans:3;widows:3}
}
@media screen{section.page,section.flow{margin:0 0 6mm}}
h1,h2,h3,h4,h5,h6{font-family:var(--font-head);font-weight:var(--head-weight);letter-spacing:var(--head-tracking);line-height:1.12;color:var(--ink);overflow-wrap:break-word;break-after:avoid;text-wrap:balance}
h1{font-size:var(--fs-6);line-height:1.04;margin:0 0 var(--sp-3)}
h2{font-size:var(--fs-4);line-height:1.2;margin:var(--sp-5) 0 var(--sp-2)}
h3{font-size:var(--fs-2);line-height:1.25;margin:var(--sp-4) 0 var(--sp-1);letter-spacing:0}
h4,h5,h6{font-size:var(--fs-1);margin:var(--sp-3) 0 var(--sp-1);letter-spacing:0}
p{margin:0 0 var(--sp-2);overflow-wrap:break-word;orphans:2;widows:2;text-wrap:pretty}
ul,ol{margin:0 0 var(--sp-2);padding-left:4.5mm}
li{margin:0 0 1.2mm;overflow-wrap:break-word;text-wrap:pretty}
li::marker{color:var(--muted)}
${TICK_CSS}
table{width:100%;border-collapse:collapse;font-size:var(--fs-1);line-height:1.35;margin:0 0 var(--sp-3);font-variant-numeric:tabular-nums lining-nums}
th{font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--muted);text-align:left;vertical-align:bottom;padding:0 3mm 1.6mm 0;border-bottom:.75pt solid var(--ink);overflow-wrap:break-word;hyphens:manual}
td{padding:1.7mm 3mm 1.7mm 0;vertical-align:top;border-bottom:.4pt solid var(--line);overflow-wrap:break-word;hyphens:manual}
th:last-child,td:last-child{padding-right:0}
:is(td,th).nv-num{text-align:right;white-space:nowrap}
:is(td,th).nv-num+:is(td,th){padding-left:3mm}
tr{break-inside:avoid}
blockquote{margin:0 0 var(--sp-3);padding:0 0 0 var(--sp-4);border-left:.75pt solid var(--line);color:var(--ink)}
.note{background:var(--soft);border-radius:var(--r-1);padding:3mm 4mm;font-size:var(--fs-1);margin:0 0 var(--sp-2)}
.note p:last-child{margin:0}
figure{margin:0 0 var(--sp-3)}
.nv-b figure{margin:var(--sp-2) 0 var(--sp-4)}
.nv-b img{display:block;max-width:100%;height:auto;max-height:160mm;object-fit:contain}
pre{background:var(--soft);padding:2.4mm 3mm;font-size:8pt;line-height:1.35;margin:0 0 var(--sp-2);white-space:pre-wrap;overflow-wrap:anywhere}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
p code{background:var(--soft);padding:0 .8mm;font-size:.92em}
mark{background:var(--accent-2);color:inherit;padding:0 .6mm}
a{color:inherit}
hr{border:0;border-top:.4pt solid var(--line);margin:var(--sp-3) 0}
.mrow{display:grid;grid-template-columns:24mm 1fr;gap:.8mm 3mm;font-size:var(--fs-1)}
.mrow dt{color:var(--muted)}.mrow dd{margin:0}
.band{display:grid;grid-template-columns:repeat(var(--n,4),1fr);background:var(--dark);color:var(--on-dark)}
.band div{padding:2.8mm 4mm}.band b{display:block;font-size:var(--fs-3)}.band span{font-size:var(--fs-0);opacity:.8}
.kicker{font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;letter-spacing:.01em;color:var(--muted);margin:0 0 var(--sp-2);line-height:1.3}
.display{font-family:var(--font-head);font-size:var(--fs-8);line-height:.95;letter-spacing:var(--display-tracking);font-weight:var(--display-weight);margin:0 0 var(--sp-4);text-wrap:balance}
.lead{font-size:var(--fs-3);line-height:1.36;color:var(--ink);margin:0 0 var(--sp-3);max-width:130mm;text-wrap:pretty}
.muted{color:var(--muted)}
.rule{width:14mm;height:.9mm;background:var(--accent);border:0;margin:0 0 var(--sp-4)}
.figures{display:grid;grid-template-columns:repeat(auto-fit,minmax(30mm,1fr));gap:var(--sp-5);align-items:start}
.figures>div{min-width:0;border-top:.75pt solid var(--accent);padding-top:var(--sp-2)}
.figures b{display:block;white-space:nowrap;font-family:var(--font-head);font-size:var(--fs-6);line-height:1;font-weight:var(--display-weight);letter-spacing:var(--head-tracking);color:var(--ink);font-variant-numeric:tabular-nums lining-nums}
.figures span{display:block;margin-top:var(--sp-1);font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--muted);line-height:1.3}
.figures small{display:block;margin-top:.6mm;font-size:var(--fs-0);color:var(--muted);line-height:1.3}
.figures.on-accent,.figures.on-dark,.figures.quiet{padding:var(--sp-5) var(--sp-5)}
.figures.on-accent>div,.figures.on-dark>div{border-top-color:currentColor}
.figures.on-accent{background:var(--accent);color:var(--on-accent)}.figures.on-accent :is(b,span,small){color:var(--on-accent)}
.figures.on-dark{background:var(--dark);color:var(--on-dark)}.figures.on-dark :is(b,span,small){color:var(--on-dark)}
.figures.quiet{background:var(--soft)}
.panel{background:var(--soft);border-radius:var(--r-1);padding:var(--sp-5)}
.panel.strong{background:var(--accent);color:var(--on-accent)}.panel.strong :is(h2,h3,.kicker,p,li){color:var(--on-accent)}
.panel.dark{background:var(--dark);color:var(--on-dark)}.panel.dark :is(h2,h3,.kicker,p,li){color:var(--on-dark)}
.panel>:last-child{margin-bottom:0}
.callout{position:relative;padding:var(--sp-4) 0 0;font-family:var(--font-head);font-size:var(--fs-4);line-height:1.28;font-weight:var(--head-weight);letter-spacing:var(--head-tracking);color:var(--ink);margin:0 0 var(--sp-4);text-wrap:balance}
.callout::before{content:"";position:absolute;left:0;top:0;width:12mm;height:.9mm;background:var(--accent)}
.pull{position:relative;margin:0 0 var(--sp-4);padding:var(--sp-4) 0 0;border:0;max-width:130mm}
.pull::before{content:"";position:absolute;left:0;top:0;width:12mm;height:.9mm;background:var(--accent)}
.pull,.pull p{font-family:var(--font-serif);font-size:20pt;line-height:1.24;font-weight:400;letter-spacing:-.01em;color:var(--ink);text-wrap:balance}
.pull p{margin:0}
.pull cite{display:block;margin-top:var(--sp-3);font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;font-style:normal;color:var(--muted);letter-spacing:0}
.stat b{display:block;font-family:var(--font-head);font-size:var(--fs-10);line-height:.92;font-weight:var(--display-weight);letter-spacing:var(--display-tracking);color:var(--ink);white-space:nowrap;font-variant-numeric:tabular-nums lining-nums}
.stat span{display:block;margin-top:var(--sp-2);font-size:var(--fs-1);color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:var(--gutter);row-gap:var(--sp-5)}
.span-3{grid-column:span 3}.span-4{grid-column:span 4}.span-5{grid-column:span 5}.span-6{grid-column:span 6}.span-7{grid-column:span 7}.span-8{grid-column:span 8}.span-9{grid-column:span 9}.span-12{grid-column:span 12}
.grid>*{min-width:0}
.bleed{margin-left:calc(-1 * var(--margin));margin-right:calc(-1 * var(--margin));padding-left:var(--margin);padding-right:var(--margin)}
.caption{font-size:var(--fs-0);color:var(--muted);margin:var(--sp-1) 0 0;line-height:1.4}
.callout>:last-child{margin-bottom:0}
.cols-2,.cols-3,.cols-2-1,.cols-1-2{display:grid;gap:var(--sp-5)}
.cols-2{grid-template-columns:1fr 1fr}.cols-3{grid-template-columns:1fr 1fr 1fr}.cols-2-1{grid-template-columns:2fr 1fr}.cols-1-2{grid-template-columns:1fr 2fr}
.cols-2>*,.cols-3>*,.cols-2-1>*,.cols-1-2>*{min-width:0}
.stack{display:flex;flex-direction:column;gap:var(--sp-4)}.stack>*{margin-bottom:0}
ol.steps{list-style:none;counter-reset:st;padding:0;margin:0 0 var(--sp-3)}
ol.steps>li{counter-increment:st;position:relative;padding:0 0 0 8mm;margin:0 0 var(--sp-3)}
ol.steps>li::before{content:counter(st);position:absolute;left:0;top:0;font-family:var(--font-head);font-weight:var(--head-weight);font-size:var(--fs-2);line-height:inherit;color:var(--accent-strong);font-variant-numeric:lining-nums}
.bars{display:flex;flex-direction:column;gap:var(--sp-2)}
.bar{display:grid;grid-template-columns:34mm 1fr auto;align-items:center;gap:var(--sp-3);font-size:var(--fs-1)}
.bar::after{content:"";grid-column:2;grid-row:1;height:3mm;background:linear-gradient(90deg,var(--accent) calc(var(--v,0)*100%),var(--hair) 0)}
.bar.hi::after{background:linear-gradient(90deg,var(--highlight) calc(var(--v,0)*100%),var(--hair) 0)}
.bar>span{grid-column:1;grid-row:1;color:var(--ink)}.bar>b{grid-column:3;grid-row:1;font-variant-numeric:tabular-nums;font-weight:600}
dl.kv{display:grid;grid-template-columns:auto 1fr;margin:0;border-top:.75pt solid var(--ink)}
dl.kv>div{display:contents}
dl.kv dt,dl.kv dd{padding:1.7mm 0;border-bottom:.4pt solid var(--line);margin:0}
dl.kv dt{font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--muted);padding-right:var(--sp-5);line-height:1.9}
ol.timeline{list-style:none;padding:0;margin:0;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:var(--gutter);border-top:.75pt solid var(--ink)}
ol.timeline>li{padding-top:var(--sp-2);margin:0}
ol.timeline>li>b{display:block;font-family:var(--font-label);font-size:var(--fs-0);font-weight:600;color:var(--accent-strong);margin-bottom:var(--sp-1)}
.nv-b>:first-child{margin-top:0}.nv-b>:last-child{margin-bottom:0}
.nv-foot{display:flex;justify-content:space-between;align-items:baseline;gap:var(--sp-3);align-self:stretch;font-family:var(--font-label);font-size:var(--fs-0);color:var(--muted);border-top:.4pt solid var(--line);padding-top:var(--sp-2);font-variant-numeric:tabular-nums lining-nums;line-height:1.3}
nv-logo,.nv-logo{display:inline-block}
.nv-logo{height:12mm;width:auto;max-width:80mm;object-fit:contain}
.nv-logo-name{font-family:var(--font-head);font-weight:var(--head-weight);font-size:var(--fs-2);letter-spacing:var(--head-tracking)}
.nv-rest h2:first-child{margin-top:0}
svg{max-width:100%;overflow:visible}
${TEMPLATE_CSS}
${d.kind.id === 'slides' ? SLIDE_CSS : ''}
`;
}

/**
 * The page's own script: plain browser JavaScript, the one script the page may run (its nonce). It reads the layout as
 * data into a document that cannot run anything (DOMParser), keeps only what its allow list names, places the note's
 * blocks and the logo, waits for the type and pictures, then measures each page and says what is wrong in
 * window.__report (src/main/brand-print.ts waits for it, then prints or takes the pages' pictures).
 */
const DESIGN_JS = String.raw`(function(){
var D=JSON.parse(document.getElementById('nv-data').textContent);
var MM=96/25.4;
var TAGS={section:1,div:1,span:1,p:1,h1:1,h2:1,h3:1,h4:1,h5:1,h6:1,ul:1,ol:1,li:1,table:1,thead:1,tbody:1,tfoot:1,tr:1,th:1,td:1,colgroup:1,col:1,caption:1,strong:1,b:1,em:1,i:1,u:1,s:1,small:1,sup:1,sub:1,br:1,hr:1,blockquote:1,figure:1,figcaption:1,header:1,footer:1,aside:1,article:1,main:1,dl:1,dt:1,dd:1,mark:1,q:1,cite:1,abbr:1,time:1,'nv-block':1,'nv-logo':1,'nv-page-number':1};
var SVG={svg:1,g:1,path:1,rect:1,circle:1,ellipse:1,line:1,polyline:1,polygon:1,text:1,tspan:1,defs:1,lineargradient:1,radialgradient:1,stop:1,clippath:1,title:1,desc:1};
var ATTR={'class':1,style:1,colspan:1,rowspan:1,ref:1,role:1,lang:1,dir:1,id:1,'data-fit':1,'data-sizes':1,'data-grow-max':1,'data-head':1,'data-side':1,
viewbox:1,width:1,height:1,x:1,y:1,x1:1,y1:1,x2:1,y2:1,cx:1,cy:1,r:1,rx:1,ry:1,d:1,points:1,fill:1,stroke:1,'stroke-width':1,'stroke-linecap':1,'stroke-linejoin':1,'stroke-dasharray':1,opacity:1,'fill-opacity':1,'stroke-opacity':1,transform:1,'text-anchor':1,'dominant-baseline':1,'font-size':1,'font-weight':1,'font-family':1,'letter-spacing':1,offset:1,'stop-color':1,'stop-opacity':1,gradienttransform:1,gradientunits:1,preserveaspectratio:1,'clip-path':1,dx:1,dy:1,'fill-rule':1,'clip-rule':1,xmlns:1};
function cleanCss(s){return String(s||'').replace(/url\s*\(\s*(?!['"]?#[\w-]+['"]?\s*\))[^)]*\)/gi,'none').replace(/@(import|font-face|page|namespace)\b[^;{]*(;|\{[^{}]*(\{[^{}]*\}[^{}]*)*\})/gi,'').replace(/(image-set|src|expression|element)\s*\(/gi,'none(').replace(/position\s*:\s*fixed/gi,'position:absolute');}
function clean(node){
  var kids=Array.prototype.slice.call(node.childNodes);
  for(var i=0;i<kids.length;i++){var k=kids[i];
    if(k.nodeType===3)continue;
    if(k.nodeType!==1){k.remove();continue;}
    var svg=k.namespaceURI==='http://www.w3.org/2000/svg';
    var name=String(k.localName).toLowerCase();
    if(svg?!SVG[name]:!TAGS[name]){if(svg||/^(script|style|iframe|object|embed|template|noscript|title|textarea|select|img|picture|video|audio|canvas|svg|math)$/.test(name))k.remove();else{clean(k);while(k.firstChild)k.parentNode.insertBefore(k.firstChild,k);k.remove();}continue;}
    var at=Array.prototype.slice.call(k.attributes);
    for(var j=0;j<at.length;j++){var a=at[j].name.toLowerCase();var v=at[j].value;
      if(!ATTR[a]||/^on/.test(a)||/javascript:/i.test(v)||(/url\s*\(/i.test(v)&&!/^\s*url\(#[\w-]+\)\s*$/.test(v)&&a!=='style')){k.removeAttribute(at[j].name);continue;}
      if(a==='style')k.setAttribute('style',cleanCss(v));
      if(a==='id')k.setAttribute('id','d-'+v.replace(/[^\w-]/g,''));
    }
    clean(k);
  }
}
var doc=new DOMParser().parseFromString(D.layout,'text/html');
var css='';
var styles=doc.querySelectorAll('style');
for(var s=0;s<styles.length;s++){css+=cleanCss(styles[s].textContent)+'\n';styles[s].remove();}
// A reference to an #id inside the layout's SVG follows its new name.
css=css.replace(/#([A-Za-z][\w-]*)\b(?=[^{}]*\{)/g,function(m,id){return doc.getElementById(id)?'#d-'+id:m;});
var idRefs=doc.querySelectorAll('[fill^="url(#"],[stroke^="url(#"],[clip-path^="url(#"]');
for(var r=0;r<idRefs.length;r++)['fill','stroke','clip-path'].forEach(function(a){var v=idRefs[r].getAttribute(a);if(v&&/^url\(#/.test(v))idRefs[r].setAttribute(a,v.replace('url(#','url(#d-'));});
Array.prototype.slice.call(doc.querySelectorAll('nv-block[id]:not([ref])')).forEach(function(e){e.setAttribute('ref',e.getAttribute('id'));});
clean(doc.body);
var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
var root=document.getElementById('doc');
var tops=Array.prototype.slice.call(doc.body.childNodes);
var loose=null;
tops.forEach(function(n){
  if(n.nodeType===1&&n.localName==='section'){if(!n.classList.contains('page')&&!n.classList.contains('flow'))n.classList.add('flow');loose=null;root.appendChild(document.importNode(n,true));}
  else if(n.nodeType===1||(n.nodeType===3&&n.textContent.trim())){if(!loose){loose=document.createElement('section');loose.className='flow';root.appendChild(loose);}loose.appendChild(document.importNode(n,true));}
});
var used={},twice=[];
Array.prototype.slice.call(root.querySelectorAll('nv-block')).forEach(function(el){
  var ref=String(el.getAttribute('ref')||'').trim().toLowerCase();var n=/^b(\d+)$/.exec(ref);var i=n?Number(n[1])-1:-1;
  if(i<0||i>=D.blocks.length){el.remove();return;}
  if(used[i]){twice.push(ref);el.remove();return;}
  used[i]=1;var box=document.createElement('div');box.className='nv-b';
  var st=el.getAttribute('style');if(st)box.setAttribute('style',st);var cl=el.getAttribute('class');if(cl)box.className+=' '+cl;
  box.innerHTML=D.blocks[i];el.replaceWith(box);
});
var unused=[];for(var b=0;b<D.blocks.length;b++)if(!used[b])unused.push('b'+(b+1));
if(D.keepAll&&unused.length){var rest=document.createElement('section');rest.className='flow nv-rest';unused.forEach(function(ref){var box=document.createElement('div');box.className='nv-b';box.innerHTML=D.blocks[Number(ref.slice(1))-1];rest.appendChild(box);});root.appendChild(rest);}
Array.prototype.slice.call(root.querySelectorAll('nv-logo')).forEach(function(el){
  var role=el.getAttribute('role')==='onDark'?'onDark':'primary';var src=D.logos[role]||D.logos.primary||D.logos.onDark;
  var out;if(src){out=document.createElement('img');out.className='nv-logo';out.src=src;out.alt=D.brand||'Logo';}else if(D.brand){out=document.createElement('span');out.className='nv-logo-name';out.textContent=D.brand;}else{el.remove();return;}
  var st=el.getAttribute('style');if(st)out.setAttribute('style',st);el.replaceWith(out);
});
function settle(){var imgs=Array.prototype.slice.call(document.images);var loads=(D.faces||[]).map(function(f){return document.fonts.load('600 16px "'+f+'"').catch(function(){});});return Promise.all(loads).then(function(){return Promise.all([document.fonts?document.fonts.ready:null].concat(imgs.map(function(i){return i.complete?null:new Promise(function(r){i.onload=i.onerror=r;});})));});}
/** Whether a typeface is on this PC or loaded by the page: text set in it measures differently from the generic faces. */
function fontThere(name){var c=document.createElement('canvas').getContext('2d');var t='Hamburgefonstiv 0123456789 QWxyz';return ['monospace','serif','sans-serif'].some(function(g){c.font='40px '+g;var a=c.measureText(t).width;c.font='40px "'+name+'",'+g;return Math.abs(c.measureText(t).width-a)>0.5;});}
var fontNotes=[];
/** A kit's typeface this PC lacks is dropped for the pairing (and said, once); a shipped face that did not load is said. */
function checkFonts(){var de=document.documentElement,cs=getComputedStyle(de);var miss=(D.kitFonts||[]).filter(function(n){return !fontThere(n);});
  if(miss.length){['--font-head','--font-body'].forEach(function(k){var v=cs.getPropertyValue(k).trim();miss.forEach(function(n){v=v.split('"'+n+'",').join('');});de.style.setProperty(k,v);});fontNotes.push('the brand kit’s '+(miss.length===1?'font “'+miss[0]+'” is':'fonts “'+miss.join('”, “')+'” are')+' not on this PC: the design uses Ironleaf’s pairing instead');}
  (D.faces||[]).forEach(function(f){if(!fontThere(f))fontNotes.push('the '+f+' typeface did not load: a system face stands in');});}
/** Numbers in a table column sit to the right, tabular, with their heading (a column mostly of figures). */
var NUM=/^[−\-–+±~≈]?\s*[$€£¥]?\s*\d[\d.,]*\s*(%|pts?|k|m|bn|x|×|h|hrs?|days?|weeks?)?$/i;
function alignNumbers(){Array.prototype.slice.call(root.querySelectorAll('table')).forEach(function(t){var rows=Array.prototype.slice.call(t.rows),cols={};
  rows.forEach(function(r){Array.prototype.slice.call(r.cells).forEach(function(c,i){if(c.localName!=='td')return;var x=(c.textContent||'').trim();if(!x)return;var k=cols[i]||(cols[i]={n:0,all:0});k.all++;if(NUM.test(x))k.n++;});});
  rows.forEach(function(r){Array.prototype.slice.call(r.cells).forEach(function(c,i){var k=cols[i];if(i>0&&k&&k.all&&k.n/k.all>=0.6)c.classList.add('nv-num');});});});}
/** Lines an element's words take. */
function linesOf(el){var cs=getComputedStyle(el);var lh=parseFloat(cs.lineHeight);if(!lh)lh=parseFloat(cs.fontSize)*1.2;return Math.round(el.getBoundingClientRect().height/lh);}
/** A heading with data-fit="N" and data-sizes="pt,pt,…" is set at the first size whose lines are N or fewer. */
function fitLines(){Array.prototype.slice.call(root.querySelectorAll('[data-fit]')).forEach(function(el){var max=Number(el.getAttribute('data-fit'))||3;var sizes=String(el.getAttribute('data-sizes')||'').split(',').map(Number).filter(function(x){return x>0;});var fit=null;for(var i=0;i<sizes.length;i++){el.style.fontSize=sizes[i]+'pt';if(linesOf(el)<=max){if(fit===null)fit=sizes[i];if(!widowed(el)){fit=sizes[i];break;}}}if(fit!==null)el.style.fontSize=fit+'pt';});}
/** The last word of a heading alone on its line (a widow): the element, else null. */
function widowed(el){var w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),last=null,n;while((n=w.nextNode()))if(n.textContent.trim())last=n;if(!last)return false;var tx=last.textContent.replace(/\s+$/,'');var sp=tx.lastIndexOf(' ');if(sp<0||linesOf(el)<2)return false;var rg=document.createRange();rg.setStart(last,sp+1);rg.setEnd(last,tx.length);var a=rg.getClientRects()[0];rg.setStart(last,Math.max(0,sp-1));rg.setEnd(last,sp);var b=rg.getClientRects()[0];return !!(a&&b&&a.top-b.top>2);}
/** A fixed template page (class t-fixed) takes up its room: its spacing (and, a little, its display type) grows until the
 *  content meets the footer, or shrinks when it runs over. One deliberate rhythm, never a hole at the foot. */
function tGrow(){Array.prototype.slice.call(root.querySelectorAll('section.page.t-fixed')).forEach(function(sec){
  var foot=sec.querySelector(':scope>.nv-foot');var kids=Array.prototype.slice.call(sec.children).filter(function(k){return k!==foot&&getComputedStyle(k).position!=='absolute';});if(!kids.length)return;
  function limit(){var r=sec.getBoundingClientRect();return foot?foot.getBoundingClientRect().top-(D.page.w>D.page.h?3:5)*MM:r.bottom-8*MM;}
  // How far the content reaches: its words, pictures and rules (a box stretched to fill the page is not content).
  function bottom(){var b=0;kids.forEach(function(k){var all=k.querySelectorAll('*');if(!all.length&&words(k))b=Math.max(b,k.getBoundingClientRect().bottom);for(var i=0;i<all.length;i++){var e=all[i];if(e.closest('svg')&&e.localName!=='svg')continue;var q=e.getBoundingClientRect();if(!q.height)continue;if(e.children.length&&!ownText(e)&&e.localName!=='svg'&&!parseFloat(getComputedStyle(e).borderBottomWidth))continue;b=Math.max(b,q.bottom);}});return b;}
  function set(g){sec.style.setProperty('--g',g.toFixed(3));}
  var heads=Array.prototype.slice.call(sec.querySelectorAll('[data-sizes]')).map(function(el){return {el:el,base:parseFloat(el.style.fontSize)||parseFloat(getComputedStyle(el).fontSize)*0.75,max:Number(el.getAttribute('data-fit'))||3};});
  function setT(t){sec.style.setProperty('--gt',t.toFixed(3));sec.style.setProperty('--gb',(1+(t-1)*0.45).toFixed(3));heads.forEach(function(h){var pt=Math.min(104,h.base*t);h.el.style.fontSize=pt.toFixed(1)+'pt';for(var i=0;i<12&&(linesOf(h.el)>h.max||widowed(h.el))&&pt>h.base;i++){pt=Math.max(h.base,pt*0.94);h.el.style.fontSize=pt.toFixed(1)+'pt';}});}
  function inside(k){var kb=k.getBoundingClientRect().bottom+2;return Array.prototype.every.call(k.children,function(c){return c.getBoundingClientRect().bottom<=kb;});}
  // A big number never runs out of its column into the one beside it.
  function narrow(){return Array.prototype.every.call(sec.querySelectorAll('.t-hero-v,.t-fig-v,.t-s-big,.t-display,.t-h1'),function(el){var p=el.parentElement.getBoundingClientRect(),q=el.getBoundingClientRect();return q.right<=p.right+2&&el.scrollWidth<=Math.max(el.clientWidth,q.width)+2;});}
  function fits(){return bottom()<=limit()+0.5&&kids.every(inside)&&narrow();}
  function search(){var lo=0.7,hi=Number(sec.getAttribute('data-grow-max'))||1.9;set(1);
    if(!fits()){hi=1;}else{lo=1;}
    for(var i=0;i<9;i++){var mid=(lo+hi)/2;set(mid);if(fits())lo=mid;else hi=mid;}
    set(lo);return fits();}
  // Still too full at the tightest spacing: its display type steps down its own sizes (data-sizes) and it tries again.
  var ok=search();
  for(var step=0;step<3&&!ok;step++){var smaller=false;heads.forEach(function(h){var list=String(h.el.getAttribute('data-sizes')).split(',').map(Number);var now=parseFloat(h.el.style.fontSize)||list[0];var next=list.filter(function(x){return x<now-0.1;})[0];if(next){h.el.style.fontSize=next+'pt';h.base=next;smaller=true;}});if(!smaller)break;ok=search();}
  // Room to spare even with generous spacing (a short note on a fixed page): the type grows too, the display a step
  // and the reading text a little, until the page is full; one deliberate scale, never a hole at the foot.
  if(ok){var room=limit()-bottom(),pageH=sec.getBoundingClientRect().height;var best=1;
    if(room>pageH*0.04){for(var t=1.08;t<=(D.page.w>D.page.h?1.7:1.6)+0.001;t+=0.08){setT(t);if(search())best=t;else break;}setT(best);search();}}
  });}
function words(el){return (el.textContent||'').replace(/\s+/g,' ').trim().slice(0,50);}
/** Whether an element holds words of its own (a text node of its own, not only in its children). */
function ownText(el){for(var c=el.firstChild;c;c=c.nextSibling)if(c.nodeType===3&&c.textContent.trim())return true;return false;}
/** The painted lines, images and charts may extend past their own box even when the box fits. */
function contentRects(el){
  if(el.matches('img,svg'))return [el.getBoundingClientRect()];
  var rects=[],range=document.createRange();
  for(var c=el.firstChild;c;c=c.nextSibling){
    if(c.nodeType!==3||!c.textContent.trim())continue;
    range.selectNodeContents(c);
    rects.push.apply(rects,Array.from(range.getClientRects()).filter(function(q){return q.width&&q.height;}));
  }
  return rects;
}
function clippedBy(el,rects,sec){
  for(var p=el;p&&p!==sec;p=p.parentElement){
    var style=getComputedStyle(p);
    var x=/^(hidden|clip|scroll|auto)$/.test(style.overflowX),y=/^(hidden|clip|scroll|auto)$/.test(style.overflowY);
    // A chart's own SVG viewport bounds its internals, which are considered one image here.
    if(p===el&&el.matches('img,svg')||!x&&!y||style.display==='inline')continue;
    var q=p.getBoundingClientRect();
    if(rects.some(function(r){return (x&&(r.left<q.left-MM||r.right>q.right+MM))||(y&&(r.top<q.top-MM||r.bottom>q.bottom+MM));}))return p;
  }
  return null;
}
/** A big number never wraps: one too wide for its box is set smaller until it fits (to 10pt at the least). */
/**
 * A content slide whose body leaves the room under its headline mostly empty is set larger to fill it (23 Nov 2026: a
 * chart or a few figures centred in a band of white under the headline read as stranded, the axis decks lost most on).
 * The body's own type and spacing tokens are made larger, so every size is a real one (the PowerPoint file reads the
 * same sizes and boxes as the picture): at most 1.35 times, no words past the headline's size (a hero number already
 * past it keeps its own), nothing past the footer or the page's edge, no word broken and no column squeezed. Title,
 * cover and closing slides keep theirs.
 */
function grow(){
  if(!D.grow)return;
  var secs=Array.prototype.slice.call(root.children).filter(function(x){return x.classList.contains('page');});
  secs.forEach(function(sec,si){
    if(si===0||si===secs.length-1||sec.querySelector('.display'))return;
    var body=null;for(var c=sec.firstElementChild;c;c=c.nextElementSibling)if(c.classList.contains('fill')&&!c.classList.contains('nv-foot')){body=c;break;}
    if(!body)return;
    var head=null;for(var p=body.previousElementSibling;p&&!head;p=p.previousElementSibling)head=p.matches('h1,h2,h3')?p:p.querySelector('h1,h2,h3');
    if(!head)return;
    var headSize=parseFloat(getComputedStyle(head).fontSize);
    var foot=sec.querySelector('.nv-foot');
    var parts=Array.prototype.slice.call(body.querySelectorAll('*'));
    function extent(){var e={top:1e9,bottom:-1e9,right:-1e9};parts.forEach(function(x){if(x.closest('svg')&&x.localName!=='svg')return;var q=x.getBoundingClientRect();if(!q.width||!q.height)return;var cs=getComputedStyle(x);if(cs.display==='none'||cs.visibility==='hidden')return;var painted=cs.backgroundColor&&cs.backgroundColor!=='rgba(0, 0, 0, 0)'&&cs.backgroundColor!=='transparent';var bt=parseFloat(cs.borderTopWidth)||0,bb=parseFloat(cs.borderBottomWidth)||0;
      // A box seen only by its rules (a stretched column with a line on top) reaches only as far as its rules.
      var top=q.top,bottom=q.bottom;if(!(painted||x.localName==='svg'||(ownText(x)&&words(x)))){if(!bt&&!bb)return;top=bt?q.top:q.bottom-bb;bottom=bb?q.bottom:q.top+bt;}
      e.top=Math.min(e.top,top);e.bottom=Math.max(e.bottom,bottom);if(!x.closest('.figures b,.stat b'))e.right=Math.max(e.right,q.right);});return e;}
    function room(){var b=body.getBoundingClientRect(),bottom=b.bottom;if(foot)bottom=Math.min(bottom,foot.getBoundingClientRect().top-2*MM);return {top:b.top,bottom:bottom};}
    var r0=room(),e0=extent();
    if(e0.bottom<e0.top||(e0.bottom-e0.top)/(r0.bottom-r0.top)>=0.9)return;
    // Sizes in points: a size at the headline's or above (a hero number) keeps it; any other grows to the headline's at most.
    var headPt=headSize*0.75;
    var base=parseFloat(getComputedStyle(body).fontSize);
    var edge=Math.max(e0.right,sec.getBoundingClientRect().right-16*MM)+1;
    function set(f){D.grow.fs.forEach(function(v,i){body.style.setProperty('--fs-'+i,(v>=headPt?v:Math.min(v*f,headPt)).toFixed(2)+'pt');});D.grow.sp.forEach(function(v,i){body.style.setProperty('--sp-'+(i+1),(v*f).toFixed(2)+'mm');});body.style.fontSize=(base>=headSize?base:Math.min(base*f,headSize)).toFixed(2)+'px';}
    function unset(){D.grow.fs.forEach(function(v,i){body.style.removeProperty('--fs-'+i);});D.grow.sp.forEach(function(v,i){body.style.removeProperty('--sp-'+(i+1));});body.style.removeProperty('font-size');}
    function fits(){var r=room(),e=extent();if(e.top<r.top-1||e.bottom>r.bottom+1||e.right>edge)return false;
      for(var i=0;i<parts.length;i++){var x=parts[i];if(!ownText(x)||!words(x)||x.closest('svg,.figures b,.stat b'))continue;var q=x.getBoundingClientRect(),z=parseFloat(getComputedStyle(x).fontSize),tx=(x.textContent||'').trim();
        if(tx.length>40&&q.height>z*4&&q.width/(z*0.5)<NARROW+2)return false;
        if(tx.length>1&&!/\s/.test(tx)){var rg=document.createRange();rg.selectNodeContents(x);var tops={};Array.prototype.slice.call(rg.getClientRects()).forEach(function(l){if(l.width>0)tops[Math.round(l.top)]=1;});if(Object.keys(tops).length>1)return false;}}
      return true;}
    for(var f=1.35;f>=1.05;f-=0.05){set(f);if(fits())return;}
    unset();
  });
}
function fitOne(b){var size=parseFloat(getComputedStyle(b).fontSize);var room=b.parentElement?b.parentElement.clientWidth:0;for(var i=0;i<30&&room>0&&b.scrollWidth>room+1&&size>13.3;i++){size*=0.92;b.style.fontSize=size+'px';}return size;}
/** A big number too wide for its box is set smaller; the figures of one band share one size (the smallest needed). */
function fitFigures(){Array.prototype.slice.call(root.querySelectorAll('.figures, .t-figs')).forEach(function(band){var bs=Array.prototype.slice.call(band.querySelectorAll(':scope>div>b, :scope>div>.t-fig-v'));if(!bs.length)return;var sizes=bs.map(fitOne);var least=Math.min.apply(null,sizes);bs.forEach(function(b){b.style.fontSize=least+'px';});});
  Array.prototype.slice.call(root.querySelectorAll('.stat b, .t-hero-v')).forEach(fitOne);}
var evidenceMoved=0,evidenceSplit=0;
// Plain, short report pages with the same running footer can share a reading grid.
// The open, specially laid out pages and any different footer retain their composition.
function joinSparseEvidence(){
  const flows=new Map();
  let run=[];
  const plain='p,ul,ol,table,figure,blockquote,h2,h3,h4,h5,h6,.nv-b';
  function flush(){
    if(run.length>1){
      const flow=document.createElement('section');
      flow.className='flow evidence';
      run[0].page.before(flow);
      flows.set(flow,run[0].foot);
      for(const {page,head,body} of run){
        const heading=document.createElement('h2');
        for(const attr of head.attributes)heading.setAttribute(attr.name,attr.value);
        heading.append(...head.childNodes);
        flow.append(heading,...body.children);
        page.remove();
      }
    }
    run=[];
  }
  for(const page of Array.from(root.children).slice(1)){
    const [head,body,foot]=page.children;
    const plainPage=page.className==='page'&&page.attributes.length===1&&page.children.length===3&&head.matches('h1:not([class],[style])')&&body.matches('div.fill')&&body.className==='fill'&&body.attributes.length===1&&foot.className==='nv-foot'&&!foot.hasAttribute('id')&&!foot.querySelector('[id]')&&body.children.length;
    if(!plainPage||Array.from(body.children).some(unit=>!unit.matches(plain)||unit.hasAttribute('style'))||ownText(body)||ownText(page)){
      flush();
      continue;
    }
    const content=Array.from(body.children).at(-1).getBoundingClientRect().bottom-head.getBoundingClientRect().top;
    if(content>page.getBoundingClientRect().height*0.46){
      flush();
      continue;
    }
    if(run.length&&run[0].foot.outerHTML!==foot.outerHTML)flush();
    run.push({page,head,body,foot});
  }
  flush();
  return flows;
}
function paginateEvidence(){
  if(!D.evidence)return;
  const merged=joinSparseEvidence();
  const headingTags='h2,h3,h4,h5,h6';
  for(const [flowIndex,flow] of Array.from(root.querySelectorAll(':scope > section.flow.evidence, :scope > section.flow.t-flow')).entries()){
    const tpl=flow.classList.contains('t-flow');
    const children=[];
    for(const node of flow.childNodes){
      if(node.nodeType===1)children.push(node);
      else if(node.nodeType===3&&node.textContent.trim()){
        const paragraph=document.createElement('p');
        paragraph.textContent=node.textContent;
        children.push(paragraph);
      }
    }
    if(!children.length)continue;
    const fits=body=>body.scrollHeight<=body.clientHeight+1;
    function nextPage(){
      const page=document.createElement('section');
      page.className=tpl?'page nv-evidence t-page t-body-page':'page nv-evidence';
      page.dataset.nvWordFlow=String(flowIndex);
      const head=document.createElement('header');
      if(tpl){
        // A template's body page: a quiet running head (the document and its maker), then the reading column.
        head.className='t-run';
        const left=document.createElement('span');
        left.textContent=flow.dataset.head||D.title;
        const right=document.createElement('span');
        right.textContent=flow.dataset.side||'';
        head.append(left,right);
      }else{
        head.className='nv-evidence-head';
        const label=document.createElement('p');
        label.textContent=merged.has(flow)?'Continued':'Supporting evidence';
        const title=document.createElement('h1');
        title.textContent=D.title;
        head.append(label,title);
      }
      const body=document.createElement('div');
      body.className=tpl?'fill nv-evidence-body t-body':'fill nv-evidence-body';
      let foot=merged.get(flow)?.cloneNode(true);
      if(!foot){
        foot=document.createElement('footer');
        foot.className='nv-foot';
        const end=document.createElement('span');
        end.textContent=D.foot||(tpl?D.title:'');
        foot.append(end,document.createElement('nv-page-number'));
      }
      page.append(head,body,foot);
      flow.before(page);
      return body;
    }
    let body=nextPage();
    for(let index=0;index<children.length;){
      // Take the opener as part of the paragraph, table or figure immediately after it.
      const units=[];
      while(index<children.length){
        const unit=children[index++];
        units.push(unit);
        if(!unit.matches(headingTags)&&!unit.matches('.t-open,.t-keep,.nv-b:has(> :is('+headingTags+'):only-child)'))break;
      }
      const last=units[units.length-1];
      const table=last.matches('table')?last:last.matches('.nv-b:has(> table:only-child)')?last.firstElementChild:null;
      let alreadyOnPage=body.childElementCount;
      // A section opener starts a fresh page when little of this one is left (or when it asks to).
      if(tpl&&alreadyOnPage&&units[0].matches('.t-open, .t-close')){
        const used=body.lastElementChild.getBoundingClientRect().bottom-body.getBoundingClientRect().top;
        if(units[0].matches('.t-break')||body.clientHeight-used<body.clientHeight*(units[0].matches('.t-close')?0.22:0.3)){body=nextPage();alreadyOnPage=0;}
      }
      body.append(...units);
      if(fits(body))continue;
      // A section that just misses closes up its space above before it moves to a page of its own.
      if(tpl&&alreadyOnPage&&units[0].matches('.t-open,.t-close')){units[0].style.marginTop='7mm';if(fits(body))continue;units[0].style.marginTop='';}
      if(alreadyOnPage){
        body=nextPage();
        evidenceMoved+=units.length;
        body.append(...units);
        if(fits(body))continue;
      }
      if(!table||!table.tHead||table.tBodies.length!==1||table.querySelector('[rowspan],table'))continue;
      const tbody=table.tBodies[0];
      const sourceRows=Array.from(tbody.rows);
      if(sourceRows.length<2)continue;
      // Size columns from the whole register before moving any of its records.
      // A page with short descriptions should use the same grid as the next page.
      const tableRows=Array.from(table.rows);
      const columnCount=tableRows.reduce((most,row)=>Math.max(most,Array.from(row.cells).reduce((total,cell)=>total+cell.colSpan,0)),0);
      const columnRow=tableRows.find(row=>row.cells.length===columnCount&&Array.from(row.cells).every(cell=>cell.colSpan===1));
      if(columnRow&&!table.querySelector('colgroup')){
        const widths=Array.from(columnRow.cells,cell=>cell.getBoundingClientRect().width);
        const total=widths.reduce((sum,width)=>sum+width,0);
        if(total>0){
          const group=document.createElement('colgroup');
          for(const width of widths){
            const col=document.createElement('col');
            col.style.width=(100*width/total)+'%';
            group.append(col);
          }
          table.tHead.before(group);
          table.classList.add('nv-table-continuation');
        }
      }
      const foot=table.tFoot;
      if(foot)foot.remove();
      const boundary=body.getBoundingClientRect().bottom;
      let firstSpill=sourceRows.findIndex(row=>row.getBoundingClientRect().bottom>boundary-2*MM);
      if(firstSpill===-1&&foot)firstSpill=sourceRows.length-1;
      if(firstSpill<=0){
        if(foot)table.append(foot);
        continue;
      }
      const remaining=sourceRows.slice(firstSpill);
      table.dataset.nvWordTable=String(index);
      const frame=table.cloneNode(true);
      frame.removeAttribute('id');
      for(const node of frame.querySelectorAll('[id]'))node.removeAttribute('id');
      frame.tBodies[0].replaceChildren();
      for(const row of remaining)row.remove();
      body=nextPage();
      let part=frame.cloneNode(true);
      body.append(part);
      evidenceSplit++;
      for(const row of remaining){
        const rows=part.tBodies[0];
        rows.append(row);
        const lastRow=row===remaining.at(-1);
        if(lastRow&&foot)part.append(foot);
        if(!fits(body)&&rows.rows.length>1){
          body=nextPage();
          part=frame.cloneNode(true);
          part.tBodies[0].append(row);
          if(lastRow&&foot)part.append(foot);
          body.append(part);
          evidenceSplit++;
        }
      }
    }
    // A last page left mostly empty (often "What happens next" alone) is pulled back onto the page before, set a little
    // closer (.t-snug), when it fits there (12 Dec 2026: four of eighteen designs ended on a page 35-47% empty).
    if(tpl){
      const mine=Array.from(root.querySelectorAll(':scope > section.t-body-page')).filter(p=>p.dataset.nvWordFlow===String(flowIndex));
      const lastPg=mine[mine.length-1],prevPg=mine[mine.length-2];
      const lb=lastPg&&lastPg.querySelector('.t-body'),pb=prevPg&&prevPg.querySelector('.t-body');
      const reach=b=>{const k=b.lastElementChild;return k?(k.getBoundingClientRect().bottom-b.getBoundingClientRect().top)/(b.clientHeight||1):0;};
      if(lb&&pb&&reach(lb)<0.45){
        const moved=Array.from(lb.children);
        prevPg.classList.add('t-snug');
        pb.append(...moved);
        if(fits(pb)){lastPg.remove();evidenceMoved+=moved.length;}
        else{lb.append(...moved);prevPg.classList.remove('t-snug');}
      }
    }
    flow.remove();
  }
}
function rgba(c){var m=/rgba?\(([^)]+)\)/.exec(c||'');if(!m)return null;var p=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
function lum(c){var f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b);}
function ratio(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}
/** The colour behind an element: the nearest box painted with a solid colour, else the paper (null over a picture or gradient). */
function behind(el){for(var e=el;e&&e.nodeType===1;e=e.parentElement){var cs=getComputedStyle(e);if(cs.backgroundImage&&cs.backgroundImage!=='none')return null;var c=rgba(cs.backgroundColor);if(c&&c.a>0.5)return c;}return {r:255,g:255,b:255,a:1};}
var INK={r:16,g:24,b:32,a:1},WHITE={r:255,g:255,b:255,a:1};
/** Characters a line below which a column reads as squeezed: a slide's few large words read well at fewer (a timeline's
 *  four columns of 15pt type, about 20 a line), so it is said there only when the column is truly narrow. */
var NARROW=D.page.w>D.page.h?15:22;
/** Each logo is the one made for what is behind it (the AI asked for one; the colour decides). */
function pickLogos(){var waits=[];Array.prototype.slice.call(root.querySelectorAll('img.nv-logo')).forEach(function(img){var bg=behind(img.parentElement);if(!bg)return;var dark=lum(bg)<0.35;var want=dark?(D.logos.onDark||''):(D.logos.primary||'');if(want&&img.getAttribute('src')!==want){img.src=want;if(img.decode)waits.push(img.decode().catch(function(){}));}});return Promise.all(waits);}
/** Words that don't read on their background are set in ink or white, whichever reads, and named. */
function fixContrast(problems,pageOf){var fixed={};Array.prototype.slice.call(root.querySelectorAll('*')).forEach(function(e){if(e.closest('svg')||!words(e))return;var own=false;for(var c=e.firstChild;c;c=c.nextSibling)if(c.nodeType===3&&c.textContent.trim()){own=true;break;}if(!own)return;var cs=getComputedStyle(e);var fg=rgba(cs.color);var bg=behind(e);if(!fg||!bg)return;var size=parseFloat(cs.fontSize);var big=size>=24||(size>=18.6&&Number(cs.fontWeight)>=600);var need=big?3:4.5;if(ratio(fg,bg)>=need)return;var to=ratio(INK,bg)>=ratio(WHITE,bg)?'#101820':'#ffffff';e.style.setProperty('color',to,'important');var p=pageOf(e);var k=p+':'+words(e).slice(0,20);if(!fixed[k]){fixed[k]=1;problems.push({page:p,kind:'contrast',words:'words that did not read on their background ("'+words(e)+'"): set in '+(to==='#ffffff'?'white':'ink')+' for now'});}});}
/** The smallest type for this kind (A4 7.5pt; a slide 14pt but its footer), and how near the trim words may sit. */
var MIN_PT=D.page.w>D.page.h?14:7.5,TRIM=4*MM;
var ACCENTS=(D.accents||[]).map(function(h){var x=parseInt(h.slice(1),16);return 'rgb('+(x>>16&255)+', '+(x>>8&255)+', '+(x&255)+')';});
/** Words on a painted box (a band, a panel): their colour is that box's business, not the page's accent count. */
function behindPainted(el){for(var e=el;e&&e!==root;e=e.parentElement){if(e.matches('section'))return false;var c=rgba(getComputedStyle(e).backgroundColor);if(c&&c.a>0.5)return true;}return false;}
/** A cover, title or display page: its open space is the design. */
function isCover(sec,si,secs){return sec.matches('.t-cover,.t-title,.t-poster,.t-statement')||!!sec.querySelector('.display')||(D.page.w>D.page.h&&!D.template&&(si===0||si===secs.length-1));}
function measure(pass){
  pass=pass||0;
  var problems=[],boxes=[],pageHeadings=[],pages=0,zoomed=false;var pageH=D.page.h*MM;
  var secs=Array.prototype.slice.call(root.children);
  var nums=[];
  secs.forEach(function(sec,si){
    var r=sec.getBoundingClientRect();
    if(sec.classList.contains('page')){pages++;var n=pages;nums.push([sec,n]);boxes.push({x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height});
      const readingBody=sec.querySelector('.nv-evidence-body')||sec;
      pageHeadings.push(Array.from(readingBody.querySelectorAll('h1,h2,h3,h4')).filter(el=>el.getClientRects().length).slice(0,6).map(words));
      var maxB=0,maxR=0,maxT=0,maxL=0,worst=null,spans=[],spillSaid=0,clipped=new Set();
      var all=sec.querySelectorAll('*');
      for(var i=0;i<all.length;i++){var e=all[i];var q=e.getBoundingClientRect();if(!q.width&&!q.height)continue;var cs=getComputedStyle(e);if(cs.visibility==='hidden'||cs.display==='none')continue;
        var inner=e.closest('svg')&&e.tagName.toLowerCase()!=='svg';if(inner)continue;
        if(ownText(e)||e.matches('img,svg')){
          var rects=contentRects(e),clip=rects.length?clippedBy(e,rects,sec):null;
          if(clip&&!clipped.has(clip)){
            clipped.add(clip);
            problems.push({page:n,kind:'over',words:'content is clipped inside its own box ("'+(words(e)||e.getAttribute('alt')||'figure')+'"): let the box grow or move part of it to another page'});
          }
          // Keep detecting off-page content by its block as well as its actual lines, including a box with mixed text.
          rects.push(q);
          rects.forEach(function(t){var b=t.bottom-r.bottom,rt=t.right-r.right;if(b>maxB){maxB=b;worst=e;}maxR=Math.max(maxR,rt);maxT=Math.max(maxT,r.top-t.top);maxL=Math.max(maxL,r.left-t.left);});
        }
        var painted=cs.backgroundColor&&cs.backgroundColor!=='rgba(0, 0, 0, 0)'&&cs.backgroundColor!=='transparent';
        if(!e.closest('footer,.nv-foot')&&(painted||((e.children.length===0||ownText(e))&&(words(e)||e.localName==='img'))||e.tagName.toLowerCase()==='svg'||cs.borderLeftWidth!=='0px'&&parseFloat(cs.borderLeftWidth)>2))spans.push([Math.max(q.top,r.top)-r.top,Math.min(q.bottom,r.bottom)-r.top]);
        // Words squeezed into a column too narrow for them (a few letters a line).
        // Counted in characters a line (about half the type size each), so a short item in a squeezed column counts too.
        if(ownText(e)&&q.width>0&&(e.textContent||'').trim().length>40){const per=q.width/(parseFloat(cs.fontSize)*0.5);if((q.width<24*MM||per<NARROW)&&q.height>parseFloat(cs.fontSize)*4)problems.push({page:n,kind:'narrow',words:'words squeezed into a column '+Math.round(q.width/MM)+' mm wide, about '+Math.round(per)+' characters a line ("'+words(e)+'"): give it room (35 or more a line)'});}
        // Words that spill out of their column (a figure set nowrap in a squeezed grid), or a number or single word
        // broken across lines ("41,00" then "0"): both read as broken, on paper and in PowerPoint.
        if(ownText(e)&&words(e)&&spillSaid<3){var rg=document.createRange();rg.selectNodeContents(e);var lr=Array.prototype.slice.call(rg.getClientRects()).filter(function(x){return x.width>0&&x.height>0;});
          if(lr.length){var pr=Math.max.apply(null,lr.map(function(x){return x.right;}));if(pr>q.right+2*MM&&q.width<40*MM){problems.push({page:n,kind:'narrow',words:'words spill out of a column '+Math.round(q.width/MM)+' mm wide ("'+words(e)+'"): give the column room, or fewer columns'});spillSaid++;}
            else{var tx=(e.textContent||'').trim();var tops={};lr.forEach(function(x){tops[Math.round(x.top)]=1;});if(tx.length>1&&!/\s/.test(tx)&&Object.keys(tops).length>1){problems.push({page:n,kind:'narrow',words:'"'+tx.slice(0,24)+'" is broken across lines: give it room or set it smaller'});spillSaid++;}}}}
        if(ownText(e)&&words(e)&&!e.closest('.nv-foot,footer')&&parseFloat(cs.fontSize)<MIN_PT*96/72-0.1)problems.push({page:n,kind:'small',words:'text smaller than '+MIN_PT+'pt ("'+words(e)+'")'});
        else if(e.children.length===0&&words(e)&&parseFloat(cs.fontSize)<7.4*96/72)problems.push({page:n,kind:'small',words:'text smaller than 7.5pt ("'+words(e)+'")'});
      }
      // The finish a design director looks for (12 Dec 2026): what a careful eye catches that the boxes alone don't.
      var cover=isCover(sec,si,secs);
      var heads=Array.prototype.slice.call(sec.querySelectorAll('h1,h2,.display,.t-display,.t-h1')).filter(function(h){return h.getClientRects().length&&!h.closest('.nv-foot');});
      var widowSaid=0;
      heads.forEach(function(h){
        if(widowSaid<2&&widowed(h)){h.style.textWrap='balance';if(widowed(h)){problems.push({page:n,kind:'widow',words:'the heading "'+words(h)+'" ends with one word alone on its last line: reword or rebalance it'});widowSaid++;}}
        if(h.matches('h1')&&!h.matches('.display,.t-display')){var hl=linesOf(h);if(hl>3)problems.push({page:n,kind:'lines',words:'the title "'+words(h)+'" runs to '+hl+' lines: keep it to three at most (shorter words or a smaller size)'});}
      });
      var texts2=[],sizes={},accentN=0,wide=null,near=null;
      for(var t2=0;t2<all.length;t2++){var x=all[t2];if(!ownText(x)||!words(x)||x.closest('svg'))continue;var xc=getComputedStyle(x);if(xc.display==='none'||xc.visibility==='hidden')continue;var xq=x.getBoundingClientRect();if(!xq.width)continue;
        var pt=Math.round(parseFloat(xc.fontSize)*72/96*2)/2;var inFoot=!!x.closest('.nv-foot,footer,.t-run');
        if(!inFoot&&pt>=8)sizes[pt]=1;
        if(!inFoot&&ACCENTS.indexOf(xc.color)>=0&&!behindPainted(x))accentN++;
        var tl=(x.textContent||'').trim().length;
        if(!wide&&tl>160&&pt<=11.5&&xq.width>125*MM&&x.matches('p,li,dd,blockquote,div,span'))wide=x;
        if(!near){var rects2=contentRects(x);for(var q2=0;q2<rects2.length;q2++){var c2=rects2[q2];if(c2.left<r.left+TRIM||c2.right>r.right-TRIM||c2.top<r.top+TRIM||c2.bottom>r.bottom-TRIM){near=x;break;}}}
      }
      if(wide)problems.push({page:n,kind:'measure',words:'body text runs '+Math.round(wide.getBoundingClientRect().width/MM)+' mm wide ("'+words(wide)+'"): keep reading lines to about 118 mm (a column, or a narrower box)'});
      if(near)problems.push({page:n,kind:'trim',words:'words sit within 4 mm of the page edge ("'+words(near)+'"): keep them inside the page margins'});
      var nSizes=Object.keys(sizes).length;
      if(!cover&&!sec.classList.contains('t-fixed')&&D.page.h>D.page.w&&nSizes>4)problems.push({page:n,kind:'sizes',words:nSizes+' text sizes on one page ('+Object.keys(sizes).sort(function(a,b){return a-b;}).join(', ')+'pt): use four at most'});
      if(accentN>3)problems.push({page:n,kind:'accent',words:accentN+' pieces of text in the brand colour on one page: keep the colour to one or two moments, the rest in ink'});
      Array.prototype.slice.call(sec.querySelectorAll('.figures, .t-figs')).forEach(function(band){var fs={};Array.prototype.slice.call(band.querySelectorAll(':scope>div>b, :scope>div>.t-fig-v')).forEach(function(b){fs[Math.round(parseFloat(getComputedStyle(b).fontSize))]=1;});if(Object.keys(fs).length>1)problems.push({page:n,kind:'figsize',words:'the figures in one band are set at different sizes: give them one size'});});
      // A section opener at the tail of a report belongs with its evidence on the next sheet.
      if(si+1<secs.length&&!sec.classList.contains('t-fixed')&&!isCover(sec,si,secs)){
        var reading=Array.from(sec.querySelectorAll('h2,h3,h4,h5,h6,p,li,td,th,figure,svg,img,blockquote,div,span,b')).filter(function(el){
          return !el.closest('footer,.nv-foot,svg *') && el.getBoundingClientRect().height>0 &&
            (el.matches('h2,h3,h4,h5,h6,figure,svg,img') || ownText(el)&&words(el));
        });
        var tail=reading[reading.length-1];
        var stranded=tail&&tail.closest('h2,h3,h4,h5,h6');
        if(stranded)problems.push({page:n,kind:'block',words:'Move the trailing heading "'+words(stranded)+'" onto the page with its content.'});
      }
      // Words over another box: a title running into a band above it, a panel laid over text (each pair once).
      var boxesP=[],texts=[];
      for(var o=0;o<all.length;o++){var oe=all[o];if(oe.closest('svg'))continue;var ocs=getComputedStyle(oe);var oq=oe.getBoundingClientRect();if(!oq.width||!oq.height)continue;var pc=ocs.backgroundColor&&ocs.backgroundColor!=='rgba(0, 0, 0, 0)'&&ocs.backgroundColor!=='transparent';if(pc||oe.localName==='img')boxesP.push([oe,oq]);if(ownText(oe)&&words(oe))texts.push([oe,oq]);}
      var overlapSaid=0;
      for(var ti=0;ti<texts.length&&overlapSaid<3;ti++){var te=texts[ti][0],tq=texts[ti][1];if(te.closest('.nv-foot'))continue;
        for(var bi=0;bi<boxesP.length;bi++){var be=boxesP[bi][0],bq=boxesP[bi][1];if(be===te||be.contains(te)||te.contains(be))continue;
          var ix=Math.min(tq.right,bq.right)-Math.max(tq.left,bq.left),iy=Math.min(tq.bottom,bq.bottom)-Math.max(tq.top,bq.top);
          if(ix>2*MM&&iy>2*MM&&ix*iy>0.15*tq.width*tq.height){problems.push({page:n,kind:'overlap',words:'words run into another box ("'+words(te)+'" over '+(be.localName==='img'?'a picture':'a coloured '+be.tagName.toLowerCase())+'): move one so they don\'t touch'});overlapSaid++;break;}
        }
      }
      // Words under the footer: a footer drawn over the page's content (a slide's footer sits at its foot by itself).
      var foot=sec.querySelector('.nv-foot');
      var under=null,low=0,fr=null;
      if(foot){fr=foot.getBoundingClientRect();for(var u=0;u<all.length;u++){var ue=all[u];if(foot.contains(ue)||ue.contains(foot)||ue.children.length||!words(ue))continue;var uq=ue.getBoundingClientRect();if(uq.right>fr.left&&uq.left<fr.right&&uq.top<fr.bottom-1)low=Math.max(low,uq.bottom);if(!under&&uq.bottom>fr.top+1&&uq.top<fr.bottom-1&&uq.right>fr.left&&uq.left<fr.right)under=ue;}
        // A panel or band that ends on the footer (not one running on to the page's foot, behind it by design): too
        // much in it for the page, said as one and fitted like words under the footer.
        for(var pb=0;pb<boxesP.length;pb++){var pe=boxesP[pb][0],pq=boxesP[pb][1];if(pe.contains(foot)||foot.contains(pe))continue;if(pq.bottom>fr.top+1&&pq.top<fr.top&&pq.bottom<r.bottom-MM&&pq.right>fr.left&&pq.left<fr.right){low=Math.max(low,pq.bottom);if(!under)under=pe;}}
        if(under)problems.push({page:n,kind:'over',words:'content runs under the footer ("'+words(under)+'"): leave the footer its own room at the foot of the page',shrink:Math.round((1-(fr.top-2*MM-r.top)/(low-r.top))*100)});}
      // Too much for the page: on the last look it is fitted (the type made smaller, no more than to 72%), else said. The
      // room is down to the footer's top when there is one, so the fitted page never lands its last lines on the footer.
      if((maxB>MM||under)&&D.fit&&pass===0){var bottom=Math.max(r.bottom+maxB,low),limit=fr?fr.top-2*MM:r.bottom-MM;var f=(limit-r.top)/(bottom-r.top);if(f<1&&f>=0.72){sec.style.zoom=String(f);sec.style.width=(D.page.w/f)+'mm';sec.style.height=(D.page.h/f)+'mm';zoomed=true;}}
      if(maxB>MM){var whole=(r.height+maxB)/r.height;problems.push({page:n,kind:'over',words:'content runs '+Math.round(maxB/MM)+' mm past the bottom edge and is cut off (from "'+words(worst)+'"): it is '+Math.round(whole*100)+'% of the page, so cut or shrink it by about '+Math.round((1-1/whole)*100+5)+'%',shrink:Math.round((1-1/whole)*100)});}
      if(maxR>MM)problems.push({page:n,kind:'over',words:'content runs '+Math.round(maxR/MM)+' mm past the right edge and is cut off'});
      if(maxT>MM||maxL>MM)problems.push({page:n,kind:'over',words:'content runs past the '+(maxT>MM?'top':'left')+' edge and is cut off'});
      // Empty room: the lower part of the page, or a gap between things (a cover's or a title page's space is its design).
      spans.sort(function(a,b){return a[0]-b[0];});var reach=0,gap=0,gapAt=0;spans.forEach(function(sp){if(sp[0]-reach>gap&&reach>0){gap=sp[0]-reach;gapAt=reach;}reach=Math.max(reach,sp[1]);});
      var titled=cover;
      var last=sec===secs[secs.length-1];
      var empty=(r.height-reach)/r.height;
      // Every page is checked but a cover (the last page of a running document may end part-way down).
      // A running page that ends where the next section opens may leave a little more.
      // The last page of a running document may end where its words end, if it is not close to blank.
      if(!titled&&(last&&!D.exact&&secs.length>1?empty>(sec.classList.contains('t-body-page')?0.75:0.62):empty>(sec.classList.contains('t-body-page')?0.36:sec.classList.contains('t-slide')?0.4:0.2)))problems.push({page:n,kind:'empty',words:'the lower '+Math.round(empty*100)+'% of the page is empty'});
      if(gap/r.height>(sec.classList.contains('t-slide')?0.4:0.22)&&!titled)problems.push({page:n,kind:'empty',words:'an empty gap of '+Math.round(gap/MM)+' mm ('+Math.round(gap/r.height*100)+'% of the page) from '+Math.round(gapAt/MM)+' mm down: bring things together or fill it'});
    } else {
      var printable=pageH-34*MM;var est=Math.max(1,Math.ceil((r.height-34*MM)/printable));var first=pages+1;pages+=est;
      problems.push({page:first,kind:'count',words:'Compose this running section as individual designed pages, with each heading and its evidence together.'});
      for(var p=0;p<est;p++){boxes.push({x:r.left+scrollX,y:r.top+scrollY+p*pageH,w:r.width,h:Math.min(pageH,r.height-p*pageH)});pageHeadings.push([]);}
      var missed=unused.filter(function(ref){return Number(ref.slice(1))<=D.asked;});
      if(sec.classList.contains('nv-rest')&&missed.length)problems.push({page:first,kind:'block',words:'blocks '+missed.join(', ')+' were never placed: they are added at the end, unstyled. Place each as an empty <nv-block ref="bN"></nv-block>'});
    }
  });
  if(zoomed){requestAnimationFrame(function(){requestAnimationFrame(function(){measure(1);});});return;}
  var pageOf=function(e){var sec=e.closest('#doc>section');var i=nums.findIndex(function(x){return x[0]===sec;});return i>=0?nums[i][1]:0;};
  fixContrast(problems,pageOf);
  fontNotes.forEach(function(w){problems.push({page:0,kind:'font',words:w});});
  if((D.logos.primary||D.logos.onDark)&&secs.length&&!secs[0].querySelector('img.nv-logo'))problems.push({page:1,kind:'logo',words:'the brand has a logo and it is not on the first page: place <nv-logo> there'});
  nums.forEach(function(x){Array.prototype.slice.call(x[0].querySelectorAll('nv-page-number')).forEach(function(el){el.textContent=x[1]+' of '+pages;});});
  if(twice.length)problems.push({page:0,kind:'block',words:'blocks placed more than once (only the first kept): '+twice.join(', ')});
  var seen={},out=[];problems.forEach(function(p){var k=p.page+p.kind+p.words;if(!seen[k]){seen[k]=1;out.push(p);}});
  out.sort(function(a,b){return Number(D.blockers.includes(b.kind))-Number(D.blockers.includes(a.kind));});
  window.__report={pages:pages,moved:evidenceMoved,split:evidenceSplit,cut:[],problems:out.slice(0,30),unused:D.keepAll?unused.filter(function(ref){return Number(ref.slice(1))<=D.asked;}):[],boxes:boxes,pageHeadings:pageHeadings};
}
settle().then(function(){checkFonts();alignNumbers();fitLines();}).then(pickLogos).then(grow).then(fitFigures).then(paginateEvidence).then(tGrow).then(function(){requestAnimationFrame(function(){requestAnimationFrame(function(){measure(0);});});});
})();`;

/** Read the composed pages for Word, rejoining evidence that was split for the physical PDF page size. */
export const WORD_READ_JS = `(() => {
  const sections=[];
  let flow;
  for(const page of document.querySelectorAll('#doc > section')){
    const copy=page.cloneNode(true);
    copy.querySelectorAll('nv-page-number, .nv-logo, .nv-logo-name').forEach(el=>el.remove());
    for(const chart of copy.querySelectorAll('svg')){
      const label=[chart.getAttribute('aria-label'),...Array.from(chart.querySelectorAll('text'),text=>text.textContent)].filter(Boolean).join(' · ');
      const replacement=document.createElement(chart.dataset.wordImage?'img':'p');
      if(chart.dataset.wordImage){
        replacement.src=chart.dataset.wordImage;
        replacement.alt=label;
      }else replacement.textContent=label;
      chart.replaceWith(replacement);
    }
    const id=copy.dataset.nvWordFlow;
    if(id===undefined){
      flow=undefined;
      sections.push(copy);
      continue;
    }
    const body=copy.querySelector(':scope > .nv-evidence-body');
    if(flow?.id!==id){
      flow={id,body,tables:new Map()};
      sections.push(copy);
    }
    for(const table of body.querySelectorAll('table[data-nv-word-table]')){
      const key=table.dataset.nvWordTable;
      const original=flow.tables.get(key);
      if(!original){
        flow.tables.set(key,table);
        continue;
      }
      for(const row of Array.from(table.tBodies[0].rows))original.tBodies[0].append(row);
      if(table.tFoot)original.append(table.tFoot);
      table.remove();
    }
    if(body!==flow.body)flow.body.append(...body.childNodes);
  }
  return sections.map(section=>section.innerHTML);
})()`;

export function designPage(d: DesignPageInput): string {
  const tok = Object.fromEntries(d.theme.tokens);
  const faces = [d.fonts?.sans ? 'Geist' : '', d.fonts?.serif ? 'Source Serif 4' : ''].filter(Boolean);
  const template = /\bt-(page|slide)\b/.test(d.layout);
  const data = { layout: d.layout, blocks: d.blocks, logos: d.logos, brand: d.brandName, title: d.title, foot: d.foot, keepAll: d.keepAll, page: d.kind.page, asked: d.asked ?? d.blocks.length, fit: d.fit === true, blockers: DESIGN_EXPORT_BLOCKERS, evidence: d.kind.id === 'report' || d.kind.id === 'proposal' || template, exact: !!d.kind.pages, template, kitFonts: d.theme.kitFonts ?? [], faces, accents: [tok.accent, tok['accent-strong']].filter((x) => /^#[0-9a-f]{6}$/i.test(x ?? '')), ...(d.kind.id === 'slides' && !template ? { grow: { fs: TYPE_SCALE, sp: SPACE_SCALE } } : {}) };
  const nonce = d.nonce.replace(/[^\w-]/g, '');
  const csp = `default-src 'none'; img-src file: data:; font-src file: data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><title>${esc(d.title)}</title><style>${baseCss(d)}</style></head><body><div id="doc"></div><script type="application/json" id="nv-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script nonce="${nonce}">${DESIGN_JS}</script></body></html>`;
}

/** Room for one or two pages lying together, in the page's own pixels. */
export const PREVIEW = { w: 1300, h: 1180 };
const PX = 96 / 25.4;

/**
 * A template's first pages with words in place, to choose it by: shown in a frame that runs nothing, so what the page's
 * own script would do is done here (the logo or the name for it, each headline at the first of its sizes that fits).
 * `label` is said by the frame. Only Ironleaf's own templates come this way, never a layout an AI wrote.
 */
export function designPreview(d: Pick<DesignPageInput, 'kind' | 'theme' | 'layout' | 'blocks' | 'logos' | 'brandName' | 'title' | 'foot' | 'fonts'>): string {
  const { w, h } = d.kind.page;
  const wide = w > h;
  const named = (role: string, style: string) => {
    const src = role === 'onDark' ? (d.logos.onDark ?? d.logos.primary) : d.logos.primary;
    return src ? `<img class="nv-logo" src="${esc(src)}" alt="" style="${esc(style)}">` : d.brandName ? `<span class="nv-logo-name">${esc(d.brandName)}</span>` : '';
  };
  const set = (tag: string, words: string): string => {
    const sizes = (/data-sizes="([\d.,]+)"/.exec(tag)?.[1] ?? '').split(',').map(Number).filter((n) => n > 0);
    const lines = Number(/data-fit="(\d+)"/.exec(tag)?.[1]) || 3;
    // Half its height is about how wide a letter of display type is.
    const across = (w - 36) * (72 / 25.4);
    const size = sizes.find((n) => Math.ceil((words.replace(/<[^>]*>/g, '').length * n * 0.54) / across) <= lines) ?? sizes.at(-1);
    return size ? `${tag.slice(0, -1)} style="font-size:${size}pt">${words}` : tag + words;
  };
  // The running text has no pages until it is printed: here it is one, cut off where the page ends.
  const run = (tag: string) => { const [head, side] = ['head', 'side'].map((k) => new RegExp(`data-${k}="([^"]*)"`).exec(tag)?.[1] ?? ''); return `<section class="flow t-flow" style="height:${h}mm;overflow:hidden"><header class="t-run"><span>${head}</span><span>${side}</span></header>`; };
  const all = [...d.layout.matchAll(/<section class="(?:page|flow)[\s\S]*?<\/section>/g)].map((m) => m[0].replace(/^<section class="flow[^>]*>/, run));
  // The two that show the most of it: a deck's title and a slide with a figure, a proposal's ask over its cover.
  const most = wide ? [all[0], all.find((p, i) => i > 0 && /t-(?:hero|fig|bars|time)/.test(p)) ?? all[1]] : d.kind.id === 'proposal' && all[1] ? [all[1], all[0]] : all.slice(0, 2);
  const pages = most
    .filter(Boolean)
    .map((page) =>
      page
        .replace(/<nv-block ref="b(\d+)"[^>]*><\/nv-block>/g, (_, n: string) => `<div class="nv-b">${d.blocks[Number(n) - 1] ?? ''}</div>`)
        .replace(/<nv-logo(?: role="(\w+)")?(?: style="([^"]*)")?><\/nv-logo>/g, (_, role = 'primary', style = '') => named(role, style))
        .replace(/<nv-page-number><\/nv-page-number>/g, () => `${all.indexOf(page) + 1} of ${all.length}`)
        .replace(/(<h\d[^>]*data-sizes="[^"]*"[^>]*>)([\s\S]*?)(?=<\/h\d>)/g, (_, tag: string, words: string) => set(tag, words)),
    );
  // Slides lie one above the other, sheets one behind the other. A single page has the middle to itself.
  const zoom = wide ? 0.93 : 0.94;
  const [pw, ph] = [w * PX * zoom, h * PX * zoom];
  const spots = pages.length < 2 ? [[(PREVIEW.w - pw) / 2, (PREVIEW.h - ph) / 2]] : wide ? [[36, 30], [PREVIEW.w - pw - 36, PREVIEW.h - ph - 40]] : [[60, 74], [PREVIEW.w - pw - 60, 34]];
  const css = `html,body{background:transparent!important;overflow:hidden}#doc{position:relative;width:${PREVIEW.w}px;height:${PREVIEW.h}px}#doc>div{position:absolute;zoom:${zoom}}#doc>div>section{margin:0;box-shadow:0 0 0 1.5px rgb(0 0 0/.09),0 24px 60px -22px rgb(0 0 0/.42)}`;
  const at = ([x, y]: number[], i: number) => `left:${(x / zoom).toFixed(1)}px;top:${(y / zoom).toFixed(1)}px;z-index:${wide ? i : 2 - i}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>${baseCss({ ...d, keepAll: false, nonce: '' })}${css}</style></head><body><div id="doc">${pages.map((p, i) => `<div style="${at(spots[i], i)}">${p}</div>`).join('')}</div></body></html>`;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// The Design studio on the main side (22 Nov 2026, phase 1): a note designed into a finished PDF by the person's own AI.
// The AI lays the pages out (src/shared/design-doc.ts says how); this side prints them in the sealed window nobody sees
// (src/main/brand-print.ts), measures them, and — for a model that sees pictures — shows it the printed pages, so it
// fixes what overflows, what is empty and what looks wrong before the person sees anything. Then the person looks,
// asks for changes in words, and saves the PDF.
//
// Designs live here while Ironleaf is open (the last few), never on disk: a design is kept by saving its PDF.

import { randomBytes } from 'node:crypto';
import type { BrandKit } from '../shared/assets';
import type { BrandContent } from '../shared/brand-document';
import type { LeftOut } from '../shared/ai-jobs';
import { blocksShown, designReference, referenceDirection, designAsk, designWords, designJudgeOnly, designRewrite, readScores, designChange, designPage, designSystem, designTheme, officeTheme, kindInfo, readDesign, DESIGN_EXPORT_BLOCKERS, DESIGN_FORMATS, type DesignFormat, type DesignKind, type DesignKindInfo, type DesignReport, type DesignTheme, type DesignViewOut, type DesignFonts, type DesignLayout } from '../shared/design-doc';
import { chooseVariant, dropInvented, nextVariant, readFill, renderTemplate, templateAsk, templateChange, templateRepair, templateSystem, templateWords, trimFill, type TemplateFill } from '../shared/design-templates';
import { designDocx } from './design-export/docx';
import { designPptx } from './design-export/pptx';
import { designXlsx, hasSheetContent } from './design-export/xlsx';
import { fenceTag } from './ai/fence';
import type { Given, Jobs } from './ai/jobs';
import type { BrandPrinter } from './brand-print';
import type { ChatMessageIn } from './providers/types';

export interface DesignStudioDeps {
  /** One turn on the chat's model, no tools, through the one door for jobs (src/main/ai/jobs.ts). */
  turns: Jobs['turns'];
  /** Whether the chat's model sees pictures (then it is shown the printed pages). */
  seesPictures(): boolean;
  /** Score the finished pages on Astryx's five axes (one more turn with the pages shown; trials and tests). */
  judge?: boolean;
  printer: Pick<BrandPrinter, 'pdf' | 'look' | 'slides' | 'wordPages'>;
  /** The design typefaces Ironleaf ships (Geist, Source Serif 4) by file address. */
  fonts(): Promise<DesignFonts>;
  log?(m: string): void;
}

export interface DesignStart {
  /** The note, from the top of the vault. */
  path: string;
  /** The pictures its words show, by their vault paths ('' for one that isn't in the vault). */
  pictures?: string[];
  reference?: string;
  layout?: DesignLayout;
  kind: DesignKind;
  brief: string;
  title: string;
  content: BrandContent;
  kit: BrandKit | null;
  logos: { primary?: string; onDark?: string };
  brandName: string;
}

export type DesignView = DesignViewOut;

interface Design {
  id: string;
  input: DesignStart;
  kind: DesignKindInfo;
  theme: DesignTheme;
  system: string;
  /** What the AI is given of the note, and the job written around it. */
  note: string;
  ask: (note: string) => string;
  /** The ending of its fences: one for the whole design, so a service can keep the note from one turn to the next. */
  tag: string;
  /** Whether the printed pages may be shown to the AI. */
  showPages: boolean;
  left?: LeftOut;
  layout: string;
  report: DesignReport | null;
  shots: Buffer[];
  rounds: number;
  score?: DesignViewOut['score'];
  /** template: Ironleaf's layout, the AI's words (fill). custom: the AI's own layout. */
  mode: DesignLayout;
  fill?: TemplateFill;
  variant?: string;
  /** How many steps the fill was trimmed to fit its pages. */
  trim: number;
  cover: 'paper' | 'band' | 'colour';
}

/** Steps said while it works, for the dialog. */
export type DesignStep = (words: string) => void;

const MAX_TOKENS = 16_000;
/** A template's words are short: a JSON answer needs far fewer tokens than a layout. */
const FILL_TOKENS = 5_000;
/** The judge's gate: below this mean a template switches variant (or its words are rewritten once). */
// The pass mark a design must reach before it is shown; under it, one more round, kept only if it scores higher
// (12 Dec 2026: raised from 75 once the layouts filled their pages and carried colour).
const GATE = 85;
/** A page this much too full (per cent) is set smaller rather than redesigned. */
const FIT_FREE = 12;
const TURN_MS = 300_000;
/** Pages shown to the AI each look (pictures cost), and pages shown to the person. */
const MAX_AI_SHOTS = 4;
const MAX_VIEW_SHOTS = 12;
/** How many designs are kept while Ironleaf is open. */
const KEEP = 4;
const PX = 96 / 25.4;

export class DesignStudio {
  private designs = new Map<string, Design>();
  constructor(private deps: DesignStudioDeps) {}

  private remember(d: Design): void {
    this.designs.delete(d.id);
    this.designs.set(d.id, d);
    while (this.designs.size > KEEP) this.designs.delete(this.designs.keys().next().value as string);
  }

  private get(id: unknown): Design {
    const d = typeof id === 'string' ? this.designs.get(id) : undefined;
    if (!d) throw new Error('That design is no longer open. Design it again.');
    return d;
  }

  /** One turn: the job with the note, then what has been said `since`. What Ironleaf writes about the printed pages quotes
   *  them, so it is cleaned like the note itself. */
  private async turn(d: Design, since: (given: Given) => ChatMessageIn[], signal: AbortSignal, maxTokens = MAX_TOKENS): Promise<string> {
    const result = await this.deps.turns({
      kind: 'document',
      sources: [{ path: d.input.path, title: d.input.content.title, words: d.note, needed: true }],
      system: d.system,
      messages: (given) => {
        // The pages show the note's pictures, and any words that were kept from the AI.
        d.showPages = this.deps.seesPictures() && !given.secrets && (d.input.pictures ?? []).every((p) => given.may(p));
        return [{ role: 'user', text: d.ask(given.all) }, ...since(given)];
      },
      tag: d.tag,
      signal,
      timeoutMs: TURN_MS,
      maxTokens,
    });
    if (signal.aborted) throw new Error('Stopped.');
    if (result.left) d.left = result.left;
    if (result.error) throw new Error(result.error);
    if (result.stopReason === 'length' && maxTokens > FILL_TOKENS && !result.text.includes('</section>')) throw new Error('The AI’s design was cut off before it finished. Try a shorter kind (a one-pager), or a model that writes longer answers.');
    return result.text;
  }

  private async page(d: Design, layout: string, fit = false, theme: DesignTheme = d.theme): Promise<string> {
    return designPage({ fit, kind: d.kind, theme, title: d.input.content.title, layout, blocks: d.input.content.blocks, logos: d.input.logos, brandName: d.input.brandName, foot: d.input.content.foot, fonts: await this.deps.fonts(), keepAll: d.kind.words === 'keep', asked: blocksShown(d.input.content), nonce: randomBytes(12).toString('base64url') });
  }

  private async look(d: Design, fit = false): Promise<void> {
    const { w, h } = d.kind.page;
    const { report, shots } = await this.deps.printer.look(await this.page(d, d.layout, fit), { width: w * PX + 40, height: h * PX + 4, max: MAX_VIEW_SHOTS });
    d.report = report as unknown as DesignReport;
    d.shots = shots;
  }

  async previewPage(id: unknown, page: unknown): Promise<string> {
    const design = this.get(id);
    if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 || page > (design.report?.pages ?? 0)) {
      throw new Error('Choose a page in this design.');
    }
    const cached = design.shots[page - 1];
    if (cached) return `data:image/jpeg;base64,${cached.toString('base64')}`;
    const { w, h } = design.kind.page;
    const html = await this.page(design, design.layout, true);
    const { shots } = await this.deps.printer.look(html, { width: w * PX + 40, height: h * PX + 4, start: page - 1, max: 1 });
    if (!shots[0]) throw new Error('The page preview could not be drawn.');
    return `data:image/jpeg;base64,${shots[0].toString('base64')}`;
  }

  private needsFixing(d: Design): boolean {
    const r = d.report;
    if (!r) return true;
    // Words set in ink or white by the page already read, so they alone never cost a round; nor does a page a little too
    // full, which the last look fits by setting it a touch smaller.
    return r.problems.some((p) => p.kind !== 'contrast' && p.kind !== 'font' && p.kind !== 'widow' && !(p.kind === 'over' && p.shrink !== undefined && p.shrink <= FIT_FREE)) || (!!d.kind.pages && r.pages !== d.kind.pages);
  }

  /** The judge alone: the printed pages shown, the five scores back (a line of words, not a document). */
  private async judge(d: Design, signal: AbortSignal): Promise<DesignViewOut['score'] | null> {
    const shots = d.shots.slice(0, MAX_AI_SHOTS).map((b, i) => ({ mediaType: 'image/jpeg', data: b.toString('base64'), name: `page-${i + 1}.jpg` }));
    if (!shots.length) return null;
    try {
      const reply = await this.turn(d, (given) => [{ role: 'assistant', text: given.clean(d.layout) }, { role: 'user', text: given.clean(designJudgeOnly(d.report!, d.kind)), images: shots }], signal, 2000);
      const scores = readScores(reply);
      if (scores) this.deps.log?.(`design ${d.kind.id}: judged ${JSON.stringify(scores)}`);
      return scores;
    } catch (err) {
      if (signal.aborted) throw err;
      return null;
    }
  }

  /**
   * Right first time (22 Nov 2026: a premium version on the first pass every time, not three times the tokens). Measured on
   * Sonnet 5.5 over twelve designs: the first draft scored 66-80 on Astryx's five axes, and two more whole drafts written
   * against the judge's notes moved that by 0-4 points for three times the tokens. So taste is spent on the first draft
   * (a reference design, a page plan, a spacing system and a check list), and a further turn goes only on what the page
   * measured as broken (words cut off, boxes on top of each other, a squeezed column, a block left out): at most
   * `fixes` of them. Contrast and a page a little too full are put right without the AI.
   */
  private async settle(d: Design, fixes: number, step: DesignStep, signal: AbortSignal): Promise<void> {
    for (let round = 0; ; round++) {
      step(round ? 'Checking the pages again' : 'Printing and checking the pages');
      await this.look(d);
      this.deps.log?.(`design ${d.kind.id}: look ${round + 1}, ${d.report?.pages ?? 0} pages, ${d.report?.problems.length ?? 0} problems${d.report?.problems.length ? ` (${d.report.problems.slice(0, 4).map((p) => `${p.page}:${p.kind}`).join(', ')})` : ''}`);
      if (signal.aborted || !this.needsFixing(d) || round >= fixes) break;
      const n = d.report?.problems.filter((p) => p.kind !== 'contrast' && p.kind !== 'font').length ?? 0;
      step(`Fixing ${n || 'what is wrong'}${n ? (n === 1 ? ' thing' : ' things') : ''}`);
      const shown = d.showPages ? d.shots.slice(0, MAX_AI_SHOTS).map((b, i) => ({ mediaType: 'image/jpeg', data: b.toString('base64'), name: `page-${i + 1}.jpg` })) : [];
      // A fix that fails (cut off, the service busy) keeps the design as it stands: it printed, and it is shown.
      let reply: string;
      try {
        reply = await this.turn(d, (given) => [{ role: 'assistant', text: d.layout }, { role: 'user', text: given.clean(designRewrite(d.report!, { kind: d.kind, pictures: shown.length > 0, scores: null })), ...(shown.length ? { images: shown } : {}) }], signal);
      } catch (err) {
        if (signal.aborted) throw err;
        this.deps.log?.(`design ${d.kind.id}: a fix failed, keeping the design as it stands (${err instanceof Error ? err.message : String(err)})`);
        break;
      }
      const next = readDesign(reply);
      if (!next) break;
      d.layout = next;
      d.rounds++;
    }
    // The last look shows what will print: a page still too full is fitted.
    if (d.report?.problems.some((p) => p.kind === 'over')) await this.look(d, true);
    // A score, only when asked for (it costs a look-over turn and changes nothing).
    d.score = undefined;
    if (this.deps.judge && d.showPages && !signal.aborted) {
      step('Scoring the pages');
      d.score = (await this.judge(d, signal)) ?? undefined;
    }
  }

  private view(d: Design): DesignView {
    return {
      id: d.id,
      kind: d.kind.id,
      pages: d.report?.pages ?? 0,
      shots: d.shots.slice(0, MAX_VIEW_SHOTS).map((b) => `data:image/jpeg;base64,${b.toString('base64')}`),
      pageHeadings: d.report?.pageHeadings ?? [],
      problems: (d.report?.problems ?? []).filter((p) => p.kind !== 'small' && p.kind !== 'contrast' && p.kind !== 'widow' && p.kind !== 'sizes').map((p) => (p.page ? `Page ${p.page}: ${p.words}` : p.words)),
      rounds: d.rounds,
      ...(d.score ? { score: d.score } : {}),
      formats: this.formats(d),
      layout: d.mode,
      ...(d.left ? { left: d.left } : {}),
    };
  }

  /** What this design saves as: PDF always; slides as PowerPoint, any other kind as Word; and Excel when the note has
   *  tables or key figures to work with. */
  private formats(d: Design): DesignFormat[] {
    const out: DesignFormat[] = ['pdf', d.kind.id === 'slides' ? 'pptx' : 'docx'];
    if (hasSheetContent(d.input.content)) out.push('xlsx');
    return out;
  }

  /** The kit's logo as a PNG for Word and Excel, drawn by the sealed print window (an SVG logo too), or null. */
  private async logoPng(d: Design): Promise<Buffer | null> {
    const url = d.input.logos.primary || d.input.logos.onDark;
    if (!url) return null;
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}img{display:block;max-width:900px;max-height:300px}</style></head><body><img src="${url.replace(/"/g, '%22')}" onload="window.__report={pages:1,moved:0,split:0,cut:[],problems:[],unused:[],boxes:[{x:0,y:0,w:this.width,h:this.height}]}" onerror="window.__report={pages:0,moved:0,split:0,cut:[],problems:[],unused:[],boxes:[]}"></body></html>`;
    try {
      const { shots } = await this.deps.printer.look(html, { width: 940, height: 340, max: 1, png: true });
      return shots[0] ?? null;
    } catch {
      return null;
    }
  }

  private checkExport(d: Design, measured: DesignReport): void {
    const broken = measured.problems?.find(p => DESIGN_EXPORT_BLOCKERS.includes(p.kind));
    if (broken) throw new Error(`Design needs a layout correction on page ${broken.page}: ${broken.words}`);
    if (!measured.pages || (d.kind.pages && measured.pages !== d.kind.pages)) throw new Error('The page count does not match the document format. Revise the layout before saving.');
  }

  /** The design as a file in one of its formats: its bytes and the kind's name (for the file's name). */
  async file(id: unknown, format: DesignFormat): Promise<{ data: Buffer; kind: DesignKindInfo }> {
    const d = this.get(id);
    if (!this.formats(d).includes(format)) throw new Error(`This design doesn't save as ${DESIGN_FORMATS[format].name}.`);
    if (format === 'docx' && d.report) this.checkExport(d, d.report);
    if (format === 'pptx') return { data: (await this.pptx(id)).pptx, kind: d.kind };
    if (format === 'docx' || format === 'xlsx') {
      const input = { content: d.input.content, theme: d.theme, kindName: d.kind.name, brandName: d.input.brandName, logo: await this.logoPng(d) };
      if (format === 'docx') {
        const pages = await this.deps.printer.wordPages(await this.page(d, d.layout, true));
        return { data: await designDocx({ ...input, designedPages: pages }), kind: d.kind };
      }
      const xlsx = await designXlsx(input);
      if (!xlsx) throw new Error('This note has no tables or key figures to put in a spreadsheet.');
      return { data: xlsx, kind: d.kind };
    }
    return { data: (await this.pdf(id)).pdf, kind: d.kind };
  }

  /** The AI's words for the template, read and checked; one repair turn when they don't read or break the rules. */
  private async fillTurn(d: Design, since: ChatMessageIn[], signal: AbortSignal): Promise<TemplateFill | null> {
    const text = await this.turn(d, () => since, signal, FILL_TOKENS);
    let read = readFill(text, d.kind, d.input.content);
    if (!read || read.issues.length) {
      const issues = read ? read.issues : ['The answer was not a JSON object. Reply with JSON only, in the shape given.'];
      this.deps.log?.(`design ${d.kind.id}: the words need a repair (${issues.slice(0, 3).join('; ')})`);
      try {
        const again = await this.turn(d, (given) => [...since, { role: 'assistant', text: text.slice(0, 20_000) || '.' }, { role: 'user', text: given.clean(templateRepair(issues)) }], signal, FILL_TOKENS);
        const second = readFill(again, d.kind, d.input.content);
        // The repaired words are kept when they read, unless they came back worse than the first.
        if (second && (!read || second.issues.length <= read.issues.length)) read = second;
      } catch (err) {
        if (signal.aborted) throw err;
      }
    }
    if (!read) return null;
    return read.invented.length ? dropInvented(read.fill, d.input.content) : read.fill;
  }

  /** The template's pages for the design's words, variant and trim. */
  private render(d: Design): string {
    return renderTemplate(d.fill!, { kind: d.kind, content: d.input.content, brandName: d.input.brandName, cover: d.cover, variant: d.variant!, trim: d.trim });
  }

  /** Problems that a template's own code puts right (copy trimmed, a variant switched) before anyone else sees them. */
  private static fixable(r: DesignReport, kind: DesignKindInfo): { over: boolean; empty: boolean } {
    const fixed = !!kind.pages || kind.id === 'slides';
    return { over: fixed && r.problems.some((p) => p.kind === 'over'), empty: fixed && r.problems.some((p) => p.kind === 'empty') };
  }

  private static weight(r: DesignReport | null): number {
    if (!r) return 1e9;
    return r.problems.reduce((n, p) => n + (DESIGN_EXPORT_BLOCKERS.includes(p.kind) ? 10 : p.kind === 'empty' || p.kind === 'trim' || p.kind === 'lines' ? 3 : p.kind === 'contrast' || p.kind === 'font' ? 0 : 1), 0);
  }

  /**
   * Template mode's checks (12 Dec 2026): print and measure, then put right in code what the page found: a fixed page
   * that runs over loses a little copy (up to three steps), a page left empty tries the kind's other variant (kept only
   * when it measures better). Then, for a model that sees pictures, the judge looks once: below 75 the other variant is
   * tried, or (for a kind with one layout) the words are rewritten once. No layout turns at all.
   */
  private async settleTemplate(d: Design, step: DesignStep, signal: AbortSignal): Promise<void> {
    step('Printing and checking the pages');
    d.layout = this.render(d);
    await this.look(d);
    for (let i = 0; i < 3 && !signal.aborted; i++) {
      const f = DesignStudio.fixable(d.report!, d.kind);
      if (!f.over) break;
      step('Fitting the words to the page');
      d.fill = trimFill(d.fill!);
      d.trim++;
      d.layout = this.render(d);
      await this.look(d);
    }
    const tryVariant = async (why: string): Promise<boolean> => {
      const other = nextVariant(d.kind.id, d.variant!);
      if (!other) return false;
      const before = { variant: d.variant, layout: d.layout, report: d.report, shots: d.shots };
      step(why);
      d.variant = other;
      d.layout = this.render(d);
      await this.look(d);
      if (DesignStudio.weight(d.report) <= DesignStudio.weight(before.report)) return true;
      Object.assign(d, before);
      return false;
    };
    if (!signal.aborted && DesignStudio.fixable(d.report!, d.kind).empty) await tryVariant('Trying a roomier layout');
    this.deps.log?.(`design ${d.kind.id}: template ${d.variant}, ${d.report?.pages ?? 0} pages, ${d.report?.problems.length ?? 0} problems${d.report?.problems.length ? ` (${d.report.problems.slice(0, 5).map((p) => `${p.page}:${p.kind}`).join(', ')})` : ''}`);
    d.score = undefined;
    if (d.showPages && !signal.aborted) {
      step('Looking the pages over');
      const score = await this.judge(d, signal);
      if (score) d.score = score;
      if (score && score.mean < GATE && !signal.aborted) {
        const kept = { variant: d.variant, layout: d.layout, report: d.report, shots: d.shots, fill: d.fill, trim: d.trim, rounds: d.rounds };
        const switched = await tryVariant('Trying the other layout');
        if (!switched) {
          step('Sharpening the words');
          const axes = (['layout', 'hierarchy', 'spacing', 'parts', 'colour'] as const).filter((k) => score[k] < GATE);
          const fill = await this.fillTurn(d, [{ role: 'assistant', text: JSON.stringify(d.fill) }, { role: 'user', text: templateRepair([`A designer scored the printed pages ${score.mean} of 100 (weakest: ${axes.join(', ') || 'overall'}). Make the headline sharper and shorter, the dek and leads tighter, and choose the strongest figures; keep every fact.`]) }], signal).catch((err) => {
            if (signal.aborted) throw err;
            return null;
          });
          if (fill) {
            d.fill = fill;
            d.trim = 0;
            d.layout = this.render(d);
            await this.look(d);
            d.rounds++;
          }
        } else d.rounds++;
        // The new round is kept only when it scores higher than the one before it.
        if (d.layout !== kept.layout && !signal.aborted) {
          const again = await this.judge(d, signal);
          if (again && again.mean >= score.mean) d.score = again;
          else Object.assign(d, kept);
        }
      }
    }
    if (d.report?.problems.some((p) => p.kind === 'over')) await this.look(d, true);
  }

  /** Into the AI's own layout from a template design (a change only a new layout can make): its pages become the
   *  layout the AI changes. */
  private toCustom(d: Design, reference: ReturnType<typeof designReference>): void {
    d.mode = 'custom';
    d.system = designSystem(d.kind, d.theme, { logo: !!(d.input.logos.primary || d.input.logos.onDark), brandName: d.input.brandName });
    d.note = designWords(d.input.content);
    d.ask = (note) => designAsk(d.kind, d.input.content, d.input.brief, note) + (reference ? `\nArt direction: ${reference.name}. ${referenceDirection(reference.id)} Use the supplied palette and type tokens. Give display type weight ${reference.weight}. Adapt the composition for print.` : '');
  }

  /** A new design of a note. */
  async start(input: DesignStart, step: DesignStep, signal: AbortSignal): Promise<DesignView> {
    const kind = kindInfo(input.kind);
    if (!input.content.blocks.length && !input.content.title) throw new Error('There is nothing in this note to design.');
    const reference = designReference(input.reference);
    const theme = designTheme(input.kit, reference?.id);
    const mode: DesignLayout = input.layout === 'custom' ? 'custom' : 'template';
    const d: Design = {
      id: randomBytes(9).toString('base64url'),
      input: { ...input, kind: kind.id, layout: mode },
      kind,
      theme,
      system: '',
      note: '',
      ask: (note) => note,
      tag: fenceTag(),
      showPages: false,
      layout: '',
      report: null,
      shots: [],
      rounds: 0,
      mode,
      trim: 0,
      // The band (the accent across the top of the cover) by default: one confident colour from the first page (12 Dec 2026).
      cover: reference?.cover ?? 'band',
    };
    if (mode === 'template') {
      d.system = templateSystem(kind);
      d.note = templateWords(input.content);
      d.ask = (note) => templateAsk(kind, input.brief, note, reference ? `${reference.name}: ${reference.line}` : '');
      step('Writing the words');
      const fill = await this.fillTurn(d, [], signal);
      if (fill) {
        d.fill = fill;
        d.variant = chooseVariant(kind, fill, input.content);
        await this.settleTemplate(d, step, signal);
        this.remember(d);
        return this.view(d);
      }
      // Words that never read as JSON: the AI lays the pages out itself, as before.
      this.deps.log?.(`design ${kind.id}: the template's words did not read; the AI lays the pages out instead`);
      this.toCustom(d, reference);
    } else this.toCustom(d, reference);
    step('Designing the pages');
    const text = await this.turn(d, () => [], signal);
    const layout = readDesign(text);
    if (!layout) throw new Error('The AI didn’t answer with a design. Try again, or choose a stronger model in Settings › AI.');
    d.layout = layout;
    await this.settle(d, 1, step, signal);
    this.remember(d);
    return this.view(d);
  }

  /** The person's change, in words, to a design. In template mode it is made to the words when it can be; a change
   *  only a new layout can make moves the design to the AI's own layout. */
  async change(id: unknown, words: unknown, step: DesignStep, signal: AbortSignal): Promise<DesignView> {
    const d = this.get(id);
    const said = typeof words === 'string' ? words.trim() : '';
    if (!said) return this.view(d);
    step('Making the change');
    if (d.mode === 'template' && d.fill) {
      const text = await this.turn(d, () => [{ role: 'assistant', text: JSON.stringify(d.fill) }, { role: 'user', text: templateChange(said) }], signal, FILL_TOKENS);
      const read = /^\s*LAYOUT\b/i.test(text) ? null : readFill(text, d.kind, d.input.content);
      if (read) {
        d.fill = read.invented.length ? dropInvented(read.fill, d.input.content) : read.fill;
        if (read.fill.variant) d.variant = chooseVariant(d.kind, read.fill, d.input.content);
        d.trim = 0;
        d.rounds = 0;
        await this.settleTemplate(d, step, signal);
        this.remember(d);
        return this.view(d);
      }
      this.toCustom(d, designReference(d.input.reference));
    }
    const text = await this.turn(d, (given) => [{ role: 'assistant', text: given.clean(d.layout) }, { role: 'user', text: designChange(said) }], signal);
    const layout = readDesign(text);
    if (!layout) throw new Error('The AI didn’t answer with a design. Try saying the change another way.');
    d.layout = layout;
    d.rounds = 0;
    d.score = undefined;
    await this.settle(d, 1, step, signal);
    this.remember(d);
    return this.view(d);
  }

  /** The design printed to a PDF: its bytes and pages, with the name it was made for. */
  async pdf(id: unknown): Promise<{ pdf: Buffer; pages: number; title: string; kind: DesignKindInfo }> {
    const d = this.get(id);
    const { pdf, laidOut } = await this.deps.printer.pdf(await this.page(d, d.layout, true));
    const measured = laidOut as DesignReport;
    this.checkExport(d, measured);
    return { pdf, pages: laidOut.pages, title: d.input.content.title, kind: d.kind };
  }

  /** A designed deck as a PowerPoint file: each slide's picture without its words, the words on top as text boxes
   *  (src/main/design-export/pptx.ts). Slides only: a page document goes to Word instead. */
  async pptx(id: unknown): Promise<{ pptx: Buffer; slides: number; title: string }> {
    const d = this.get(id);
    if (d.kind.id !== 'slides') throw new Error('Only slides save as PowerPoint. Save this one as Word or PDF.');
    if (d.report) this.checkExport(d, d.report);
    const [w, h] = [d.kind.page.w, d.kind.page.h];
    // Laid out in typefaces PowerPoint has, so the words wrap there as they do here.
    const read = await this.deps.printer.slides(await this.page(d, d.layout, true, officeTheme(d.theme)), { width: w * PX + 40, height: h * PX + 4 });
    if (!read.length) throw new Error('The slides could not be read back. Try again.');
    const pptx = await designPptx({ slides: read, title: d.input.content.title, author: d.input.brandName || undefined });
    return { pptx, slides: read.length, title: d.input.content.title };
  }
}

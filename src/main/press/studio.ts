// SPDX-License-Identifier: AGPL-3.0-or-later
// Design on the main side: a note's words and the choices made about them become a file. The pages are laid out by the
// same code the window draws them with (src/shared/press), so what is saved is what was looked at; a PDF is printed in the
// sealed window nobody sees (../brand-print.ts), and Word, PowerPoint and Excel are written here. An AI is only ever asked
// for choices and words (src/shared/press/ask.ts), through the one door for jobs.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LeftOut } from '../../shared/ai-jobs';
import { faceRules, FILES, kindOf, makePages, pageSvg, pressAsk, pressSystem, outlineOf, printHtml, readSuggestion, savesAs, storyOf, type Check, type DesignInput, type FileKind, type Made, type MakeExtra, type Suggestion } from '../../shared/press';
import type { Jobs } from '../ai/jobs';
import { fenceTag } from '../ai/fence';
import type { BrandPrinter } from '../brand-print';
import { wordOf, sizeOf } from './docx';
import { deckOf } from './pptx';
import { bookOf } from './xlsx';

export type PressIn = DesignInput;
export interface PressDeps {
  turns: Jobs['turns'];
  printer: Pick<BrandPrinter, 'pdf' | 'picture'>;
  /** The folders the letters are in, the first that has them used. */
  fontDirs(): string[];
  /** The bytes behind a picture's address, or null when it may not be read. */
  picture(src: string): Promise<Buffer | null>;
  log?(m: string): void;
}
export interface PressFile {
  data: Buffer;
  ext: string;
  pages: number;
  checks: Check[];
}

type Pic = { data: Buffer; type: 'png' | 'jpeg' | 'gif' };
const typeOf = (b: Buffer): Pic['type'] | null => (b.length < 12 ? null : b.readUInt32BE(0) === 0x89504e47 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b.toString('latin1', 0, 3) === 'GIF' ? 'gif' : null);
const PX = 96 / 72;
/** Run once every letter and picture of a page is here: words drawn before their letters come would be blank. */
const READY = (then: string) => `<script>Promise.all([...Array.from(document.fonts,(f)=>f.load().catch(()=>0)),...Array.from(document.images,(i)=>i.decode().catch(()=>0))]).then(()=>document.fonts.ready).then(()=>{${then}})</script>`;

export class PressStudio {
  private rules = new Map<string, string>();
  constructor(private deps: PressDeps) {}

  private async fonts(m: Made): Promise<string> {
    const had = this.rules.get(m.style.id);
    if (had !== undefined) return had;
    const at = new Map<string, string>();
    for (const dir of this.deps.fontDirs()) for (const f of await fsp.readdir(dir).catch(() => [] as string[])) if (/\.woff2$/i.test(f) && !at.has(f.replace(/\.woff2$/i, ''))) at.set(f.replace(/\.woff2$/i, ''), pathToFileURL(path.join(dir, f)).href);
    const css = faceRules(m.style, (f) => at.get(f));
    if (!css) this.deps.log?.('design: the letters were not found beside the app; pages fall back to the computer’s own');
    else this.rules.set(m.style.id, css);
    return css;
  }

  /** The pictures a note shows and the logo, read once: their bytes for Office, and their shapes for the page. */
  private async pictures(input: PressIn): Promise<{ files: Map<string, Pic>; extra: MakeExtra }> {
    const files = new Map<string, Pic>();
    const shapes = new Map<string, number>();
    const srcs = new Set(input.content.blocks.flatMap((b) => [...b.matchAll(/\ssrc="([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'))));
    const read = async (src: string | undefined): Promise<Pic | null> => {
      if (!src) return null;
      if (files.has(src)) return files.get(src)!;
      const data = await this.deps.picture(src).catch(() => null);
      if (!data || data.length > 30_000_000) return null;
      let type = typeOf(data);
      let bytes = data;
      // Office takes PNG, JPEG and GIF; anything else a page can show is drawn as one.
      if (!type) {
        const drawn = await this.drawn(`<img src="${src.replace(/"/g, '&quot;')}" style="display:block;max-width:1600px;max-height:1600px">`, 1600, 1600, { fit: true }).catch(() => null);
        if (!drawn) return null;
        [type, bytes] = ['png', drawn];
      }
      const pic = { data: bytes, type };
      files.set(src, pic);
      const size = sizeOf(bytes);
      if (size) shapes.set(src, size.w / size.h);
      return pic;
    };
    for (const src of [...srcs].slice(0, 60)) await read(src);
    const logo = await read(input.logos?.primary);
    await read(input.logos?.onDark);
    const size = logo ? sizeOf(logo.data) : null;
    return { files, extra: { accent: input.accent, brandName: input.brandName, today: input.today, shapes, logo: size ? { src: input.logos!.primary!, ratio: size.w / size.h, ...(input.logos?.onDark ? { dark: input.logos.onDark } : {}) } : null } };
  }

  /** Something drawn as a picture in the sealed window, `scale` times as fine; `fit` takes it at its own size. A drawing with
   *  no size of its own fills the page it is on, so the page is as wide from the start as it will be when the picture is taken.
   *  What it leaves clear stays clear: a light logo is for a dark page, and would be lost on white. */
  private drawn(html: string, w: number, h: number, o: { fit?: boolean; css?: string; scale?: number } = {}): Promise<Buffer> {
    const page = `<!doctype html><html><head><meta charset="utf-8"><style>${o.css ?? ''}html,body{margin:0;background:transparent${o.fit ? ';min-width:1800px' : ''}}</style></head><body>${html}${READY(`const e=document.body.firstElementChild.getBoundingClientRect();window.__report={pages:1,boxes:[{w:${o.fit ? 'e.width' : w},h:${o.fit ? 'e.height' : h}}]}`)}</body></html>`;
    return this.deps.printer.picture(page, { width: w, height: h, scale: o.scale ?? 1, clear: o.fit });
  }

  async make(input: PressIn, format: FileKind, o: { page?: number; author?: string } = {}): Promise<PressFile> {
    const story = storyOf(input.content);
    const kind = kindOf(input.recipe.kind);
    if (!savesAs(kind, story).includes(format)) throw new Error(format === 'xlsx' ? 'There is no table or number in this note to put in a workbook.' : `A ${kind.name.toLowerCase()} doesn’t save as ${FILES[format].name}.`);
    const { files, extra } = await this.pictures(input);
    const { ext } = FILES[format];
    if (format === 'docx') {
      const data = await wordOf({ story, recipe: input.recipe, extra }, { author: o.author, pictures: files, raster: (svg, w, h) => this.drawn(svg, w, h, { scale: 2 }) });
      return { data, ext, pages: 0, checks: [] };
    }
    if (format === 'xlsx') {
      const data = await bookOf({ story, recipe: input.recipe, extra }, { author: o.author, pictures: files });
      if (!data) throw new Error('There is no table or number in this note to put in a workbook.');
      return { data, ext, pages: 0, checks: [] };
    }
    const m = makePages(story, input.recipe, { ...extra, office: format === 'pptx' });
    if (format === 'pptx') return { data: await deckOf(m, { author: o.author, pictures: files }), ext, pages: m.pages.length, checks: m.checks };
    const fonts = await this.fonts(m);
    if (format === 'png') {
      const p = m.pages[Math.max(0, Math.min(m.pages.length - 1, o.page ?? 0))];
      const [w, h] = [p.w * PX, p.h * PX];
      // Fine enough for a good screen, whatever the paper: about 2,400 pixels along its longer side.
      const data = await this.drawn(`<div style="width:${w}px;height:${h}px">${pageSvg(m, p, 'one')}</div>`, w, h, { css: `${fonts}svg{display:block;width:100%;height:100%}`, scale: Math.max(1, 2400 / Math.max(w, h)) });
      return { data, ext, pages: 1, checks: m.checks };
    }
    const html = printHtml(m, fonts).replace('</body>', `${READY(`window.__report={pages:${m.pages.length},cut:[]}`)}</body>`);
    const { pdf } = await this.deps.printer.pdf(html);
    return { data: pdf, ext, pages: m.pages.length, checks: m.checks };
  }

  /** The AI's say about it: which kind and style, what comes first, what the headings and captions say. */
  async suggest(input: PressIn, words: string, choose: boolean, signal: AbortSignal): Promise<Suggestion & { left?: LeftOut }> {
    const story = storyOf(input.content);
    const ask = pressAsk(input.recipe, words, choose);
    const turn = async (more: string): Promise<{ text: string; left?: LeftOut }> => {
      const r = await this.deps.turns({
        kind: 'document',
        sources: [{ path: input.path, title: input.content.title, words: outlineOf(story), needed: true }],
        system: pressSystem(),
        messages: (given) => [{ role: 'user', text: `${given.all}\n\n${ask}${more}` }],
        tag: fenceTag(),
        signal,
        timeoutMs: 180_000,
        maxTokens: 6_000,
      });
      if (signal.aborted) throw new Error('Stopped.');
      if (r.error) throw new Error(r.error);
      return { text: r.text, ...(r.left ? { left: r.left } : {}) };
    };
    let got = await turn('');
    let read = readSuggestion(got.text, story, input.recipe, choose);
    // An answer that isn't what was asked for is asked for once more, plainly.
    if (!read) {
      got = await turn('\n\nYour last answer could not be used. Answer with the JSON object only: no words before or after it.');
      read = readSuggestion(got.text, story, input.recipe, choose);
    }
    if (!read) throw new Error('The AI’s answer couldn’t be used, so nothing was changed. Try again, or say it another way.');
    return { ...read, ...(got.left ? { left: got.left } : {}) };
  }
}

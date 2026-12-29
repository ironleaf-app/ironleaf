// What a rendered page needs once it is on screen: embedded notes filled in, Mermaid diagrams drawn, code coloured.

import { fillParts } from '../parts/fill';
import { partWords } from '../../../shared/markdown';
import { LanguageDescription } from '@codemirror/language';
import { classHighlighter, highlightTree } from '@lezer/highlight';
import { docs } from '../state/docs';
import { stripRepeatHeading } from '../../../shared/notes-list';
import { inks } from './inks';
import { fillDrawn } from './drawnFile';
import { renderMarkdown, sectionOf } from './markdownRender';
import { resolveNote } from './resolve';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let languagesPromise: Promise<readonly LanguageDescription[]> | null = null;
const languages = () => (languagesPromise ??= import('@codemirror/language-data').then((m) => m.languages));

/** Code in a known language, as coloured HTML (null when the language isn't known). */
export async function highlightCode(code: string, lang: string): Promise<string | null> {
  const desc = LanguageDescription.matchLanguageName(await languages(), lang, true);
  if (!desc) return null;
  const support = await desc.load();
  const tree = support.language.parser.parse(code);
  let html = '';
  let at = 0;
  highlightTree(tree, classHighlighter, (from, to, classes) => {
    if (from > at) html += esc(code.slice(at, from));
    html += `<span class="${classes}">${esc(code.slice(from, to))}</span>`;
    at = to;
  });
  return html + esc(code.slice(at));
}

let mermaidPromise: Promise<typeof import('mermaid').default> | null = null;
let mermaidTheme = '';
let mermaidCount = 0;

/** Drawn for a file or a printer, and not for a page that only has colours of its own. */
const isPrinted = (paper?: Element) => !!paper && !paper.matches('.d-sheet');

/** Diagrams in the page's own inks and type, light or dark, read each time they change. */
function diagramLook(paper?: Element) {
  const { dark, steps, leaf, onLeaf, wash, ink, ink2, ink3, grey, rule, sheet, sheet2, head } = inks(paper);
  const printed = isPrinted(paper);
  // A picture of a diagram has only the letters every computer has.
  const font = { fontFamily: printed ? 'Arial, "Liberation Sans", sans-serif' : head, fontSize: '15px' };
  const series = Object.fromEntries(steps.map((c, i) => [`pie${i + 1}`, c]));
  const axis = { TitleColor: ink2, LabelColor: ink2, LineColor: grey, TickColor: grey };
  const chart = Object.fromEntries(['xAxis', 'yAxis'].flatMap((a) => Object.entries(axis).map(([k, c]) => [a + k, c])));
  return {
    ...font,
    ...series,
    darkMode: dark && !printed,
    background: sheet,
    primaryColor: sheet2,
    primaryBorderColor: ink3,
    primaryTextColor: ink,
    secondaryColor: wash,
    secondaryBorderColor: leaf,
    tertiaryColor: sheet,
    tertiaryBorderColor: rule,
    lineColor: ink3,
    textColor: ink,
    titleColor: ink,
    mainBkg: sheet2,
    nodeBorder: ink3,
    clusterBkg: sheet,
    clusterBorder: rule,
    edgeLabelBackground: sheet,
    noteBkgColor: wash,
    noteTextColor: ink,
    noteBorderColor: rule,
    actorBkg: sheet2,
    actorBorder: ink3,
    actorTextColor: ink,
    actorLineColor: grey,
    signalColor: ink3,
    signalTextColor: ink,
    activationBkgColor: wash,
    activationBorderColor: leaf,
    gridColor: rule,
    taskBkgColor: grey,
    taskTextColor: ink,
    activeTaskBkgColor: leaf,
    activeTaskBorderColor: leaf,
    todayLineColor: leaf,
    pieStrokeColor: sheet,
    pieOuterStrokeColor: rule,
    pieTitleTextColor: ink,
    pieSectionTextColor: onLeaf,
    pieLegendTextColor: ink,
    xyChart: { plotColorPalette: steps.join(','), backgroundColor: sheet, titleColor: ink, ...chart },
  };
}

async function mermaid(paper?: Element) {
  const themeVariables = diagramLook(paper);
  const key = JSON.stringify(themeVariables);
  const words = { htmlLabels: !isPrinted(paper) };
  mermaidPromise ??= import('mermaid').then((m) => m.default);
  const lib = await mermaidPromise;
  if (mermaidTheme !== key) {
    // Boxes are cut to their words: the letters have to be there first.
    await document.fonts.load(`${themeVariables.fontSize} ${themeVariables.fontFamily}`).catch(() => undefined);
    // Set to the plain look and layout, so a diagram keeps its shape; a note can still ask for another in its own words.
    lib.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', look: 'classic', layout: 'dagre', themeVariables, fontFamily: themeVariables.fontFamily, ...words, flowchart: words, class: words } as Parameters<typeof lib.initialize>[0]);
    mermaidTheme = key;
  }
  return lib;
}

/** A diagram or chart that wouldn't draw (9.2 uplift F150): plain words in the page, the technical detail to
 *  the console. One helper for live preview, charts and the reading view. */
export function drawErrorHtml(what: string, error: unknown): string {
  if (error) console.warn(`Ironleaf could not draw ${what}:`, error);
  return `<div class="nv-render-error">This ${what} wouldn’t draw. Check its lines and try again.</div>`;
}

let turn: Promise<unknown> = Promise.resolve();
/** A Mermaid diagram as SVG (or the reason it couldn't be drawn), in the page's inks or those of `paper`. */
export function drawMermaid(source: string, paper?: Element): Promise<{ svg?: string; error?: string }> {
  // One at a time: the inks are set for the whole library, and one may be drawn for paper while others are for the page.
  const mine = turn.then(() => drawn(source, paper));
  turn = mine;
  return mine;
}
async function drawn(source: string, paper?: Element): Promise<{ svg?: string; error?: string }> {
  try {
    const lib = await mermaid(paper);
    const { svg } = await lib.render(`nv-mermaid-${++mermaidCount}`, source);
    return { svg };
  } catch (err) {
    document.querySelectorAll('[id^="dnv-mermaid-"]').forEach((el) => el.remove());
    return { error: err instanceof Error ? err.message.split('\n')[0] : 'The diagram could not be drawn.' };
  }
}

async function noteText(path: string): Promise<string> {
  return docs.text(path) ?? (await window.nv.notes.read(path));
}

/** Fills a rendered page in: embedded notes (to three deep), diagrams and coloured code. */
/** Pictures side by side are one height: each takes room by its own shape. */
function rowsOfPictures(root: HTMLElement): void {
  root.querySelectorAll<HTMLImageElement>('.nv-pics img').forEach((img) => {
    const shape = () => img.closest<HTMLElement>('.nv-pic')?.style.setProperty('--ratio', String(img.naturalWidth / Math.max(1, img.naturalHeight)));
    if (img.complete && img.naturalWidth) shape();
    else img.addEventListener('load', shape, { once: true });
  });
}

export async function hydrate(root: HTMLElement, depth = 0): Promise<void> {
  rowsOfPictures(root);
  const jobs: Promise<void>[] = [fillParts(root, depth)];
  root.querySelectorAll<HTMLElement>('.nv-embed-note:not([data-filled])').forEach((el) => {
    el.dataset.filled = '1';
    jobs.push(
      (async () => {
        const target = el.dataset.target ?? '';
        const heading = el.dataset.heading ?? '';
        const from = el.dataset.from || undefined;
        const path = resolveNote(target, from);
        if (!path) {
          el.innerHTML = `<span class="nv-embed-missing">“${esc(target)}” isn’t written yet.</span>`;
          return;
        }
        if (depth >= 3 || path === from) {
          el.innerHTML = `<a class="internal-link" data-href="${esc(target)}" href="#">${esc(target)}</a>`;
          return;
        }
        let text = await noteText(path).catch(() => '');
        if (heading) text = sectionOf(text, heading) ?? '';
        else text = stripRepeatHeading(text, (path.split('/').pop() ?? path).replace(/\.md$/i, ''));
        const title = target.split('/').pop() + (heading ? partWords(heading) : '');
        el.innerHTML = `<span class="nv-embed-head"><a class="internal-link" data-href="${esc(target + (heading ? `#${heading}` : ''))}" href="#">${esc(title)}</a></span><span class="nv-embed-body markdown">${renderMarkdown(text, { from: path })}</span>`;
        await hydrate(el, depth + 1);
      })(),
    );
  });
  root.querySelectorAll<HTMLElement>('.nv-embed-drawn:not([data-filled])').forEach((el) => jobs.push(fillDrawn(el, el.dataset.path ?? '')));
  // Views over notes: drawn by React into their place, read-only (views/saved/ViewEmbed.tsx).
  const views = root.querySelectorAll<HTMLElement>('.nv-embed-view:not([data-filled])');
  if (views.length)
    jobs.push(
      import('../views/saved/ViewEmbed').then((m) =>
        views.forEach((el) => {
          el.dataset.filled = '1';
          m.mountViewEmbed(el, el.dataset.path ?? '', el.dataset.part ?? '');
        }),
      ),
    );
  // Chart blocks (8.0 Phase 5): worked out from the notes as they are now, then drawn as a diagram.
  root.querySelectorAll<HTMLElement>('.nv-chart:not([data-drawn])').forEach((el) => {
    el.dataset.drawn = '1';
    el.textContent = 'Working out the chart…';
    jobs.push(import('./charts').then((m) => m.fillChart(el, el.dataset.src ?? '')));
  });
  /* wave A */ jobs.push(import('../editor/mediaEmbed').then((m) => m.hydrateMedia(root)), import('../editor/citations').then((m) => m.hydrateCitations(root)));
  // Live task lists (3.1, lib/taskBlock.ts): drawn from the task index, tickable here too.
  root.querySelectorAll<HTMLElement>('.nv-tasks:not([data-drawn])').forEach((el) => {
    el.dataset.drawn = '1';
    el.textContent = 'Finding the tasks…';
    jobs.push(import('./taskBlock').then((m) => m.fillTaskBlock(el, el.dataset.src ?? '')));
  });
  // wave B: ```query, ```journal and ```button blocks (lib/waveBlocks.ts), live here too.
  root.querySelectorAll<HTMLElement>('.nv-query:not([data-drawn])').forEach((el) => {
    el.dataset.drawn = '1';
    jobs.push(import('./waveBlocks').then((m) => m.fillWaveBlock(el, el.dataset.lang ?? 'query', el.dataset.src ?? '')));
  });
  root.querySelectorAll<HTMLElement>('.nv-mermaid:not([data-drawn])').forEach((el) => {
    el.dataset.drawn = '1';
    jobs.push(
      (async () => {
        const { svg, error } = await drawMermaid(el.dataset.src ?? '', root.closest('.paper-ink, .d-sheet[data-paper]') ?? undefined);
        if (svg) el.innerHTML = svg;
        else el.innerHTML = `${drawErrorHtml('diagram', error)}<pre><code>${esc(el.dataset.src ?? '')}</code></pre>`;
      })(),
    );
  });
  root.querySelectorAll<HTMLElement>('pre[data-lang]:not([data-coloured]) > code').forEach((code) => {
    const pre = code.parentElement as HTMLElement;
    pre.dataset.coloured = '1';
    jobs.push(
      (async () => {
        const html = await highlightCode(code.textContent ?? '', pre.dataset.lang ?? '').catch(() => null);
        if (html !== null) code.innerHTML = html;
      })(),
    );
  });
  await Promise.all(jobs);
}

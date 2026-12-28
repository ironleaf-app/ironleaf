// SPDX-License-Identifier: AGPL-3.0-or-later
// A design as something to look at and to print. On a screen each page is one drawing. For a PDF the words are set over the
// drawing as real headings, paragraphs and links, so the file can be searched, copied from, read aloud and has an outline.
// Pure.

import { inkSvg, SET, type RichInk } from '../figure/ink';
import type { Made, Page } from './made';
import { FACES, type FaceId, type Style } from './styles';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => String(Math.round(v * 100) / 100);

/** One page as one SVG. `id` keeps its patterns apart from another page's. */
export const pageSvg = (m: Made, p: Page, id: string, cls = ''): string => `<svg xmlns="http://www.w3.org/2000/svg"${cls ? ` class="${cls}"` : ''} viewBox="0 0 ${n(p.w)} ${n(p.h)}" style="${SET}" role="img" aria-label="${esc(p.name)}">${inkSvg(p.ink, m.skin, id)}</svg>`;

export const facesOf = (s: Style): FaceId[] => [...new Set<FaceId>([s.head, s.body, s.label, s.mono])];
/** The @font-face rules for a style, from files somebody has the bytes of. */
export function faceRules(s: Style, urlOf: (file: string) => string | undefined): string {
  return facesOf(s)
    .flatMap((id) => {
      const f = FACES[id];
      const name = /^'?([^',]+)/.exec(f.css)![1];
      const rule = (file: string, style: string) => {
        const u = urlOf(file);
        return u ? `@font-face{font-family:'${name}';src:url('${u}') format('woff2');font-weight:${f.files.weights};font-style:${style};font-display:block}` : '';
      };
      return [rule(f.files.file, 'normal'), f.files.italic ? rule(f.files.italic, 'italic') : ''];
    })
    .join('');
}

function richHtml(i: RichInk, m: Made): string {
  const { skin } = m;
  const tag = i.tag === 'td' || i.tag === 'li' ? 'p' : (i.tag ?? 'p');
  const face = skin.faces[i.face];
  const lines = i.lines
    .map((l) => {
      const runs = l.runs
        .map((r) => {
          const css = [r.b ? `font-weight:${face.bold}` : '', r.i ? 'font-style:italic' : '', r.m ? `font-family:${skin.faces.mono.css};font-size:.9em;background:${skin.soft}` : '', r.s ? 'text-decoration:line-through' : '', r.hl ? `background:${skin.mark}` : '', r.up ? `font-size:.68em;vertical-align:${r.up === 'sup' ? 'super' : 'sub'};line-height:0` : '', r.fill ? `color:${r.fill}` : r.a ? `color:${skin.accent}` : ''].filter(Boolean).join(';');
          const words = css ? `<span style="${esc(css)}">${esc(r.t)}</span>` : esc(r.t);
          return r.a && /^(?:https?:|mailto:)/i.test(r.a) ? `<a href="${esc(r.a)}">${words}</a>` : words;
        })
        .join('');
      return `<span class="l">${runs || '&nbsp;'}</span>`;
    })
    .join(' ');
  return `<${tag} class="t" style="left:${n(i.x)}pt;top:${n(i.y)}pt;width:${n(i.w)}pt;font-family:${esc(face.css)};font-size:${n(i.size)}pt;line-height:${n(i.size * i.lead)}pt;color:${i.fill}${i.align !== 'left' ? `;text-align:${i.align}` : ''}">${lines}</${tag}>`;
}

/** The whole design as a document to print, each page its own size. */
export function printHtml(m: Made, fonts: string): string {
  const [w, h] = [m.pages[0]?.w ?? 595, m.pages[0]?.h ?? 842];
  const pages = m.pages.map((p, k) => {
    const under = p.ink.filter((i) => i.k !== 'rich');
    const words = p.ink.filter((i): i is RichInk => i.k === 'rich');
    return `<section class="pg"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(p.w)} ${n(p.h)}">${inkSvg(under, m.skin, `p${k}`)}</svg>${words.map((i) => richHtml(i, m)).join('')}</section>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(m.title)}</title><style>${fonts}@page{size:${n(w)}pt ${n(h)}pt;margin:0}*{box-sizing:border-box;margin:0;padding:0}html,body{background:#fff;${SET};-webkit-print-color-adjust:exact;print-color-adjust:exact}.pg{position:relative;width:${n(w)}pt;height:${n(h)}pt;overflow:hidden;break-after:page;break-inside:avoid}.pg:last-child{break-after:auto}.pg>svg{position:absolute;inset:0;width:100%;height:100%}.t{position:absolute;font-weight:400;font-kerning:normal}.l{display:block;white-space:pre}a{color:inherit;text-decoration:none}</style></head><body>${pages.join('')}</body></html>`;
}

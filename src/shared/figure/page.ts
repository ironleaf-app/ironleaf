// SPDX-License-Identifier: AGPL-3.0-or-later
// A drawing on a page of its own, away from the app: on a small site or in a file somebody was handed. In letters every
// computer has, once for a light screen and once for a dark one.

import { drawFigure, missing } from './draw';
import { toSvg } from './ink';
import { skinOf, type Skin } from './skin';
import { readFigure } from './text';

const georgia = { css: 'Georgia, serif', key: 'georgia', bold: 700 };
const arial = { css: 'Arial, sans-serif', key: 'arial', bold: 700 };
const mono = { css: "Consolas, 'Courier New', monospace", key: 'mono', bold: 700 };
const faces: Skin['faces'] = { head: georgia, body: georgia, label: arial, mono };
let ids = 0;

/** null: these words don't say a drawing yet. `day` and `night` are the page's own paper, ink and colour. */
export function figurePage(source: string, info: string, esc: (s: string) => string, day: { paper: string; ink: string; accent: string }, night: { paper: string; ink: string; accent: string }): string | null {
  const f = readFigure(source, info);
  if (!f || missing(f)) return null;
  try {
    const one = (c: typeof day, cls: string) => {
      const skin = skinOf({ ...c, faces, r: 2, sw: 0.75, fill: 'solid' });
      return `<div class="${cls}">${toSvg(drawFigure(f, skin, 480), skin, { id: `p${++ids}`, width: '100%', height: 'auto' })}</div>`;
    };
    const under = [f.sub, f.source && `Source: ${f.source}`].filter(Boolean).join(' ');
    return `<figure class="drawn">${f.title ? `<h4>${esc(f.title)}</h4>` : ''}${one(day, 'by-day')}${one(night, 'by-night')}${under ? `<figcaption>${esc(under)}</figcaption>` : ''}</figure>`;
  } catch {
    return null;
  }
}

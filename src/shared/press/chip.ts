// SPDX-License-Identifier: AGPL-3.0-or-later
// A style at a glance: its paper, its squares, its letters and its colours on a sheet the size of a thumb. Pure.

import { inkSvg, SET, type Ink } from '../figure/ink';
import { dressed, groundOf, type Style } from './styles';

export function styleChip(style: Style, accent?: string | null): string {
  const skin = dressed(style, { accent });
  const [w, h] = [132, 84];
  const ground = groundOf(style, skin, w, h);
  const c = skin.series;
  const bars = [30, 20, 36, 26].map((v, i): Ink => ({ k: 'box', x: 78 + i * 11, y: 60 - v, w: 7, h: v, r: Math.min(2, skin.r), fill: c[i % c.length] }));
  const ink: Ink[] = [
    { k: 'box', x: 0, y: 0, w, h, fill: skin.paper },
    ...(ground ? [ground] : []),
    { k: 'words', x: 12, y: 10, w: 60, h: 38, lines: ['Aa'], size: 31, lead: 1.1, face: 'head', bold: style.heavy, fill: skin.ink, align: 'left', at: 'bottom' },
    { k: 'box', x: 12, y: 53, w: 44, h: 2.4, fill: skin.accent },
    { k: 'box', x: 12, y: 61, w: 52, h: 1.6, fill: skin.muted },
    { k: 'box', x: 12, y: 67, w: 38, h: 1.6, fill: skin.muted },
    ...bars,
    { k: 'line', pts: [[74, 60.6], [124, 60.6]], sw: 1, stroke: skin.ink },
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="${SET}" aria-hidden="true">${inkSvg(ink, skin, `chip-${style.id}`)}</svg>`;
}

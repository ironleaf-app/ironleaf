// How words look (src/shared/text-style.ts), as a page in Ironleaf draws it: the colours offered are tokens, so they read
// by day and after dark; any other colour is kept, and lifted after dark so it still reads (desk/css/write.css).

import { FILL_COLOURS, TEXT_COLOURS, type TextStyle } from '../../../shared/text-style';
import { noteFontCss } from './noteFont';

export function lookAttrs(s: TextStyle): { class: string; style: string } {
  const cls: string[] = [];
  const css: string[] = [];
  if (s.color) {
    const known = TEXT_COLOURS.find((c) => c.hex === s.color);
    cls.push('nv-tc');
    css.push(`--tc:${known ? `var(--tx-${known.id})` : s.color}`);
    if (!known) cls.push('is-own');
  }
  const fill = s.fill ?? s.shade;
  if (fill) {
    const known = FILL_COLOURS.find((c) => c.hex === fill);
    cls.push('nv-fill');
    css.push(`--fill:${known ? (known.id === 'yellow' ? 'var(--hi)' : `var(--hi-${known.id})`) : fill}`);
    if (!known) cls.push('is-own-fill');
  }
  if (s.size) css.push(`font-size:${s.size}px`);
  if (s.font) css.push(`font-family:${(noteFontCss(s.font) ?? '').replace(/"/g, "'")}`);
  if (s.align) css.push(`text-align:${s.align}`);
  if (s.lead) css.push(`line-height:${s.lead}`);
  return { class: cls.join(' '), style: css.join(';') };
}

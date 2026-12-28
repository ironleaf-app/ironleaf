// The house letters, to go inside the file that is sent: only the ones its words need. Loaded when a file is made.

import besley from '../../desk/fonts/besley.woff2?inline';
import besleyExt from '../../desk/fonts/besley-ext.woff2?inline';
import quattro from '../../desk/fonts/ia-quattro.woff2?inline';
import serif from '../../desk/fonts/source-serif.woff2?inline';
import serifExt from '../../desk/fonts/source-serif-ext.woff2?inline';
import serifItalic from '../../desk/fonts/source-serif-italic.woff2?inline';

/** Macrons and other letters past the everyday ones, which the ordinary cut of each font leaves out. */
const EXTRA = /[\u0100-\u024f\u1e00-\u1eff\u20a0-\u20ab\u20ad-\u20c0]/;
const RANGE = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+0304,U+0308,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0';

const face = (name: string, src: string, weight: string, more = ''): string => `@font-face{font-family:'${name}';src:url(${src}) format('woff2');font-weight:${weight};font-display:swap${more}}`;

export function lettersFor(words: string): string {
  const extra = EXTRA.test(words);
  return [
    face('Besley', besley, '400 900'),
    face('Source Serif', serif, '200 900'),
    face('Source Serif', serifItalic, '200 900', ';font-style:italic'),
    face('iA Quattro', quattro, '400'),
    ...(extra ? [face('Besley', besleyExt, '400 900', `;unicode-range:${RANGE}`), face('Source Serif', serifExt, '200 900', `;unicode-range:${RANGE}`)] : []),
  ].join('');
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// The letters a Word file names, and what to put in their place on a computer that hasn't got them.

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The first family of a CSS font list, unquoted. */
export function firstFamily(stack: string): string {
  const m = /^\s*(?:"([^"]+)"|'([^']+)'|([^,]+))/.exec(String(stack ?? ''));
  return (m ? (m[1] ?? m[2] ?? m[3] ?? '') : '').trim();
}

/** Fonts the kit names may not be on the reader's computer: the font table says what kind each is (and a safe
 *  alternative), so Word and LibreOffice put a like font in its place, never a serif for a sans. */
const SERIF_NAME = /serif|garamond|georgia|times|merriweather|playfair|lora|baskerville|caslon|bodoni|cambria|caladea|didot|minion|charter|slab|roman|book/i;
const MONO_NAME = /mono|code|consol|courier/i;
export function fontTableXml(names: string[]): string {
  const seen = new Set<string>();
  const fonts = names
    .filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()))
    .map((n) => {
      const sans = !/sans/i.test(n) && SERIF_NAME.test(n) ? false : true;
      const mono = MONO_NAME.test(n);
      const family = mono ? 'modern' : sans ? 'swiss' : 'roman';
      const alt = mono ? 'Courier New' : sans ? 'Calibri' : 'Cambria';
      return `<w:font w:name="${escAttr(n)}">${alt.toLowerCase() === n.toLowerCase() ? '' : `<w:altName w:val="${alt}"/>`}<w:charset w:val="00"/><w:family w:val="${family}"/><w:pitch w:val="${mono ? 'fixed' : 'variable'}"/></w:font>`;
    });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:fonts xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${fonts.join('')}</w:fonts>`;
}

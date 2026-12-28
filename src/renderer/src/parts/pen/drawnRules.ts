// Lines on the paper of a drawn page: each sheet of paper, or the one long page being read, ruled under its own words.

import type { PaperColour, PaperLines } from '../../../../shared/paper-lines';
import { placeOf } from './board';
import { baselines, drawRules, headingLines, pitchOf } from './rules';

/** Gives every line on the page a whole number of rules. To be done before the page is cut into sheets. */
export function sizeRules(body: HTMLElement, lines: PaperLines): void {
  if (lines === 'plain') {
    delete body.dataset.penLines;
    return;
  }
  const css = getComputedStyle(body);
  const size = parseFloat(css.fontSize);
  body.dataset.penLines = lines;
  const fontFamily = css.getPropertyValue('--head') || css.fontFamily;
  for (const [k, v] of Object.entries(headingLines({ size, css }, { fontWeight: '650', fontFamily } as CSSStyleDeclaration, pitchOf(lines, size)))) body.style.setProperty(k, v);
}

/** A sheet cut from a page takes the same rules as the page it was cut from. */
export function sameRules(from: HTMLElement, to: HTMLElement): void {
  to.dataset.penLines = from.dataset.penLines;
  for (const name of from.style) if (name.startsWith('--x-pen-')) to.style.setProperty(name, from.style.getPropertyValue(name));
}

/** Rules one sheet, under the words on it. */
export function ruleSheet(sheet: HTMLElement, body: HTMLElement, lines: PaperLines, scroller: HTMLElement | null): void {
  let layer = sheet.querySelector<HTMLElement>(':scope > .x-pen-rules');
  if (lines === 'plain') return layer?.remove();
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'x-pen-layer x-pen-rules';
    sheet.prepend(layer);
  }
  const at = placeOf(sheet, sheet);
  const { zoom } = at;
  const words = body.getBoundingClientRect();
  const page = (scroller ?? sheet).getBoundingClientRect();
  const after = scroller && [...sheet.children].filter((el) => body.compareDocumentPosition(el) === Node.DOCUMENT_POSITION_FOLLOWING && !el.matches('.x-pen-layer, .x-pen-hand')).map((el) => el.getBoundingClientRect()).find((r) => r.height);
  // On paper the head and the foot of the page are left clear, and so is its title.
  const title = scroller ? null : body.querySelector('.paper-title')?.getBoundingClientRect();
  const y = (n: number) => (n - at.top) / zoom;
  const x = (n: number) => (n - at.left) / zoom;
  const top = title ? y(title.bottom) : y(words.top) - 12;
  layer.style.insetInlineStart = `${x(page.left)}px`;
  drawRules(layer, {
    lines,
    rows: baselines([body]).map(y).filter((row) => row > top),
    pitch: parseFloat(body.style.getPropertyValue('--x-pen-pitch')) || pitchOf(lines, parseFloat(getComputedStyle(body).fontSize)),
    top,
    bottom: !scroller ? y(words.bottom) + 4 : after ? y(after.top) : Math.max(y(words.bottom) + 240, scroller.clientHeight),
    width: scroller ? scroller.clientWidth : sheet.offsetWidth,
    left: x(words.left) - x(page.left),
  });
}

/** The colour of the paper, on every sheet of it. */
export function tintSheets(root: HTMLElement, colour: PaperColour): void {
  for (const sheet of root.querySelectorAll<HTMLElement>('.paper-sheet')) {
    if (colour === 'white') delete sheet.dataset.tint;
    else sheet.dataset.tint = colour;
  }
}

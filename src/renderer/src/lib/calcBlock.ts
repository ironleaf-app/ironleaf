// A ```calc block drawn with its answers (3.1, 9 Dec 2026; src/shared/calc.ts): in Live Preview
// (editor/widgets.ts CalcBlockWidget). Each line as written, its answer right-aligned beside it; a line that isn't
// a calculation keeps no answer. Nothing is written back: the block's words stay as they are.

import { runCalcBlock } from '../../../shared/calc';

/** Fills a box with the block's lines and their answers (the arithmetic never leaves this page, so no waiting). */
export function fillCalcBlock(box: HTMLElement, source: string): void {
  box.classList.add('calc-block');
  box.replaceChildren();
  for (const { line, result } of runCalcBlock(source)) {
    const row = document.createElement('div');
    row.className = 'cm-nv-calc-row';
    row.style.display = 'flex';
    row.style.gap = '12px';
    const words = document.createElement('span');
    words.className = 'cm-nv-calc-line';
    words.textContent = line;
    const answer = document.createElement('span');
    answer.className = 'cm-nv-calc-answer';
    answer.style.marginLeft = 'auto';
    answer.style.fontVariantNumeric = 'tabular-nums';
    answer.style.opacity = result ? '0.75' : '0';
    answer.textContent = result ? result.text : '';
    row.append(words, answer);
    box.append(row);
  }
}

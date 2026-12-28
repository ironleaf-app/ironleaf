// Wave B's live blocks in Live Preview (3.1): ```query (#1), ```journal (#20) and ```button (#4), each drawn by
// lib/waveBlocks.ts and refilled, never rebuilt, as its words change. The cursor on its lines shows the words again,
// as with every block.

import { WidgetType, type EditorView } from '@codemirror/view';

/** The fenced blocks drawn here. */
export const WAVE_B_BLOCKS: ReadonlySet<string> = new Set(['query', 'journal', 'button']);

export class QueryBlockWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly lang: string = 'query',
  ) {
    super();
  }
  eq(other: QueryBlockWidget) {
    return other.source === this.source && other.lang === this.lang;
  }
  get estimatedHeight() {
    return this.lang === 'button' ? 48 : 220;
  }
  toDOM(view: EditorView) {
    const box = document.createElement('div');
    box.className = `cm-nv-queryblock is-${this.lang}`;
    box.textContent = this.lang === 'button' ? '' : 'Finding them…';
    void import('../lib/waveBlocks').then((m) => m.fillWaveBlock(box, this.lang, this.source)).then(() => view.requestMeasure());
    return box;
  }
  updateDOM(dom: HTMLElement, view: EditorView) {
    if (dom.classList.contains(`is-${this.lang}`) === false) return false;
    void import('../lib/waveBlocks').then((m) => m.fillWaveBlock(dom, this.lang, this.source)).then(() => view.requestMeasure());
    return true;
  }
  ignoreEvent(e: Event) {
    // Its ticks, names, buttons and fields are the block's; a click elsewhere puts the cursor in its words.
    return e.type !== 'mousedown' || !!(e.target as HTMLElement).closest?.('button, input, textarea, select, a');
  }
}

// The lines on the paper while a note is written: looked up in the note's own details, and drawn (rules.ts, loaded only
// then) for the part of it in view.

import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { paperLook, type PaperLines } from '../../../../shared/paper-lines';

type Rules = typeof import('./rules');

/** The head and the foot of every page of paper, and the room between two: nothing is ruled there. */
function margins(view: EditorView): { top: number; bottom: number }[] {
  const edge = view.scrollDOM.querySelector('.paper-first')?.getBoundingClientRect().height ?? 0;
  return [...view.contentDOM.querySelectorAll('.paper-gap')].map((el) => {
    const { bottom } = el.getBoundingClientRect();
    const between = el.querySelector('.paper-between')?.getBoundingClientRect();
    return { top: between ? between.top - (bottom - between.bottom) : bottom - edge, bottom };
  });
}

export const rulesEditor = ViewPlugin.fromClass(
  class {
    private lines: PaperLines = 'plain';
    private rules: Rules | null = null;
    private layer: HTMLElement | null = null;
    private key = {};

    constructor(private view: EditorView) {
      this.look();
    }
    update(u: ViewUpdate): void {
      if (u.docChanged) this.look();
      if (this.layer && (u.docChanged || u.geometryChanged || u.viewportChanged)) this.draw();
    }
    private look(): void {
      const { doc } = this.view.state;
      const next = doc.sliceString(0, 3) === '---' ? paperLook(doc.sliceString(0, 20_000)).lines : 'plain';
      if (next === this.lines) return;
      this.lines = next;
      if (next === 'plain') return this.clear();
      if (this.rules) return this.draw();
      void import('./rules').then((m) => {
        this.rules = m;
        if (this.lines !== 'plain') this.draw();
      });
    }
    private draw(): void {
      const { view, rules } = this;
      if (!rules) return;
      if (!this.layer) {
        this.layer = document.createElement('div');
        this.layer.className = 'x-pen-layer x-pen-rules';
        view.scrollDOM.append(this.layer);
      }
      view.dom.dataset.penLines = this.lines;
      this.size(rules);
      view.requestMeasure({
        key: this.key,
        read: () => {
          if (this.lines === 'plain') return null;
          const page = view.scrollDOM.getBoundingClientRect();
          const top = page.top - view.scrollDOM.scrollTop;
          const words = view.contentDOM.getBoundingClientRect();
          const foot = view.scrollDOM.querySelector('.note-foot-host')?.getBoundingClientRect();
          const first = view.lineBlockAt(0).from === view.viewport.from ? view.contentDOM.querySelector('.cm-line') : null;
          const paper = view.dom.closest('[data-paper]') !== null;
          return {
            lines: this.lines,
            from: paper ? words.left - page.left : 0,
            ground: paper ? { top: words.top - top, bottom: words.bottom - top } : undefined,
            bare: paper ? margins(view).map((b) => ({ top: b.top - top, bottom: b.bottom - top })) : [],
            rows: rules.baselines(view.contentDOM.querySelectorAll('.cm-line')).map((y) => y - top),
            pitch: parseFloat(getComputedStyle(view.contentDOM).lineHeight),
            top: (first ? first.getBoundingClientRect().top - 4 : words.top) - top,
            bottom: foot?.height ? foot.top - top : Math.max(words.bottom - top, view.scrollDOM.clientHeight),
            width: paper ? words.width : view.scrollDOM.clientWidth,
            left: paper ? parseFloat(getComputedStyle(view.contentDOM).paddingLeft) : words.left - page.left,
          };
        },
        write: (r) => {
          if (!r || !this.layer) return;
          this.layer.style.insetInlineStart = `${r.from}px`;
          rules.drawRules(this.layer, r);
        },
      });
    }
    private sized = '';
    /** Every line of words takes a whole number of rules. */
    private size(rules: Rules): void {
      const css = getComputedStyle(this.view.contentDOM);
      const size = parseFloat(css.fontSize);
      const head = getComputedStyle(this.view.dom).getPropertyValue('--head') || css.fontFamily;
      const now = `${this.lines} ${size} ${css.fontFamily} ${head}`;
      if (now === this.sized) return;
      this.sized = now;
      for (const [k, v] of Object.entries(rules.headingLines({ size, css }, { fontWeight: '650', fontFamily: head } as CSSStyleDeclaration, rules.pitchOf(this.lines, size)))) this.view.dom.style.setProperty(k, v);
      this.view.requestMeasure();
    }
    private clear(): void {
      this.layer?.remove();
      this.layer = null;
      this.sized = '';
      delete this.view.dom.dataset.penLines;
      this.view.requestMeasure();
    }
    destroy(): void {
      this.layer?.remove();
    }
  },
);

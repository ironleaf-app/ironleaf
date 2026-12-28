// Parts of a page put in from the bar of tools or "/": a contents list that keeps itself up to date ([TOC], as Typora and
// GitLab write it), a page break, a section that folds away (a quote marked [!toggle]-), and pictures from this PC.

import { WidgetType, type EditorView } from '@codemirror/view';
import { Facet } from '@codemirror/state';
import { PAGE_BREAK, type Contents } from '../../../shared/page-parts';
import { insertBlock } from './commands';

export const insertPageBreak = (view: EditorView) => insertBlock(view, PAGE_BREAK);
export const insertContents = (view: EditorView) => insertBlock(view, '[TOC]');
/** The words chosen fold away under a title; with none, a title to write and a line for what goes under it. */
export function insertFold(view: EditorView): boolean {
  const { from, to } = view.state.selection.main;
  const words = view.state.sliceDoc(from, to).trim();
  const body = words ? words.split('\n').map((l) => `> ${l}`).join('\n') : '> ';
  return insertBlock(view, `> [!toggle]+ \n${body}`, '> [!toggle]+ '.length, !!words);
}

export class ContentsWidget extends WidgetType {
  readonly key: string;
  constructor(readonly list: Contents[]) {
    super();
    this.key = JSON.stringify(list);
  }
  eq(other: ContentsWidget) {
    return other.key === this.key;
  }
  toDOM(view: EditorView) {
    const nav = document.createElement('nav');
    nav.className = 'nv-toc';
    nav.setAttribute('aria-label', 'In this note');
    if (!this.list.length) nav.append(Object.assign(document.createElement('p'), { textContent: 'Headings you add will be listed here.' }));
    for (const h of this.list) {
      const a = document.createElement('button');
      a.type = 'button';
      a.dataset.deep = String(Math.min(3, h.deep));
      a.textContent = h.name;
      a.addEventListener('mousedown', (e) => {
        if (e.button) return;
        e.preventDefault();
        const doc = view.state.doc;
        const line = doc.line(Math.min(h.line + 1, doc.lines));
        view.dispatch({ selection: { anchor: line.to }, effects: (view.constructor as typeof EditorView).scrollIntoView(line.from, { y: 'start', yMargin: 28 }) });
        view.focus();
      });
      nav.append(a);
    }
    return nav;
  }
  ignoreEvent() {
    return true;
  }
}

export class PageBreakWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const div = document.createElement('div');
    div.className = 'nv-page-break';
    div.textContent = 'Page break';
    return div;
  }
  ignoreEvent() {
    return false;
  }
}

/** The note's way to keep a file it is given: the link to write for it. */
export const keepsFiles = Facet.define<(file: File) => Promise<string | null>, ((file: File) => Promise<string | null>) | null>({ combine: (v) => v[0] ?? null });

/** Pictures chosen from this PC, kept with the notes and put where the caret is. */
export function pickPictures(view: EditorView): void {
  const save = view.state.facet(keepsFiles);
  if (!save) return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.addEventListener('change', () => {
    void (async () => {
      const links: string[] = [];
      for (const file of input.files ?? []) {
        const link = await save(file);
        if (link) links.push(link);
      }
      if (links.length) insertBlock(view, links.join('\n'));
      view.focus();
    })();
  });
  input.click();
}

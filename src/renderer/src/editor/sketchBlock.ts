// SPDX-License-Identifier: AGPL-3.0-or-later
// A sketch in any note (3.1 wave D, 9 Dec 2026, item #28): a drawing (.nvdraw, src/shared/drawing.ts) embedded on its
// own line, ![[Kitchen layout.nvdraw]], shows in Live Preview as the drawing itself, following light and dark, with
// "Draw" to open it beside the note, where the pen's pressure shapes every stroke. "Sketch" in the palette makes a new
// drawing next to the note and embeds it. Hooked into editor/live-preview.ts with one line where block embeds are made.

import { errorMessage } from '../lib/errors';
import { WidgetType, type EditorView } from '@codemirror/view';
import { drawingToSvg, isDrawingPath, newDrawingText, parseDrawing } from '../../../shared/drawing';
import { resolveFile } from '../lib/resolve';
import { linkTarget } from '../lib/links';
import * as A from '../state/actions';
import { toast } from '../state/store';

/** The drawing's picture, kept a short while so typing in the note never reads the file again. */
const cache = new Map<string, { at: number; version: number; svg: string; empty: boolean }>();

export class SketchWidget extends WidgetType {
  constructor(
    readonly file: string,
    readonly version: number,
  ) {
    super();
  }
  eq(other: SketchWidget) {
    return other.file === this.file && other.version === this.version;
  }
  get estimatedHeight() {
    return 220;
  }
  toDOM() {
    const box = document.createElement('div');
    box.className = 'cm-nv-embed is-block nv-sketch';
    box.setAttribute('role', 'figure');
    box.setAttribute('aria-label', `Sketch: ${this.file.split('/').pop()}`);
    const art = document.createElement('div');
    art.className = 'nv-sketch-art';
    const bar = document.createElement('div');
    bar.className = 'nv-sketch-bar';
    const name = document.createElement('span');
    name.className = 'nv-sketch-name';
    name.textContent = (this.file.split('/').pop() ?? '').replace(/\.nvdraw$/i, '');
    const draw = document.createElement('button');
    draw.type = 'button';
    draw.className = 'nv-sketch-draw';
    draw.textContent = 'Draw';
    draw.title = 'Open the sketch beside the note to draw (a pen’s pressure is used)';
    draw.addEventListener('mousedown', (e) => e.preventDefault());
    draw.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      A.openPath(this.file, { where: 'right' });
    });
    bar.append(name, draw);
    box.append(art, bar);
    const show = (svg: string, empty: boolean) => {
      art.innerHTML = empty ? '<span class="nv-sketch-empty">An empty sketch. Choose Draw to start.</span>' : svg;
    };
    // Kept only for the same version: a sketch just saved is read again at once (3.1 review, 9 Dec 2026).
    const kept = cache.get(this.file);
    if (kept && kept.version === this.version && Date.now() - kept.at < 4000) show(kept.svg, kept.empty);
    else
      void window.nv.files
        .readText(this.file)
        .then(
          (text) => {
            const d = parseDrawing(text);
            const svg = drawingToSvg(d.elements, { look: 'css', margin: 16 });
            cache.set(this.file, { at: Date.now(), version: this.version, svg, empty: !d.elements.length });
            show(svg, !d.elements.length);
          },
          () => show('', true),
        )
        // A file that isn't a drawing (or is damaged) says so rather than showing nothing.
        .catch(() => {
          art.innerHTML = '<span class="nv-sketch-empty">This sketch can’t be read. Choose Draw to see why.</span>';
        });
    // A click on the drawing opens it too (the line's words show under the caret as usual).
    art.addEventListener('dblclick', () => A.openPath(this.file, { where: 'right' }));
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

/** The widget for a block embed when it names a drawing, else null (the usual embed is made). */
export function sketchWidget(target: string, from: string | undefined, version: number): SketchWidget | null {
  if (!/\.nvdraw$/i.test(target.split('#')[0])) return null;
  const file = resolveFile(target.split('#')[0], from);
  return file && isDrawingPath(file) ? new SketchWidget(file, version) : null;
}

/** "Sketch": a new drawing beside the note, embedded on a line of its own below the caret, opened beside it to draw. */
export async function insertSketch(view: EditorView): Promise<void> {
  const note = A.activePath();
  if (!note || !/\.md$/i.test(note)) {
    toast('Open a note first, then add a sketch to it.');
    return;
  }
  const folder = note.includes('/') ? note.slice(0, note.lastIndexOf('/')) : '';
  const title = (note.split('/').pop() ?? 'Note').replace(/\.md$/i, '');
  try {
    const rel = await window.nv.files.create(folder, `${title} sketch`, '.nvdraw', newDrawingText());
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const embed = `![[${linkTarget(rel, note)}]]`;
    const insert = line.text.trim() ? `\n\n${embed}\n` : `${embed}\n`;
    view.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + insert.length } });
    A.openPath(rel, { where: 'right' });
  } catch (err) {
    toast(errorMessage(err) || 'The sketch wasn’t made.');
  }
}

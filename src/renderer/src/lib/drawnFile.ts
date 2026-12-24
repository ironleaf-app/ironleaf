// A drawing or a canvas shown inside a note's page as a picture of itself, wherever the note is read.

import { drawingToSvg, parseDrawing } from '../../../shared/drawing';
import { readBoardText } from '../../../shared/project-canvas';

export const isDrawnFile = (file: string): boolean => /\.(?:nvdraw|canvas)$/i.test(file);

/** The picture as SVG in the page's own inks; null when nothing is drawn yet or the file can't be read. */
async function pictureOf(file: string): Promise<string | null> {
  const text = await window.nv.files.readText(file);
  if (/\.nvdraw$/i.test(file)) {
    const { elements } = parseDrawing(text);
    return elements.length ? drawingToSvg(elements, { look: 'css', margin: 12 }) : null;
  }
  const { board } = readBoardText(text);
  return board.nodes.length ? (await import('../views/canvas/whiteboard/export')).boardToSvg(board, { scope: 'all', background: 'transparent', padding: 16 }).svg : null;
}

/** Fills a link to the file with its picture. */
export async function fillDrawn(el: HTMLElement, file: string): Promise<void> {
  el.dataset.filled = '1';
  const svg = await pictureOf(file).catch(() => null);
  if (svg) el.innerHTML = svg;
  else el.textContent = `${(file.split('/').pop() ?? file).replace(/\.[^.]+$/, '')} has nothing drawn on it yet.`;
}

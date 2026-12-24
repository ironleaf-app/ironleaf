// What a card is called and the words it holds (its overview far out, finding on a canvas), and a note's words kept in step.

import { useEffect, useState } from 'react';
import { cardLines } from '../../../../shared/canvas-text';
import type { CanvasNode } from '../../../../shared/project-canvas';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { useApp } from '../../state/store';

const isNote = (p: string) => /\.md$/i.test(p);

/** A card's title (for far zoom, search and the minimap). */
export function cardTitle(n: CanvasNode): string {
  if (n.type === 'group') return n.label || 'Group';
  if (typeof n.dashboardTitle === 'string' && n.dashboardTitle) return n.dashboardTitle;
  if (n.type === 'file' && n.file && n.subpath && isNote(n.file)) return n.subpath.replace(/^#/, '');
  if (n.type === 'file' && n.file) return isNote(n.file) ? A.titleOf(n.file) : A.nameOf(n.file);
  if (n.type === 'link') {
    try {
      return new URL(n.url ?? '').host.replace(/^www\./, '');
    } catch {
      return n.url ?? 'Link';
    }
  }
  const first = cardLines(n.text ?? '').split('\n').find((l) => l.trim()) ?? '';
  return first.replace(/^#+\s*|^[-*+]\s+(\[[ xX]\]\s*)?|[*_`~[\]]/g, '').trim();
}

/** The words a card holds (for search within the canvas). */
export function cardWords(n: CanvasNode): string {
  return [cardTitle(n), n.text ?? '', n.file ?? '', n.url ?? '', n.label ?? ''].join('\n').toLowerCase();
}

export function useNoteText(path: string): string | null {
  const revision = useApp((s) => s.revision);
  const [text, setText] = useState<string | null>(docs.text(path) ?? null);
  useEffect(() => {
    let alive = true;
    const now = docs.text(path);
    if (now !== undefined) setText(now);
    else
      window.nv.notes.read(path).then(
        (t) => alive && setText(t),
        () => alive && setText(''),
      );
    const off = docs.subscribe(path, (t) => alive && setText(t));
    return () => {
      alive = false;
      off();
    };
  }, [path, revision]);
  return text;
}

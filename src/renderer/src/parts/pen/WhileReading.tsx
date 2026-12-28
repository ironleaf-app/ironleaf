// Ink and ruled lines on a note being read, as one long page or as pages of paper.

import { useEffect, useRef } from 'react';
import { inkFileOf, type InkGroup } from '../../../../shared/note-ink';
import { paperLook } from '../../../../shared/paper-lines';
import type { NotePlace } from '../types';
import { DrawnPage } from './drawnPage';
import { ruleSheet, sizeRules, tintSheets } from './drawnRules';
import { Easel } from './easel';
import { holdInk, letInkGo, type Ink } from './ink';

export default function Read(at: NotePlace) {
  const text = useRef(at.text);
  text.current = at.text;
  const again = useRef<() => void>(() => {});
  const { canEdit, tabId, path, within, onPaper } = at;
  const may = useRef(canEdit);
  may.current = canEdit;

  useEffect(() => {
    const scroller = within.current?.querySelector<HTMLElement>('.reading');
    const body = scroller?.querySelector<HTMLElement>('.reading-page');
    if (!scroller || !body) return;
    let easel: Easel | null = null;
    let page: DrawnPage | null = null;
    let ink: Ink | null = null;
    let live = true;
    let frame = 0;
    const words = () => body.querySelectorAll<HTMLElement>('.reading-body, .paper-body');
    const rule = () => {
      const { lines, colour } = paperLook(text.current);
      const sheets = body.querySelectorAll<HTMLElement>('.paper-sheet');
      tintSheets(body, colour);
      if (sheets.length) for (const s of sheets) ruleSheet(s, s.querySelector<HTMLElement>('.paper-body')!, lines, null);
      else for (const w of words()) sizeRules(w, lines), ruleSheet(body, w, lines, scroller);
    };
    const draw = () => {
      frame = 0;
      if (!live) return;
      rule();
      page?.again();
      ink?.follow(text.current);
      easel?.refresh();
    };
    // Pictures arriving, letters loading, the sheet made narrower: whatever moves the words moves the ink, once a frame.
    again.current = () => void (frame ||= requestAnimationFrame(draw));
    const size = new ResizeObserver(() => again.current());
    size.observe(scroller);
    const watch = () => words().forEach((w) => size.observe(w));
    const drawn = new MutationObserver((all) => {
      if (all.every((m) => (m.target as Element).closest?.('.x-pen-layer, .x-pen-hand') || [...m.addedNodes, ...m.removedNodes].every((n) => n instanceof Element && n.matches('.x-pen-layer, .x-pen-hand')))) return;
      watch();
      again.current();
    });
    drawn.observe(body, { childList: true, subtree: true });
    watch();
    again.current();

    if (inkFileOf(path))
      void holdInk(path, text.current)?.then((has) => {
        if (!live) return letInkGo(has.path);
        ink = has;
        ink.follow(text.current);
        page = new DrawnPage(scroller, body, () => text.current);
        easel = new Easel({
          page, ink, tab: tabId,
          note: { path, text: () => text.current },
          measure: (read, write) => (read(), write()),
          show: async (g: InkGroup) => {
            const tie = ink?.found.get(g.id)?.tie;
            const box = tie && page?.stand(tie)?.rows[0];
            const seen = scroller.getBoundingClientRect();
            if (!box || (box.top > seen.top + 30 && box.bottom < seen.bottom - 60)) return;
            scroller.scrollBy({ top: box.top - seen.top - 90 });
            await new Promise((go) => setTimeout(go, 120));
          },
          back: () => scroller.focus({ preventScroll: true }),
          canDraw: () => may.current && !has.later,
        });
      });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      size.disconnect();
      drawn.disconnect();
      easel?.destroy();
      if (ink) letInkGo(ink.path);
      for (const w of words()) if (w.matches('.reading-body')) sizeRules(w, 'plain');
      body.querySelectorAll('.x-pen-rules').forEach((el) => el.remove());
    };
  }, [path, tabId, within, onPaper]);
  useEffect(() => again.current(), [at.text]);
  return null;
}

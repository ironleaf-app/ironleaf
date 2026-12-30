// The pen on a note's sheet: its button by the tools, its bar over the page, the colour of the paper.

import { lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { inkFileOf } from '../../../../shared/note-ink';
import { paperLook } from '../../../../shared/paper-lines';
import { Tool } from '../../desk/kit/parts';
import { isFree } from '../../state/notebooks';
import type { NotePart, NotePlace } from '../types';
import { drawingOf, putPenAway, setPen, usePen } from './pen';
import { drawOn, paperMenu } from './out';

const Bar = lazy(() => import('./Bar'));
const Lost = lazy(() => import('./Bar').then((m) => ({ default: m.Lost })));
const Asking = lazy(() => import('./Asking'));
const Read = lazy(() => import('./WhileReading'));

function Above(at: NotePlace) {
  const s = usePen();
  const { colour } = paperLook(at.text);
  // The whole sheet is the paper, its head too.
  const here = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const sheet = here.current?.closest<HTMLElement>('.d-sheet');
    if (!sheet || colour === 'white') return;
    sheet.dataset.tint = colour;
    return () => void delete sheet.dataset.tint;
  }, [colour]);
  return (
    <>
      <i ref={here} hidden />
      {s.out === at.tabId && <Bar tab={at.tabId} onPaper={() => setPen({ asking: { tab: at.tabId, for: 'paper' } })} />}
      {!!drawingOf(at.tabId)?.lost && <Lost tab={at.tabId} />}
      {s.asking?.tab === at.tabId && <Asking at={at} for={s.asking} onClose={() => setPen({ asking: null })} />}
    </>
  );
}

function Head(at: NotePlace) {
  const out = usePen().out === at.tabId;
  if (!at.canEdit || !inkFileOf(at.path)) return null;
  return <Tool icon="pencil" name="Draw on the page" aria-pressed={out} onClick={() => (out ? putPenAway() : drawOn(at.tabId))} />;
}

/** The page being read, on paper or not: loaded when it has ink or lines on it, or a pen comes out. */
function Over(at: NotePlace) {
  const [ink, setInk] = useState(false);
  const out = usePen().out === at.tabId;
  const reading = at.mode === 'reading';
  const has = inkFileOf(at.path) !== null;
  useEffect(() => {
    let live = true;
    if (reading && has) void window.nv.pen.read(at.path).then((file) => live && setInk(!!file), () => undefined);
    return () => void (live = false);
  }, [reading, has, at.path]);
  const { lines, colour } = paperLook(at.text);
  if (!reading || !((has && (ink || out)) || lines !== 'plain' || (at.onPaper && colour !== 'white'))) return null;
  return <Read key={at.path} {...at} />;
}

export const penNote: NotePart = {
  Above,
  Over,
  Head,
  menu: ({ tabId, path, canEdit }) => {
    if (!canEdit) return {};
    return { view: isFree(path) ? [] : [paperMenu(tabId)], ...(inkFileOf(path) ? { put: [{ label: 'Draw on the page', icon: 'pencil', run: () => drawOn(tabId) }] } : {}) };
  },
};

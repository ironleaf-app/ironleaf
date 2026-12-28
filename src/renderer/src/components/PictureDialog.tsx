// SPDX-License-Identifier: AGPL-3.0-or-later
// A picture from a note, at the size of the window (9.0): cropped by pulling in its edges, or drawn and written on. What is
// kept is a new file beside the first, which stays as it was.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { addPoint, boxFrom, COLOUR_WORDS, DRAW_COLOURS, DRAW_PALETTE, elementAt, elementSvg, newId, snapAngle, type Box, type DrawColour, type DrawElement } from '../../../shared/drawing';
import { madeName } from '../../../shared/picture';
import { Btn, Slip, Tool, Wait } from '../desk/kit/parts';
import { errorMessage } from '../lib/errors';
import { writeLink } from '../lib/links';
import { loadFiles, showError } from '../state/store';

type Hand = 'pen' | 'arrow' | 'rect' | 'ellipse' | 'write' | 'eraser';
const HANDS: { id: Hand; name: string; d: string }[] = [
  { id: 'pen', name: 'Pen', d: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3' },
  { id: 'arrow', name: 'Arrow', d: 'M5 19L19 5M10 5h9v9' },
  { id: 'rect', name: 'Box', d: 'M4.5 6.5h15v11h-15z' },
  { id: 'ellipse', name: 'Round', d: 'M12 6c4.6 0 8 2.6 8 6s-3.4 6-8 6-8-2.6-8-6 3.4-6 8-6z' },
  { id: 'write', name: 'Words', d: 'M5 6.5V4.5h14v2M12 4.5v15M9 19.5h6' },
  { id: 'eraser', name: 'Rub out', d: 'M9 19h11M5.5 14.5l8-8a1.4 1.4 0 0 1 2 0l3 3a1.4 1.4 0 0 1 0 2L11 19H8.5z' },
];
const WIDTHS = [{ n: 1, name: 'Fine' }, { n: 2, name: 'Medium' }, { n: 4, name: 'Broad' }];
const SHAPES = [{ name: 'Any shape', by: 0 }, { name: 'Square', by: 1 }, { name: '4 by 3', by: 4 / 3 }, { name: '16 by 9', by: 16 / 9 }];
const EDGES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

interface Loaded { img: HTMLImageElement; type: string; w: number; h: number }
async function load(file: string): Promise<Loaded> {
  const src = await window.nv.assets.source(file);
  if (!src) throw new Error('This picture can’t be opened.');
  const type = 'svg' in src ? 'image/svg+xml' : src.type;
  const url = URL.createObjectURL(new Blob(['svg' in src ? src.svg : (src.bytes as BlobPart)], { type }));
  const img = new Image();
  img.src = url;
  await img.decode();
  return { img, type, w: img.naturalWidth || 800, h: img.naturalHeight || 600 };
}
/** The picture as it is now, in the kind of file it was (a drawing or a moving one as a still PNG). */
async function made(p: Loaded, cut: Box, over: DrawElement[]): Promise<{ bytes: Uint8Array; ext: string }> {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.max(1, Math.round(cut.w)), Math.max(1, Math.round(cut.h))];
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(p.img, cut.x, cut.y, cut.w, cut.h, 0, 0, canvas.width, canvas.height);
  if (over.length) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${p.w}" height="${p.h}" viewBox="0 0 ${p.w} ${p.h}">${over.map((el) => elementSvg(el, 'light')).join('')}</svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const ink = new Image();
      ink.src = url;
      await ink.decode();
      ctx.drawImage(ink, -cut.x, -cut.y, p.w, p.h);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const [type, ext] = p.type === 'image/jpeg' ? ['image/jpeg', '.jpg'] : p.type === 'image/webp' ? ['image/webp', '.webp'] : ['image/png', '.png'];
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.92));
  if (!blob) throw new Error('The picture couldn’t be saved.');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), ext };
}

export function PictureDialog({ file, note, how, done, onClose }: { file: string; note: string; how: 'crop' | 'draw'; done(link: string | null): void; onClose(): void }) {
  const [p, setP] = useState<Loaded | null>(null);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const [cut, setCut] = useState<Box | null>(null);
  const [shape, setShape] = useState(0);
  const [ink, setInk] = useState<DrawElement[]>([]);
  const [undone, setUndone] = useState<DrawElement[][]>([]);
  const past = useRef<DrawElement[][]>([]);
  const [draft, setDraft] = useState<DrawElement | null>(null);
  const [hand, setHand] = useState<Hand>('pen');
  const [colour, setColour] = useState<DrawColour>('red');
  const [thick, setThick] = useState(2);
  const [words, setWords] = useState<{ x: number; y: number; text: string } | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const said = useRef(false);
  const name = file.split('/').pop()!;
  const finish = (link: string | null) => {
    if (said.current) return;
    said.current = true;
    done(link);
    onClose();
  };

  useEffect(() => {
    let live = true;
    load(file).then((x) => live && (setP(x), setCut({ x: 0, y: 0, w: x.w, h: x.h })), (e: unknown) => live && setWrong(errorMessage(e)));
    return () => {
      live = false;
      if (!said.current) (said.current = true), done(null);
    };
  }, [file]);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth - 24, h: el.clientHeight - 24 });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /** How big the picture is drawn: all of it in the room there is, never bigger than twice itself. */
  const k = p && room.w ? Math.min(room.w / p.w, room.h / p.h, 2) : 0;
  /** A line reads the same on a phone's photo and a small drawing. */
  const unit = p ? Math.max(1.5, Math.max(p.w, p.h) / 420) : 1;
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = stage.current!.querySelector('svg')!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * p!.w, ((e.clientY - r.top) / r.height) * p!.h];
  };
  const change = (next: DrawElement[]) => {
    past.current.push(ink);
    setUndone([]);
    setInk(next);
  };
  const undo = () => {
    const was = past.current.pop();
    if (was) setUndone((u) => [...u, ink]), setInk(was);
  };
  const redo = () => {
    const next = undone.at(-1);
    if (next) past.current.push(ink), setUndone((u) => u.slice(0, -1)), setInk(next);
  };
  const keepWords = () => {
    if (words?.text.trim()) change([...ink, { id: newId(), kind: 'text', x: words.x, y: words.y, text: words.text.trimEnd(), size: Math.round(unit * (6 + thick * 3)), colour } as DrawElement]);
    setWords(null);
  };

  const draw = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !p) return;
    if (words) return keepWords();
    e.preventDefault();
    const [x0, y0] = at(e);
    if (hand === 'write') return setWords({ x: x0, y: y0, text: '' });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const width = thick * unit;
    let now: DrawElement | null = null;
    let left = ink;
    let points: [number, number, number][] = [[x0, y0, e.pressure || 0.5]];
    const move = (m: globalThis.PointerEvent) => {
      const [x, y] = at(m);
      if (hand === 'eraser') {
        const hit = elementAt(left, x, y, 8 * unit);
        if (hit) setInk((left = left.filter((o) => o !== hit)));
        return;
      }
      if (hand === 'pen') {
        for (const c of m.getCoalescedEvents?.() ?? [m]) points = addPoint(points, ...at(c), c.pressure || 0.5, unit * 0.75);
        now = { id: 'draft', kind: 'stroke', points, width, colour } as unknown as DrawElement;
      } else if (hand === 'arrow') {
        const [x1, y1] = m.shiftKey ? snapAngle(x0, y0, x, y) : [x, y];
        now = { id: 'draft', kind: 'arrow', x1: x0, y1: y0, x2: x1, y2: y1, width, colour } as unknown as DrawElement;
      } else now = { id: 'draft', kind: hand, ...boxFrom(x0, y0, x, y, m.shiftKey), width, colour, fill: false } as unknown as DrawElement;
      setDraft(now);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDraft(null);
      if (hand === 'eraser') {
        if (left !== ink) past.current.push(ink), setUndone([]);
      } else if (now) change([...ink, { ...now, id: newId() } as DrawElement]);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    if (hand === 'eraser') move(e.nativeEvent);
  };

  const pull = (e: PointerEvent<Element>, edge: string) => {
    if (e.button !== 0 || !p || !cut) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const [x0, y0] = at(e);
    const was = cut;
    const least = Math.max(16, 24 / k);
    el.setPointerCapture(e.pointerId);
    const move = (m: Event) => {
      const [x, y] = at(m as globalThis.PointerEvent);
      const [dx, dy] = [x - x0, y - y0];
      if (!edge) return setCut({ ...was, x: Math.min(Math.max(0, was.x + dx), p.w - was.w), y: Math.min(Math.max(0, was.y + dy), p.h - was.h) });
      let [l, t, r, b] = [was.x, was.y, was.x + was.w, was.y + was.h];
      if (edge.includes('w')) l = Math.min(Math.max(0, l + dx), r - least);
      if (edge.includes('e')) r = Math.max(Math.min(p.w, r + dx), l + least);
      if (edge.includes('n')) t = Math.min(Math.max(0, t + dy), b - least);
      if (edge.includes('s')) b = Math.max(Math.min(p.h, b + dy), t + least);
      if (shape) {
        // The shape is kept: the side that wasn't pulled follows, inside the picture.
        let w = edge === 'n' || edge === 's' ? (b - t) * shape : r - l;
        const [mostW, mostH] = [edge.includes('w') ? r : p.w - l, edge.includes('n') ? b : p.h - t];
        w = Math.min(w, mostW, mostH * shape);
        if (edge.includes('w')) l = r - w;
        else r = l + w;
        if (edge.includes('n')) t = b - w / shape;
        else b = t + w / shape;
      }
      setCut({ x: l, y: t, w: r - l, h: b - t });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const shaped = (by: number) => {
    setShape(by);
    if (!by || !p) return;
    const w = Math.min(p.w, p.h * by);
    setCut({ x: (p.w - w) / 2, y: (p.h - w / by) / 2, w, h: w / by });
  };

  const changed = how === 'crop' ? !!p && !!cut && (cut.w < p.w - 1 || cut.h < p.h - 1) : ink.length > 0 || !!words?.text.trim();
  const keep = async () => {
    if (!p || !cut || busy) return;
    if (!changed) return finish(null);
    setBusy(true);
    try {
      const over = words?.text.trim() ? [...ink, { id: newId(), kind: 'text', x: words.x, y: words.y, text: words.text.trimEnd(), size: Math.round(unit * (6 + thick * 3)), colour } as DrawElement] : ink;
      const { bytes, ext } = await made(p, cut, over);
      const rel = await window.nv.files.saveAttachment(madeName(name, how === 'crop' ? 'cropped' : 'marked', ext), bytes, note);
      await loadFiles();
      finish(writeLink(rel, note, { embed: true }));
    } catch (e) {
      setBusy(false);
      showError(e);
    }
  };
  const ink_ = useMemo(() => ink.map((el) => <g key={el.id} dangerouslySetInnerHTML={{ __html: elementSvg(el, 'light') }} />), [ink]);

  return (
    <Slip wide className="pic-slip" name={how === 'crop' ? 'Crop the picture' : 'Draw on the picture'} onClose={() => finish(null)}>
      <div
        className="pic-desk"
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || words) return;
          e.preventDefault();
          (e.shiftKey ? redo : undo)();
        }}
      >
        <header>
          <h2>{how === 'crop' ? 'Crop' : 'Draw or write on it'}</h2>
          {how === 'crop' ? (
            <div role="group" aria-label="Its shape">
              {SHAPES.map((s) => <Btn key={s.name} kind="quiet" aria-pressed={shape === s.by} onClick={() => shaped(s.by)}>{s.name}</Btn>)}
            </div>
          ) : (
            <div role="toolbar" aria-label="Tools">
              {HANDS.map((h) => (
                <button key={h.id} type="button" className="d-tool" title={h.name} aria-label={h.name} aria-pressed={hand === h.id} onClick={() => (keepWords(), setHand(h.id))}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={h.d} /></svg>
                </button>
              ))}
              <i />
              {DRAW_COLOURS.map((c) => <button key={c} type="button" className="pic-ink" title={COLOUR_WORDS[c]} aria-label={COLOUR_WORDS[c]} aria-pressed={colour === c} style={{ background: DRAW_PALETTE.light[c] }} onClick={() => setColour(c)} />)}
              <i />
              {WIDTHS.map((w) => <button key={w.n} type="button" className="d-tool pic-width" title={w.name} aria-label={w.name} aria-pressed={thick === w.n} onClick={() => setThick(w.n)}><b style={{ height: w.n + 1 }} /></button>)}
              <i />
              <Tool icon="undo" name="Undo" disabled={!past.current.length} onClick={undo} />
              <Tool icon="undo" className="pic-redo" name="Do it again" disabled={!undone.length} onClick={redo} />
            </div>
          )}
        </header>
        <div ref={stage} className="pic-stage">
          {!p && (wrong ? <p role="alert">{wrong}</p> : <Wait lines={4} name="Opening the picture" />)}
          {p && k > 0 && (
            <div style={{ width: p.w * k, height: p.h * k }}>
              <img src={p.img.src} alt="" draggable={false} />
              <svg viewBox={`0 0 ${p.w} ${p.h}`} data-hand={how === 'draw' ? hand : undefined} onPointerDown={how === 'draw' ? draw : undefined}>
                {ink_}
                {draft && <g dangerouslySetInnerHTML={{ __html: elementSvg(draft, 'light') }} />}
              </svg>
              {words && (
                <textarea
                  autoFocus
                  aria-label="Words on the picture"
                  rows={1}
                  value={words.text}
                  style={{ left: words.x * k, top: words.y * k, fontSize: Math.round(unit * (6 + thick * 3)) * k, color: DRAW_PALETTE.light[colour as keyof typeof DRAW_PALETTE.light] }}
                  onChange={(e) => setWords({ ...words, text: e.target.value })}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') e.preventDefault(), setWords(null);
                    else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) e.preventDefault(), keepWords();
                  }}
                />
              )}
              {how === 'crop' && cut && <div className="pic-dim"><i style={{ left: cut.x * k, top: cut.y * k, width: cut.w * k, height: cut.h * k }} /></div>}
              {how === 'crop' && cut && (
                <div className="pic-cut" style={{ left: cut.x * k, top: cut.y * k, width: cut.w * k, height: cut.h * k }} onPointerDown={(e) => pull(e, '')}>
                  {EDGES.map((d) => <i key={d} data-at={d} onPointerDown={(e) => pull(e, d)} />)}
                </div>
              )}
            </div>
          )}
        </div>
        <footer>
          <p>{how === 'crop' && cut && p ? `${Math.round(cut.w)} by ${Math.round(cut.h)}. ` : ''}The first picture stays as it is.</p>
          <Btn onClick={() => finish(null)}>Cancel</Btn>
          <Btn kind="main" disabled={!p || busy || !changed} onClick={() => void keep()}>{how === 'crop' ? 'Keep this part' : 'Keep it'}</Btn>
        </footer>
      </div>
    </Slip>
  );
}

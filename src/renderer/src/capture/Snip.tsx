// A picture of part of the screen: the screen as it was, dimmed, to drag over the part to keep. Enter keeps all of it,
// Escape goes back to the slip without one.

import { useEffect, useRef, useState, type MouseEvent } from 'react';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
const between = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

export function Snip() {
  const [image, setImage] = useState('');
  const [rect, setRect] = useState<Rect | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const done = useRef(false);
  const finish = (r: Rect | null) => {
    if (done.current) return;
    done.current = true;
    void window.nv.capture.snipDone(r);
  };
  useEffect(() => {
    document.documentElement.dataset.theme = 'dark';
    void window.nv.capture.snipImage().then((v) => setImage(v?.url ?? ''));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(null);
      else if (e.key === 'Enter') finish({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const at = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY });
  return (
    <div
      className="sl-snip"
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        from.current = at(e);
        setRect(null);
      }}
      onMouseMove={(e) => from.current && setRect(between(from.current, at(e)))}
      onMouseUp={(e) => {
        if (!from.current) return;
        const r = between(from.current, at(e));
        from.current = null;
        if (r.width >= 4 && r.height >= 4) finish(r);
        else setRect(null);
      }}
      onContextMenu={(e) => (e.preventDefault(), finish(null))}
    >
      {image && <img src={image} alt="" draggable={false} />}
      <div data-part={rect?.width ? '' : undefined} style={rect?.width ? { left: rect.x, top: rect.y, width: rect.width, height: rect.height } : undefined} />
      <p>Drag over what you want to keep. Enter keeps the whole screen, and Escape leaves it.</p>
    </div>
  );
}

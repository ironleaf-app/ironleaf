// Pages, drawn: small, to choose by sight, and at a size to read and point at.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { makePages, pageSvg, styleOf, type Made, type Page, type Recipe } from '../../../../../shared/press';
import { loadFaces } from '../../../lib/press-faces';
import type { From } from './from';

/** A style's letters, ready or not. Drawn before they are, a page would be drawn in others. */
export function useFaces(style: string): boolean {
  const [ready, setReady] = useState('');
  useEffect(() => {
    let live = true;
    void loadFaces(styleOf(style)).then(() => live && setReady(style));
    return () => void (live = false);
  }, [style]);
  return ready === style;
}

// One at a time, between other work, so a wall of pages never holds up a key or a scroll.
const waiting: (() => void)[] = [];
let busy = false;
const next = () => {
  const job = waiting.shift();
  if (!job) return void (busy = false);
  busy = true;
  setTimeout(() => (job(), next()), 0);
};
const queue = (job: () => void): (() => void) => {
  waiting.push(job);
  if (!busy) next();
  return () => {
    const i = waiting.indexOf(job);
    if (i >= 0) waiting.splice(i, 1);
  };
};

let ids = 0;
/** The first page or two of a design, small. Drawn when it comes near the window. */
export function Small({ from, recipe }: { from: From | null; recipe: Recipe }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [svg, setSvg] = useState<{ html: string[]; wide: boolean; w: number; h: number } | null>(null);
  const id = useMemo(() => `t${++ids}`, []);
  const faces = useFaces(recipe.style);
  useEffect(() => {
    const watch = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && (setNear(true), watch.disconnect()), { rootMargin: '400px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const key = JSON.stringify(recipe);
  useEffect(() => {
    if (!near || !faces || !from) return;
    return queue(() => {
      const m = makePages(from.story, recipe, from.extra);
      const p = m.pages[0];
      if (!p) return;
      const wide = p.w > p.h && m.pages.length > 1;
      // A wide page leaves room under it: what comes next stands there.
      setSvg({ html: m.pages.slice(0, wide ? Math.min(3, m.pages.length, Math.max(1, Math.floor((p.w * 1.16) / p.h))) : 1).map((x, i) => pageSvg(m, x, `${id}${i}`)), wide, w: p.w, h: p.h });
    });
  }, [near, faces, from, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={box} className="dn-drawn" data-wide={svg?.wide || undefined} data-lone={(svg && !svg.wide && svg.w > svg.h) || undefined} aria-hidden="true">
      {svg?.html.map((html, i) => <span key={i} className="dn-leaf" style={{ aspectRatio: `${svg.w} / ${svg.h}` }} dangerouslySetInnerHTML={{ __html: html }} />)}
    </span>
  );
}

/** The figures and tables on a page that can be shown another way, and where they stand. */
const spotsOn = (p: Page): { id: string; name: string; style: CSSProperties }[] =>
  p.ink.flatMap((i) => {
    const id = i.k === 'figure' ? i.spec.id : i.k === 'table' ? i.of : undefined;
    if (!id || (i.k !== 'figure' && i.k !== 'table')) return [];
    const pct = (v: number, of: number) => `${(v / of) * 100}%`;
    return [{ id, name: i.k === 'figure' ? i.alt.split('\n')[0].slice(0, 120) : 'This table', style: { left: pct(i.x, p.w), top: pct(i.y, p.h), width: pct(i.w, p.w), height: pct(i.h, p.h) } }];
  });

/** One page at a size to read. A figure on it is pressed to show it another way. */
export function Leaf({ made, at, onFigure }: { made: Made; at: number; onFigure?(id: string, e: MouseEvent<HTMLButtonElement>): void }) {
  const p = made.pages[at];
  const html = useMemo(() => pageSvg(made, p, `l${at}`), [made, p, at]);
  const spots = useMemo(() => (onFigure ? spotsOn(p) : []), [p, onFigure]);
  return (
    <div className="dn-page" style={{ aspectRatio: `${p.w} / ${p.h}`, '--ratio': p.w / p.h } as CSSProperties}>
      <div className="dn-leaf" role="img" aria-label={`Page ${at + 1}: ${p.name}`} dangerouslySetInnerHTML={{ __html: html }} />
      {spots.map((s, i) => <button key={`${s.id}${i}`} type="button" className="dn-spot" style={s.style} title="Show it another way" aria-label={`Show it another way: ${s.name}`} onClick={(e) => onFigure!(s.id, e)} />)}
    </div>
  );
}

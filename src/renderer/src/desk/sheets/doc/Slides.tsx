// PowerPoint slides as they are seen when they are shown: each whole, one under the other, with small ones down the side.

import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { Item, OfficePreview, Slide } from '../../../../../shared/office-preview';
import { markRanges, searchWords } from '../../../state/fileSearch';
import { None } from '../../kit/parts';
import { Leaves, useNear } from './Frame';
import { Count, dark, ParaView, Photo, Pics, PT, saidIn, TableView, usePics } from './words';

type Deck = Extract<OfficePreview, { kind: 'slides' }>;

const solid = (fill?: string) => (fill?.startsWith('#') ? fill : /#[0-9a-f]{6,8}/i.exec(fill ?? '')?.[0]);
const DASH = { solid: undefined, dashed: '5 3', dotted: '1 2', double: undefined } as const;

function Drawn({ i, id }: { i: Item; id: string }) {
  const { shape, edge, fill } = i;
  const flip = i.flipX || i.flipY ? `scale(${i.flipX ? -1 : 1}, ${i.flipY ? -1 : 1})` : undefined;
  if (shape?.kind === 'line' || shape?.kind === 'path') {
    const w = Math.max(0.01, i.w), h = Math.max(0.01, i.h);
    const box = shape.kind === 'path' ? [shape.w, shape.h] : [w, h];
    const ink = edge?.colour ?? 'none';
    const tip = (on: boolean, name: string) => (on ? `url(#${id}-${name})` : undefined);
    return (
      <svg className="rd-shape" viewBox={`0 0 ${box[0]} ${box[1]}`} preserveAspectRatio="none" style={{ transform: flip }} aria-hidden="true">
        {i.arrows && <defs>{['a', 'b'].map((n) => <marker key={n} id={`${id}-${n}`} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient={n === 'a' ? 'auto-start-reverse' : 'auto'}><path d="M0 0L6 3L0 6Z" fill={ink} /></marker>)}</defs>}
        <path d={shape.kind === 'path' ? shape.d : `M0 0L${w} ${h}`} fill={shape.kind === 'path' ? (solid(fill) ?? 'none') : 'none'} stroke={ink} strokeWidth={(edge?.w ?? 0) * PT} strokeDasharray={edge && DASH[edge.style] ? DASH[edge.style]!.split(' ').map((n) => Number(n) * Math.max(1, edge.w) * PT).join(' ') : undefined} vectorEffect="non-scaling-stroke" markerStart={tip(!!i.arrows?.[0], 'a')} markerEnd={tip(!!i.arrows?.[1], 'b')} />
      </svg>
    );
  }
  const r = shape?.kind === 'ellipse' ? '50%' : shape?.kind === 'round' ? (shape.only === 'top' ? `${shape.r * PT}px ${shape.r * PT}px 0 0` : shape.r * PT) : undefined;
  if (!fill && !edge && !i.pic) return null;
  return (
    <span className="rd-shape" style={{ background: fill, border: edge ? `${Math.max(0.75, edge.w * PT)}px ${edge.style} ${edge.colour}` : undefined, borderRadius: r, transform: flip, overflow: 'hidden' }}>
      {i.pic && <Photo pic={i.pic} w={i.w} h={i.h} alt={i.alt} crop={i.crop} fill />}
    </span>
  );
}

function Thing({ i, id }: { i: Item; id: string }) {
  const at: CSSProperties = { left: i.x * PT, top: i.y * PT, width: i.w * PT, height: i.h * PT, transform: i.turn ? `rotate(${i.turn}deg)` : undefined };
  if (i.table) return <div className="rd-thing" style={at}><TableView t={i.table} /></div>;
  if (i.said) return <div className="rd-thing rd-missing" style={at}><span>{i.said}</span></div>;
  const w = i.words;
  return (
    <div className="rd-thing" style={at}>
      <Drawn i={i} id={id} />
      {w && (
        <div className="rd-said" data-at={w.at} data-turned={w.turned} style={{ padding: w.pad.map((n) => `${n * PT}px`).join(' '), whiteSpace: w.wrap ? undefined : 'pre', alignItems: w.wrap ? undefined : { left: 'start', right: 'end', center: 'center', justify: 'start' }[w.paras[0]?.align ?? 'left'] }}>
          {w.paras.map((p, n) => <ParaView key={n} p={n ? p : { ...p, before: 0 }} slide />)}
        </div>
      )}
    </div>
  );
}

const Face = memo(function Face({ s, n, of, w, h, scale, small }: { s: Slide; n: number; of: number; w: number; h: number; scale: number; small?: boolean }) {
  const count = useMemo(() => ({ page: n + 1, pages: of }), [n, of]);
  return (
    <Count value={count}>
      <div className="rd-doc rd-slide" data-lint="quiet" style={{ width: w * PT, height: h * PT, transform: `scale(${scale})`, background: s.fill ?? '#ffffff', color: dark(s.fill) ? '#ffffff' : undefined }}>
        {s.pic && <span className="rd-shape"><Photo pic={s.pic} w={w} h={h} fill /></span>}
        {s.items.map((i, k) => <Thing key={k} i={i} id={`s${small ? 'r' : ''}${n}-${k}`} />)}
      </div>
    </Count>
  );
});

const SMALL = 148;
function Small({ deck, n, on, onGo }: { deck: Deck; n: number; on: boolean; onGo(): void }) {
  const box = useRef<HTMLButtonElement>(null);
  const near = useNear(box as unknown as React.RefObject<HTMLElement>, '400px 0px');
  useEffect(() => void (on && box.current?.scrollIntoView({ block: 'nearest' })), [on]);
  const scale = SMALL / (deck.w * PT);
  return (
    <button ref={box} type="button" aria-label={`Slide ${n + 1}`} aria-current={on || undefined} onClick={onGo}>
      <span className="rd-page" style={{ width: SMALL, height: Math.round(deck.h * PT * scale) }}>{near && <Face s={deck.slides[n]} n={n} of={deck.slides.length} w={deck.w} h={deck.h} scale={scale} small />}</span>
      <span aria-hidden="true">{n + 1}</span>
    </button>
  );
}

export function Slides({ id, deck, find }: { id: string; deck: Deck; find?: string }) {
  const pics = usePics(deck.pics);
  const of = useMemo(() => deck.slides.map(() => ({ w: deck.w * PT, h: deck.h * PT })), [deck]);
  const start = useMemo(() => {
    const words = searchWords(find ?? '');
    return words.length ? Math.max(0, deck.slides.findIndex((s) => s.items.some((i) => markRanges([...(i.words?.paras ?? []), ...(i.table ? [i.table] : [])].map(saidIn).join('\n'), words).length))) : 0;
  }, [deck, find]);
  if (!deck.slides.length) return <div className="d-fill d-page"><None title="There are no slides in it." /></div>;
  return (
    <Pics value={pics}>
      <Leaves
        id={id}
        of={of}
        whole
        what="Slide"
        start={start}
        find={find}
        draw={(i, k) => <Face s={deck.slides[i]} n={i} of={deck.slides.length} w={deck.w} h={deck.h} scale={k} />}
        under={(i) => deck.slides[i].notes && <div className="rd-under"><b>Notes</b>{deck.slides[i].notes.split('\n').filter((l) => l.trim()).map((l, n) => <p key={n}>{l}</p>)}</div>}
        rail={deck.slides.length > 1 ? (at, go) => <nav className="pl-pdf-rail d-scroll" aria-label="Its slides">{deck.slides.map((_, n) => <Small key={n} deck={deck} n={n} on={n === at} onGo={() => go(n)} />)}</nav> : undefined}
      />
    </Pics>
  );
}

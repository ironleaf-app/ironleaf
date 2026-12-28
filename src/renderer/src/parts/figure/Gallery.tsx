// Every kind of drawing there is, drawn, to choose one by sight. The one chosen goes into the note as its words.

import { useEffect, useMemo, useState } from 'react';
import { FIGURE_KINDS, FIGURE_SAMPLES, FIGURE_SHELVES, drawFigure, readFigure, toSvg, type FigureKind, type Skin } from '../../../../shared/figure';
import { Btn, Find, None, Slip } from '../../desk/kit/parts';
import { lettersHere, skinHere } from './live';

/** One kind, drawn small from its example. */
export function FigureChip({ kind, skin }: { kind: FigureKind; skin: Skin }) {
  const svg = useMemo(() => {
    const f = readFigure(FIGURE_SAMPLES[kind], kind);
    if (!f) return '';
    const { title: _title, ...of } = f;
    return toSvg(drawFigure(of, skin, 380), skin, { id: `g-${kind}`, width: '100%', height: '100%' });
  }, [kind, skin]);
  return <span className="x-fig-chip" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** The look's own style of drawing, once its letters are here. */
export function useSkin(): Skin | null {
  const [skin, setSkin] = useState<Skin | null>(null);
  useEffect(() => {
    let on = true;
    void lettersHere().then(() => on && setSkin(skinHere()));
    return () => void (on = false);
  }, []);
  return skin;
}

const WORDS: Partial<Record<FigureKind, string>> = {
  gantt: 'gantt plan programme', network: 'network diagram infrastructure cloud', raci: 'raci responsible', numbers: 'kpi metrics stats', tree: 'org chart hierarchy', target: 'bullet', gap: 'dumbbell', share: 'pie donut', tiles: 'treemap', small: 'sparklines', sankey: 'sankey flow', flow: 'process decision', spread: 'histogram', quadrant: 'effort impact 2x2', decision: 'weighted options',
};

export function FigureGallery({ done, onClose }: { done(kind: FigureKind): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const skin = useSkin();
  const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = FIGURE_KINDS.filter((k) => asked.every((w) => `${k.name} ${k.line} ${WORDS[k.id] ?? ''}`.toLowerCase().includes(w)));
  return (
    <Slip wide name="Add a drawing" onClose={onClose} className="x-fig-gallery">
      <div className="d-slip-in">
      <header>
        <h2>Add a drawing</h2>
        <Find value={query} onChange={setQuery} placeholder="Find a kind of drawing" autoFocus />
        <Btn kind="quiet" onClick={onClose}>Close</Btn>
      </header>
      <div className="x-fig-shelves">
        {FIGURE_SHELVES.map((s) => {
          const on = shown.filter((k) => k.shelf === s.id);
          return on.length ? (
            <section key={s.id} aria-label={s.name}>
              <h3>{s.name}</h3>
              <div className="x-fig-grid">
                {on.map((k) => (
                  <button key={k.id} type="button" className="x-fig-card" onClick={() => (onClose(), done(k.id))}>
                    {skin ? <FigureChip kind={k.id} skin={skin} /> : <span className="x-fig-chip" />}
                    <b>{k.name}</b>
                    <span>{k.line}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null;
        })}
        {!shown.length && <None title="No drawing of that name" act={<Btn onClick={() => setQuery('')}>Show them all</Btn>} />}
      </div>
      <p className="x-fig-hint">It goes in as a small table you can change. A table you already have can be shown as a drawing from its own menu.</p>
      </div>
    </Slip>
  );
}

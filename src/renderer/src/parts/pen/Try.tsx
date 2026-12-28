// The pen to try: four lines on ruled paper, to draw on with whatever is in the hand. Nothing of it is kept.

import { useEffect, useRef } from 'react';
import { Icon } from '../../components/Icon';
import { Tray } from './Bar';
import { DrawnPage } from './drawnPage';
import { ruleSheet, sizeRules } from './drawnRules';
import { Easel } from './easel';
import { Ink } from './ink';
import { drawingOf, penNow, putPenAway, takePen, usePen } from './pen';

const TAB = 'pen-to-try';
const LINES = ['Sunday lunch at ours, one o’clock.', 'Eight people and two loaves.', 'Grandad needs the side gate, not the steps.', 'Ask Priya for the folding chairs.'];

export function PenTry() {
  const page = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const out = usePen().out === TAB;
  const d = drawingOf(TAB);
  useEffect(() => {
    const [sheet, body] = [page.current!, words.current!];
    const text = LINES.join('\n');
    const ink = new Ink('');
    ink.text = text;
    const drawn = new DrawnPage(sheet, sheet, () => text);
    const rule = () => {
      sizeRules(body, 'ruled');
      ruleSheet(sheet, body, 'ruled', null);
    };
    rule();
    const easel = new Easel({ page: drawn, ink, tab: TAB, measure: (read, write) => (read(), write()), show: async () => undefined, back: () => undefined, canDraw: () => true });
    const size = new ResizeObserver(() => {
      rule();
      easel.refresh();
    });
    size.observe(sheet);
    return () => {
      size.disconnect();
      easel.destroy();
      if (penNow().out === TAB) putPenAway();
    };
  }, []);
  return (
    <div className="x-pen-try" onPointerEnter={() => out || takePen(TAB, 'pen')}>
      <div className="x-pen-bar" role="toolbar" aria-label="The pen">
        <div className="n-tool-group"><Tray /></div>
        <div className="n-tool-group">
          <button type="button" className="n-tool" title="Undo" aria-label="Undo" disabled={!d?.canUndo} onClick={() => d?.undo()}><Icon name="undo" size={17} /></button>
          <button type="button" className="n-tool" data-wide disabled={!d?.any} onClick={() => d?.play()}><Icon name={d?.playing ? 'stop' : 'play'} size={17} />{d?.playing ? 'Stop' : 'Play'}</button>
        </div>
        <p className="x-pen-hint">Draw a ring round a word, and hold still.</p>
      </div>
      <div ref={page} className="x-pen-try-page" data-tint="cream">
        <div ref={words} className="markdown reading-body">
          {LINES.map((l, i) => <p key={i} data-line={i}>{l}</p>)}
        </div>
      </div>
    </div>
  );
}

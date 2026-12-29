// One part of the page as a card: what it says as it reads, and everything that can be done with it. It is moved by
// dragging it, or with Alt and the arrows.

import { useEffect, useRef, useState } from 'react';
import { holds, partLines, piecesOf, turnsOf, type Part, type PieceKind, type Shape } from '../../../../../shared/mould';
import { figureKind, isFigureKind } from '../../../../../shared/figure';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { Btn, Pick, Tool, Word } from '../../kit/parts';
import { linesSaid } from '../../words';
import { Marked } from '../../work/Marked';

/** What a part is called, read: its marks show only while it is being changed. */
const plainName = (s: string): string => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/`+|\*\*|==/g, '');

const KIND: Record<PieceKind, string> = { words: 'Words', bullets: 'A list', tasks: 'Things to do', steps: 'Steps', table: 'A table', drawing: 'A drawing', code: 'Code', box: 'A box', columns: 'Columns', picture: 'A picture' };
/** What a part is, by the thing in it that matters most. */
export function kindOfPart(body: readonly string[]): string {
  const pieces = piecesOf(body);
  const main = pieces.find((p) => p.kind !== 'words') ?? pieces[0];
  if (!main) return 'Empty';
  const drawn = main.kind === 'drawing' ? /figure\s+([\w-]+)/i.exec(body[main.from])?.[1] : undefined;
  return drawn && isFigureKind(drawn) ? figureKind(drawn).name : KIND[main.kind];
}

/** The shapes it can take, as a menu. */
export function shapes(body: readonly string[], onTurn: (to: Shape) => void): MenuItem[] {
  const all = turnsOf(body);
  const drawn = all.filter((t) => t.to.startsWith('drawing:'));
  const item = (t: (typeof all)[number]): MenuItem => ({ label: t.name, run: () => onTurn(t.to) });
  const plain = all.filter((t) => !t.to.startsWith('drawing:')).map(item);
  return [
    ...(plain.length ? [{ heading: 'Turn it into' }, ...plain] : []),
    ...(drawn.length ? [{ heading: 'Draw it as' }, ...drawn.map(item)] : []),
    ...(all.length ? [] : [{ heading: 'It has no other shape' }]),
  ];
}

export interface CardProps {
  part: Part;
  n: number;
  path: string;
  /** What stands before the first heading: it stays where it is. */
  top?: boolean;
  fresh?: boolean;
  lines: boolean;
  held: boolean;
  over?: 'before' | 'after';
  menu(): MenuItem[];
  onTurn(to: Shape): void;
  onName(title: string): void;
  onWrite(text: string): void;
  onLift(e: React.DragEvent): void;
  onOver(e: React.DragEvent<HTMLElement>): void;
  onStep(by: 1 | -1): void;
}

export function Card({ part, n, path, top, fresh, lines, held, over, menu, onTurn, onName, onWrite, onLift, onOver, onStep }: CardProps) {
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(false);
  const [name, setName] = useState(part.title);
  const [typing, setTyping] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  useEffect(() => setName(part.title), [part.title]);
  useEffect(() => {
    const el = body.current;
    if (!el || all) return;
    const look = () => setMore(el.scrollHeight > el.clientHeight + 6);
    const watch = new ResizeObserver(look);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [all, lines, words, part.body]);
  useEffect(() => void (fresh && card.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })), [fresh]);
  const text = part.body.join('\n').trim();
  const said = top ? 'Before the first heading' : plainName(part.title);
  const write = () => setWords(text);
  return (
    <article
      ref={card}
      className="ar-card"
      aria-label={said}
      data-all={all || words !== null || undefined}
      data-held={held || undefined}
      data-over={over}
      data-fresh={fresh || undefined}
      data-top={top || undefined}
      onDragOver={onOver}
      onKeyDown={(e) => {
        if (!e.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) || top) return;
        e.preventDefault();
        e.stopPropagation();
        onStep(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1);
      }}
    >
      <header draggable={!top && words === null} onDragStart={onLift} title={top ? undefined : 'Drag it to another place'}>
        <span className="ar-n">{top ? '' : n}</span>
        {top ? <b className="ar-name">{said}</b> : (
          <textarea
            className="ar-name"
            rows={1}
            aria-label={`What part ${n} is called`}
            value={typing ? name : plainName(name)}
            onFocus={() => setTyping(true)}
            spellCheck
            onChange={(e) => setName(e.target.value.replace(/\n/g, ' '))}
            onBlur={() => (setTyping(false), name.trim() ? name !== part.title && onName(name) : setName(part.title))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') e.preventDefault();
              if (e.key === 'Enter' || e.key === 'Escape') {
                if (e.key === 'Escape') setName(part.title);
                e.currentTarget.blur();
              }
            }}
          />
        )}
        {lines && <span className="ar-holds">{holds(part.body)}</span>}
        <Pick name="Turn it into something else" menu={() => shapes(part.body, onTurn)}>{kindOfPart(part.body)}</Pick>
        <Tool icon="more" name={`More for ${said}`} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [{ label: 'Change its words', icon: 'pencil', run: write }, ...menu()])} />
      </header>
      {words !== null ? (
        <form className="ar-write" onSubmit={(e) => (e.preventDefault(), words !== text && onWrite(words), setWords(null))}>
          <textarea className="d-box" value={words} autoFocus aria-label={`The words of ${said}`} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setWords(null); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit(); }} />
          <p><Btn type="submit" kind="main">Done</Btn><Btn onClick={() => setWords(null)}>Leave it as it was</Btn></p>
        </form>
      ) : !lines && (
        <>
          <div ref={body} className="ar-body" data-more={(more && !all) || undefined} onDoubleClick={write}>
            {text ? <Marked text={linesSaid(text)} from={path} piece /> : <p className="d-said">Nothing in it yet. <Word onClick={write}>Write something</Word></p>}
          </div>
          {(more || all) && <button type="button" className="ar-more" onClick={() => setAll((v) => !v)}>{all ? 'Show less of it' : `See all of it: ${holds(part.body)}`}</button>}
        </>
      )}
    </article>
  );
}

/** The words of a part, for carrying it somewhere else. */
export const wordsOfPart = (p: Part): string => partLines(p).join('\n').trim();

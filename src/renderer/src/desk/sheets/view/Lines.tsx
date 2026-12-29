// Things as lines of a list, or as cards with their picture on top.

import { passage } from '../../../../../shared/words';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openMenu } from '../../../components/Menu';
import { Part, Row, Rows } from '../../kit/parts';
import { bared } from '../../kit/words';
import type { Book, Group } from './book';
import { ontoAny, useDrop } from './drag';
import { walkCards } from './walk';

const STEP = 80;

/** More of a long list as its end comes near. */
export function useStep(total: number): [number, ReactNode] {
  const [n, setN] = useState(STEP);
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = foot.current;
    if (!el) return;
    const watch = new IntersectionObserver((e) => e[0].isIntersecting && setN((x) => x + STEP), { rootMargin: '700px', scrollMargin: '700px' } as IntersectionObserverInit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [total > n]);
  return [n, total > n ? <div ref={foot} style={{ height: 1 }} /> : null];
}

function InParts<T>({ book, groups, children }: { book: Book<T>; groups: Group<T>[]; children(rows: T[], label: string): ReactNode }) {
  const [n, foot] = useStep(groups.reduce((s, g) => s + (g.folded ? 0 : g.rows.length), 0));
  const byId = useMemo(() => new Map(groups.flatMap((g) => g.rows.map((t) => [book.id(t), t] as const))), [groups, book]);
  let left = n;
  return (
    <div {...ontoAny(book, (id) => byId.get(id))}>
      {groups.map((g) => {
        const rows = g.folded ? [] : g.rows.slice(0, Math.max(0, left));
        left -= rows.length;
        if (!g.fold) return <div key={g.key}>{children(rows, 'All')}</div>;
        return <GroupPart key={g.key} book={book} g={g}>{!g.folded && rows.length > 0 && children(rows, typeof g.label === 'string' ? g.label : g.key)}</GroupPart>;
      })}
      {foot}
    </div>
  );
}

function GroupPart<T>({ book, g, children }: { book: Book<T>; g: Group<T>; children: ReactNode }) {
  const drop = useDrop(() => {
    const held = book.held();
    return held && g.take ? g.take(held) : null;
  });
  return (
    <div className="rc-part" data-over={drop.over || undefined} {...drop.props}>
      <Part name={<button type="button" className="rc-fold" aria-expanded={!g.folded} onClick={g.fold}>{g.label}</button>} count={g.rows.length}>{children}</Part>
    </div>
  );
}

export function List<T>({ book, groups, cols, extra }: { book: Book<T>; groups: Group<T>[]; cols: string[]; extra?(t: T): ReactNode }) {
  // The first long column reads under the name, the first day stands at the end of the line, the rest are its facts.
  const say = cols.find((c) => book.kind(c) === 'long');
  const when = cols.find((c) => book.kind(c) === 'date');
  const facts = cols.filter((c) => c !== say && c !== when);
  return (
    <InParts book={book} groups={groups}>
      {(rows, label) => (
        <Rows name={label}>
          {rows.map((t) => {
            const has = facts.map((c) => ({ c, v: book.draw(t, c, true) })).filter((x) => x.v !== null);
            return (
              <Row
                key={book.id(t)}
                data={{ 'data-id': book.id(t) }}
                name={book.name(t)}
                say={(say && book.draw(t, say, true)) || undefined}
                facts={has.length ? has.map(({ c, v }) => <span key={c} title={book.label(c)}>{v}</span>) : undefined}
                aside={extra?.(t) ?? (when ? book.draw(t, when, true) : null)}
                tick={book.lead?.(t)}
                done={book.done(t)}
                onOpen={(e) => book.open(t, e)}
                onNear={book.near && (() => book.near!(t))}
                drag={(e) => book.lift(e, t)}
                menu={() => book.menu(t)}
              />
            );
          })}
        </Rows>
      )}
    </InParts>
  );
}

/** Cards, like the entries of a catalogue: the picture when the view has one, the name, then each value by its label. */
export function Cards<T>({ book, groups, cols, cover, big }: { book: Book<T>; groups: Group<T>[]; cols: string[]; cover?(t: T): ReactNode; big?: boolean }) {
  return (
    <InParts book={book} groups={groups}>
      {(rows, label) => (
        <ul className="rc-cards" aria-label={label} data-big={big || undefined} onKeyDown={walkCards}>
          {rows.map((t) => {
            const has = cols.map((c) => ({ c, v: book.draw(t, c, true) })).filter((x) => x.v !== null);
            return (
              <li key={book.id(t)} className="rc-card" data-id={book.id(t)} data-done={book.done(t) || undefined} draggable onDragStart={(e) => book.lift(e, t)} onPointerEnter={() => book.near?.(t)} onContextMenu={(e) => (e.preventDefault(), openMenu(e, book.menu(t)))}>
                {cover?.(t)}
                <span className="rc-name">
                  {book.lead?.(t)}
                  <button type="button" className="rc-open" onClick={(e) => book.open(t, e)} onAuxClick={(e) => e.button === 1 && book.open(t, e)} onKeyDown={(e) => e.key === 'Delete' && book.owns(t) && book.bin([t])}>{bared(book.name(t))}</button>
                </span>
                {has.length > 0 && (
                  <dl>
                    {has.map(({ c, v }) => (
                      <div key={c}>
                        <dt>{book.label(c)}</dt>
                        <dd title={book.kind(c) === 'long' ? book.words(t, c) : undefined}>{typeof v === 'string' ? passage(v, 160) : v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </InParts>
  );
}

// Two notes, one argument: laid side by side with only what differs showing. The lines both say are folded away; where they
// differ, one press puts the one that is right into the other.

import { Fragment, useMemo, useState } from 'react';
import { beside, lineAt, putIn, thisOne, type BesideLine, type BesideRow, type Bit } from '../../../../shared/meets/beside';
import { isoOf } from '../../../../shared/hub';
import { plural } from '../../../../shared/words';
import { askBeside, openBeside, pairOf } from '../../parts/meets/beside';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { useReading } from '../kit/reading';
import { Btn, None, SheetPage, Wait, Word } from '../kit/parts';
import { plainDay } from '../../../../shared/hub';
import { today } from '../../parts/days/known';
import type { SheetProps } from '../sheet';
import { put } from './meeting/note';
import { bare } from './meeting/say';

export function BesideSheet({ tab }: SheetProps) {
  const pair = pairOf(tab);
  return pair ? <Two key={tab.path} tab={tab} a={pair[0]} b={pair[1]} /> : (
    <SheetPage tab={tab} room="narrow" title="Two notes, side by side">
      <None title="Which two?" act={<Btn kind="main" onClick={() => void askBeside(undefined, 'current')}>Choose two notes</Btn>}>What they both say folds away, and only what differs is left to look at.</None>
    </SheetPage>
  );
}

/** Only the words that differ are marked, not the space after them. */
const Says = ({ bits, head }: { bits: readonly Bit[]; head?: boolean }) => <p data-head={head || undefined}>{bits.map((b, i) => <Fragment key={i}>{b.off && b.words.trim() ? <>{/^\s*/.exec(b.words)![0]}<mark>{b.words.trim()}</mark>{/\s*$/.exec(b.words)![0]}</> : b.words}</Fragment>)}</p>;

function Two({ tab, a, b }: { tab: TabState; a: string; b: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const metas = useApp((s) => s.byPath);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [ma, mb] = [metas.get(a), metas.get(b)];
  const texts = useReading(`${a}\n${b}`, [revision], async () => {
    const read = (p: string) => docs.readThrough(p).catch(() => null);
    return Promise.all([read(a), read(b)]);
  }, 300);
  const [ta, tb] = texts ?? [null, null];
  const got = useMemo(() => (ta === null || tb === null ? null : beside({ path: a, text: ta, day: isoOf(ma?.mtime ?? Date.now()) }, { path: b, text: tb, day: isoOf(mb?.mtime ?? Date.now()) })), [ta, tb]); // eslint-disable-line react-hooks/exhaustive-deps
  // Two of one name are told apart by their day.
  const plain = [a, b].map((p) => bare(A.titleOf(p)));
  const names = [ma, mb].map((m, i) => (plain[0] === plain[1] && m ? `${plain[i]}, ${plainDay(/\d{4}-\d{2}-\d{2}/.exec(m.path.split('/').pop()!)?.[0] ?? isoOf(m.mtime), today())}` : plain[i]));
  const flip = (key: string) => setOpen((was) => { const next = new Set(was); if (!next.delete(key)) next.add(key); return next; });

  if (!texts) return <SheetPage tab={tab} room="wide" title="Side by side"><Wait lines={6} /></SheetPage>;
  if (!got) return <SheetPage tab={tab} room="narrow" title="Side by side"><None title={`“${names[ta === null ? 0 : 1]}” isn’t there any more`} act={<Btn onClick={() => void askBeside(ta === null ? (tb === null ? undefined : b) : a, 'current')}>Choose another</Btn>}>It may have been moved or renamed since these two were laid out.</None></SheetPage>;

  const write = async (path: string, make: (text: string) => string | null, words: string) => {
    try {
      const text = await docs.readThrough(path);
      const next = make(text);
      if (next === null) return void toast('That line has changed since, so it was left as it is.');
      await put(path, next, words);
    } catch (e) {
      showError(e);
    }
  };
  const into = (side: 'a' | 'b') => (side === 'a' ? b : a);
  const other = (side: 'a' | 'b') => names[side === 'a' ? 1 : 0];
  const choose = (row: Extract<BesideRow, { kind: 'other' }>, side: 'a' | 'b') => void write(into(side), (t) => thisOne(row, side, t), `“${other(side)}” says so too now.`);
  const add = (row: Extract<BesideRow, { kind: 'only' }>) => void write(into(row.side), (t) => putIn(row, t, row.after < 0 ? null : lineAt(row.side === 'a' ? tb! : ta!, row.after)), `Put in “${other(row.side)}”.`);
  const go = (side: 'a' | 'b', l: BesideLine) => <button type="button" className="x-two-go" title={`Open “${names[side === 'a' ? 0 : 1]}” at this line`} onClick={(e) => A.openAtLine(side === 'a' ? a : b, l.line, A.whereOf(e))}>Open it here</button>;

  const shown = got.alike ? got.rows : got.rows.filter((r) => r.kind !== 'only');
  const said = [got.other ? `${plural(got.other, 'thing')} said two ways` : 'Nothing said two ways', got.same && `${plural(got.same, 'line')} the same`, !got.alike && got.onlyA + got.onlyB > 0 && 'the rest about other things'].filter(Boolean);
  const only = (side: 'a' | 'b') => got.rows.filter((r): r is Extract<BesideRow, { kind: 'only' }> => r.kind === 'only' && r.side === side);
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="x-two"
      title="Side by side"
      lede={`${said.join(', ')}.`}
      menu={() => [{ label: 'The other way round', icon: 'refresh', run: () => openBeside(b, a, 'current') }, { label: `Another beside “${names[0]}”`, icon: 'file', run: () => void askBeside(a, 'current') }]}
    >
      <div className="x-two-names">
        {(['a', 'b'] as const).map((side, i) => <h2 key={side}><Word plain className="x-two-name" onClick={(e) => A.openPath(side === 'a' ? a : b, { where: A.whereOf(e) })}>{names[i]}</Word></h2>)}
      </div>
      {!got.other && !got.onlyA && !got.onlyB && <None title="They say the same">Every line of one is in the other.</None>}
      <div className="x-two-rows">
        {shown.map((r, n) => {
          if (r.kind === 'same') {
            const key = `same${r.lines[0][0].line}`;
            const on = open.has(key);
            return (
              <Fragment key={key}>
                <button type="button" className="x-two-same" aria-expanded={on} onClick={() => flip(key)}>{on ? 'Fold these away' : `${plural(r.lines.length, 'line')} the same`}</button>
                {on && r.lines.map(([x, y]) => <div key={x.line} className="x-two-row" data-same><div><Says bits={[{ words: x.words, off: false }]} head={x.head} /></div><div><Says bits={[{ words: y.words, off: false }]} head={y.head} /></div></div>)}
              </Fragment>
            );
          }
          if (r.kind === 'other')
            return (
              <div key={r.key} className="x-two-row" role="group" aria-label={`Said two ways, ${n + 1}`}>
                {(['a', 'b'] as const).map((side) => (
                  <div key={side}>
                    <Says bits={side === 'a' ? r.saysA : r.saysB} head={r[side].head} />
                    <span className="x-two-acts">{canEdit && <Btn title={`Written into “${other(side)}” in place of what it says`} onClick={() => choose(r, side)}>This one</Btn>}{go(side, r[side])}</span>
                  </div>
                ))}
              </div>
            );
          return (
            <div key={r.key} className="x-two-row" data-only={r.side} role="group" aria-label={`Only in “${names[r.side === 'a' ? 0 : 1]}”`}>
              <div>
                <Says bits={[{ words: r.line.words, off: false }]} head={r.line.head} />
                <span className="x-two-acts">{canEdit && <Btn title={`Written into “${other(r.side)}” as well`} onClick={() => add(r)}>Put it in the other</Btn>}{go(r.side, r.line)}</span>
              </div>
              <div><p className="x-two-none">Not said here</p></div>
            </div>
          );
        })}
      </div>
      {!got.alike && got.onlyA + got.onlyB > 0 && (
        <div className="x-two-row x-two-rest">
          {(['a', 'b'] as const).map((side) => {
            const of = only(side);
            const on = open.has(`only${side}`);
            return (
              <div key={side}>
                {of.length > 0 && <button type="button" className="x-two-same" aria-expanded={on} onClick={() => flip(`only${side}`)}>{on ? 'Fold these away' : `${plural(of.length, 'line')} only here`}</button>}
                {on && of.map((r) => <Says key={r.key} bits={[{ words: r.line.words, off: false }]} head={r.line.head} />)}
              </div>
            );
          })}
        </div>
      )}
    </SheetPage>
  );
}

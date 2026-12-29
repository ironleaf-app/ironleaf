// Something brought in, taken apart: what it asks, the days in it, the amounts, and whoever's number it brings. Each says
// where it will go, as "Empty your head" does, and nothing is written until it is put away. Then all of it is, with one Undo.

import { useEffect, useMemo, useState } from 'react';
import { holds, type Piece, type PieceIs } from '../../../../shared/heap/apart';
import { keptText } from '../../../../shared/heap/mail';
import type { HeadItem, HeadSaid } from '../../../../shared/head';
import { plural } from '../../../../shared/words';
import { Btn, Part, Slip, Tick } from '../../desk/kit/parts';
import { Goes, NO_HOMES } from '../../desk/sheets/head/Goes';
import { useKnown } from '../../desk/sheets/head/known';
import { showError, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import type { HeapWords } from './open';
import { putAway } from './put';
import { readHeap } from './read';

const PARTS: readonly { is: PieceIs; name: string }[] = [{ is: 'ask', name: 'To do' }, { is: 'day', name: 'Days to come' }, { is: 'amount', name: 'Amounts' }, { is: 'who', name: 'Numbers and addresses' }];

const same = (a: string, b: string): boolean => a.replace(/[\s.]+$/, '') === b.replace(/[\s.]+$/, '');
/** A piece with what somebody said it is laid over it. */
export function withSaid(i: HeadItem, said: HeadSaid): HeadItem {
  const { due, time, project, person, ...rest } = i;
  const of = <T,>(now: T | null | undefined, was: T | undefined) => (now === null ? undefined : now ?? was);
  const next = { due: of(said.due, due), time: of(said.time, time), project: of(said.project, project), person: of(said.person, person) };
  return { ...rest, kind: said.kind ?? i.kind, ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) } as HeadItem;
}

export function ApartSlip({ with: given, onClose }: SlipOf) {
  const heap = given as HeapWords;
  const canEdit = useApp((s) => s.canEdit);
  const known = useKnown();
  const { text } = heap;
  // Read once: what is changed here is laid over it, whatever comes into the notes meanwhile.
  const apart = useMemo(() => readHeap(text, heap.path), [text, heap.path]);
  const [pieces, setPieces] = useState<Piece[]>(apart.pieces);
  const [homes, setHomes] = useState(NO_HOMES);
  const [whole, setWhole] = useState(!heap.path);
  const [busy, setBusy] = useState(false);
  useEffect(() => void window.nv.head.homes().then(setHomes, () => undefined), []);
  const set = (id: number, to: Partial<Piece>) => setPieces((l) => l.map((p) => (p.id === id ? { ...p, ...to } : p)));
  const on = pieces.filter((p) => p.on && p.item.words.trim());
  const base = heap.path?.split('/').pop()!.replace(/\.md$/i, '');
  const title = heap.name ?? (apart.subject || (apart.from ? `From ${apart.from}` : 'Pasted words'));

  const away = async () => {
    setBusy(true);
    try {
      await putAway(on.map(({ item, is, said }): HeadItem => ({ ...item, ...((base || whole) && { from: { title: base ?? title, ...(is === 'ask' && said !== item.words && { quote: said }) } }) })), whole ? { title, text: `${heap.picture ? `![[${heap.picture}]]\n\n` : ''}${keptText(text, apart)}` } : undefined);
      onClose();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  };

  return (
    <Slip wide name="Take it apart" className="gf-apart" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{holds(apart) ? holds(apart).replace(/\.$/, '') : 'Nothing in it to put away'}</h2>
        <p className="d-slip-say">{pieces.length ? 'Each says where it will go. Change anything that isn’t right, and take the tick off what you don’t want.' : 'It asks nothing of you, and holds no days to come and no amounts.'}</p>
        {PARTS.map(({ is, name }) => {
          const of = pieces.filter((p) => p.is === is);
          return of.length > 0 && (
            <Part key={is} name={name} count={of.length > 1 ? of.length : undefined}>
              <ul className="gf-pieces" aria-label={name}>
                {of.map((p) => (
                  <li key={p.id} data-off={!p.on || undefined}>
                    <Tick on={p.on} name={`Put away “${p.item.words}”`} onChange={(next) => set(p.id, { on: next })} />
                    <div>
                      <textarea rows={1} value={p.item.words} aria-label="What it says" spellCheck={false} onChange={(e) => set(p.id, { item: { ...p.item, words: e.target.value.replace(/\n/g, ' ') } })} />
                      {p.is !== 'who' && !same(p.said, p.item.words) && <q>{p.said}</q>}
                      <div className="hd-goes">
                        {p.item.card ? <span>A page of their own, in People</span> : <Goes of={p.item} known={known} homes={homes} say={(said) => set(p.id, { item: withSaid(p.item, said), on: true })} />}
                        {p.item.owner && <span>{p.item.owner} has it</span>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Part>
          );
        })}
        {!heap.path && <label className="sl-tick"><Tick on={whole} name="Keep all of it as a note too" onChange={setWhole} /><span>Keep all of it too, as a note in your Inbox</span></label>}
        <div className="d-slip-acts">
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={busy || !canEdit || !(on.length || whole)} onClick={() => void away()}>{on.length ? `Put ${on.length === 1 ? 'it' : `${plural(on.length, 'thing')}`} away` : whole ? 'Keep it as a note' : 'Put it away'}</Btn>
        </div>
      </div>
    </Slip>
  );
}

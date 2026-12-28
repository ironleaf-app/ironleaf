// What is left to do before leaving: what isn't booked or paid, passports, and the packing list in the trip's own note.

import { useEffect, useState } from 'react';
import type { Trip } from '../../../../../../shared/travel';
import * as A from '../../../../state/actions';
import { docs } from '../../../../state/docs';
import { showError, useApp } from '../../../../state/store';
import { Part, Tick } from '../../../kit/parts';
import { Ledger } from '../ledger';
import type { Kind } from '../narrow';
import { LineBox, money } from '../ph';
import { packAdded, type PackLine, packLines, packTicked, packWithout } from './packing';
import { changeBooking, setBooking, toBook, toPay, type TravelView } from './trips';

/** The packing list, read from the note and written back to it one line at a time. */
export function usePacking(path: string): { lines: PackLine[]; ready: boolean; write(change: (text: string) => string): Promise<boolean> } {
  const revision = useApp((s) => s.revision);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void window.nv.notes.read(path).then((t) => live && setNote(t), () => undefined);
    return () => void (live = false);
  }, [path, revision]);
  const write = async (change: (text: string) => string): Promise<boolean> => {
    try {
      await docs.flush(path);
      const next = change(await window.nv.notes.read(path));
      await window.nv.notes.write(path, next);
      setNote(next);
      return true;
    } catch (e) {
      showError(e);
      return false;
    }
  };
  return { lines: packLines(note ?? ''), ready: note !== null, write };
}
type Packing = ReturnType<typeof usePacking>;

export interface ToDo {
  key: string;
  kind: 'book' | 'pay' | 'pack' | 'passport';
  words: string;
  why?: string;
  cost?: number | null;
  done?: boolean;
  tick?(on: boolean): void;
  open?(e: React.MouseEvent): void;
  out?(): void;
}
/** All there is to do for a trip, the passports first and the packing last. */
export function toDoFor(x: Trip, pack: Packing): ToDo[] {
  return [
    ...x.passports.filter((p) => !p.ok).map((p): ToDo => ({ key: p.path, kind: 'passport', words: p.todo, why: p.why, open: (e) => A.openPath(p.path, { where: A.whereOf(e) }) })),
    ...x.bookings
      .filter((b) => toBook(b) || toPay(b))
      .map((b): ToDo => ({ key: `b${b.row}`, kind: toBook(b) ? 'book' : 'pay', words: `${toBook(b) ? 'Book' : 'Pay for'} “${b.what || b.kind}”`, cost: b.cost, tick: () => void setBooking(b, 'is_paid', 'Yes'), open: () => changeBooking(b) })),
    ...pack.lines.map((l): ToDo => ({ key: `p${l.at}`, kind: 'pack', words: l.text, done: l.done, tick: (on) => void pack.write((t) => packTicked(t, l, on)), out: () => void pack.write((t) => packWithout(t, l)) })),
  ];
}
export const TO_DO: readonly Kind<ToDo>[] = [
  { id: 'passport', label: 'passports to renew', one: 'passport to renew', tone: 'late', is: (x) => x.kind === 'passport' },
  { id: 'book', label: 'to book', tone: 'soon', is: (x) => x.kind === 'book' },
  { id: 'pay', label: 'to pay', is: (x) => x.kind === 'pay' },
  { id: 'pack', label: 'to pack or do', is: (x) => x.kind === 'pack' && !x.done },
];

export function Before({ m, x, pack, of, narrowed }: { m: TravelView; x: Trip; pack: Packing; of: ToDo[]; narrowed: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const packed = pack.lines.filter((l) => l.done).length;
  return (
    <Part name="Before you go" count={of.filter((t) => !t.done).length || undefined} acts={packed > 0 && !narrowed && <span className="d-count">{packed} done</span>}>
      {of.length > 0 && (
        <Ledger
          name={`Before ${x.name}`}
          first="What to do"
          of={of}
          id={(t) => t.key}
          title={(t) => t.words}
          say={(t) => t.why}
          short
          done={(t) => !!t.done}
          tick={(t) => (t.tick ? <Tick on={!!t.done} name={t.words} disabled={!canEdit} onChange={(on) => t.tick!(on)} /> : undefined)}
          open={canEdit ? (t, e) => t.open?.(e) : undefined}
          menu={(t) => [
            ...(t.open ? [{ label: t.kind === 'passport' ? 'Open it' : 'Change it', icon: 'pencil' as const, disabled: !canEdit, run: () => t.open!({} as React.MouseEvent) }] : []),
            ...(t.out ? [{ label: 'Take it out', icon: 'close' as const, disabled: !canEdit, run: t.out }] : []),
          ]}
          cols={of.some((t) => t.cost) ? [{ name: 'Costs', n: true, by: (t) => t.cost, cell: (t) => (t.cost ? money(t.cost, m.currency) : '') }] : []}
        />
      )}
      {x.passports.length > 0 && x.passports.every((p) => p.ok) && <p className="d-said">Every passport is in date for this trip.</p>}
      {canEdit && pack.ready && <LineBox name="Add something to pack or do" save={(v) => pack.write((t) => packAdded(t, v))} />}
    </Part>
  );
}

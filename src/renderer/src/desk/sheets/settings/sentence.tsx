// A sentence whose words are changed where they stand: every word with a line under it is yours to choose. Rules and the
// buttons in a note are both put together this way.

import * as A from '../../../state/actions';
import { Box } from './parts';

export interface Slot {
  at: string;
  hint: string;
  /** What to ask for while it is empty; without it, it may stay empty. */
  needs?: string;
  from?: 'folders' | 'notes' | 'templates' | 'channels' | 'days' | 'props' | 'commands';
  /** One of these, and no other. */
  choose?: readonly [string, string][];
  /** How one that isn't among them reads. */
  other?(value: string): string;
  /** A time of day. */
  time?: boolean;
  /** Left out of the sentence until it is wanted. */
  only?(d: Record<string, unknown>): boolean;
  /** Words with things filled in as it runs. */
  fill?: boolean;
}
export type Piece = string | Slot;

/** What can be offered: a list of names, or what is written with the name it goes by. */
export type Lists = Partial<Record<NonNullable<Slot['from']>, readonly (string | [string, string])[]>>;
const both = (of: string | [string, string]): [string, string] => (typeof of === 'string' ? [of, of] : of);

const SHOWN = 400;
export function SlotLists({ lists }: { lists: Lists }) {
  return Object.entries(lists).map(([from, of]) => (
    <datalist key={from} id={`set-${from}`}>{of.slice(0, SHOWN).map((o) => <option key={both(o)[0]} value={both(o)[1]} />)}</datalist>
  ));
}

export function Words({ slot, value, lists, onSave }: { slot: Slot; value: string; lists: Lists; onSave(next: string): void }) {
  if (slot.time) return <input type="time" className="set-slot" aria-label="At what time" value={value} onChange={(e) => e.target.value && onSave(e.target.value)} />;
  if (slot.choose || slot.from === 'templates' || slot.from === 'channels') {
    const of = (slot.choose ?? lists[slot.from!] ?? []).map(both);
    return (
      <select className="set-slot" aria-label={slot.needs ?? slot.hint} data-empty={value || slot.choose ? undefined : ''} value={value} onChange={(e) => onSave(e.target.value)}>
        {!slot.choose && (!value || !slot.needs) && <option value="">{slot.hint}</option>}
        {value && !of.some(([at]) => at === value) && <option value={value}>{slot.choose ? (slot.other?.(value) ?? value) : A.titleOf(value)}</option>}
        {of.map(([at, name]) => <option key={at} value={at}>{name}</option>)}
      </select>
    );
  }
  return <Box className="set-slot" name={slot.needs ?? slot.hint} value={value} placeholder={slot.hint} list={slot.from && `set-${slot.from}`} fill={slot.fill} onSave={onSave} />;
}

export const slotsOf = (pieces: readonly Piece[], of: Record<string, unknown>) => pieces.filter((p): p is Slot => typeof p !== 'string' && p.only?.(of) !== false);

/** The pieces in turn, the words between them spaced as words are. */
export function Pieces({ pieces, of, lists, said, onSave }: { pieces: readonly Piece[]; of: Record<string, unknown>; lists: Lists; said(slot: Slot): string; onSave(at: string, value: string): void }) {
  return pieces
    .filter((p) => typeof p === 'string' || p.only?.(of) !== false)
    .map((p, i) => (typeof p === 'string' ? <span key={i}>{p === ',' ? '' : ' '}{p}{p.endsWith('#') ? '' : ' '}</span> : <Words key={p.at} slot={p} value={said(p)} lists={lists} onSave={(v) => onSave(p.at, v)} />));
}

/** The things that can be filled in, offered while words that take them are being written. */
export function Tokens({ of }: { of: readonly string[] }) {
  return (
    <span className="set-tokens">
      Filled in as it runs:
      {of.map((t) => <button key={t} type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); document.execCommand('insertText', false, `{{${t}}}`); }}>{`{{${t}}}`}</button>)}
    </span>
  );
}

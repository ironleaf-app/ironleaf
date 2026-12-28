// What a view of records needs from the page it is on, and a record carried from one place to another. How records look
// is desk/sheets/view; how one is read and changed is recordBook.tsx.

import { createContext, useContext, type DragEvent } from 'react';
import type { DropPlan } from '../../../../shared/project-workspace';
import type { FieldInfo } from '../../../../shared/record-views';
import type { FieldValue, WsRecord } from '../../../../shared/workspace-records';
import { setHint } from '../../desk/sheets/view/drag';

export { setHint } from '../../desk/sheets/view/drag';
export { isDoneRecord, toneOf } from '../../lib/recordTone';

export interface RecordCtx {
  canEdit: boolean;
  fields: FieldInfo[];
  /** Fields of a record that can be changed where they show. */
  editable(r: WsRecord): string[];
  /** One field changed (true when written). */
  setField(r: WsRecord, field: string, value: FieldValue): Promise<boolean>;
  open(r: WsRecord, e?: { ctrlKey?: boolean; metaKey?: boolean }): void;
  /** Taking a record out, when it is not a note to bin (Systems rows leave their list). */
  removeRecord?(r: WsRecord): void;
  /** What dropping a record on another (or on a board column's value) would do. */
  plan(dragged: WsRecord, target: { record?: WsRecord; section?: string }): DropPlan | null;
  drop(dragged: WsRecord, target: { record?: WsRecord; section?: string }): void;
  byId: Map<string, WsRecord>;
  people: string[];
  /** Who the person is, so their own name never shows on their own items. */
  me?: string | null;
}
export const RecordContext = createContext<RecordCtx | null>(null);
export function useRecords(): RecordCtx {
  const c = useContext(RecordContext);
  if (!c) throw new Error('A record view needs its context.');
  return c;
}

/** The currency money fields are shown in (Finance's own, src/shared/record-modules.ts; AUD until set). */
let currency = 'AUD';
export const setRecordCurrency = (c: string) => void (currency = /^[A-Z]{3}$/.test(c) ? c : 'AUD');
export function moneyText(v: number): string {
  try {
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v).replace(/^-/, '−');
  } catch {
    return `$${v.toFixed(2)}`;
  }
}

// ── Carrying a record ──

export const RECORD_MIME = 'application/x-nv-record';
let dragging: WsRecord | null = null;
export const draggedRecord = () => dragging;
export function startDrag(e: DragEvent, r: WsRecord): void {
  dragging = r;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData(RECORD_MIME, r.id);
  e.dataTransfer.setData('text/plain', r.title);
  // The row may leave the page while it is held (its section closed for another), so its own dragend never comes: the
  // drag ends when anything is dropped, or at the next press.
  const ends = ['dragend', 'drop', 'pointerdown', 'keydown'];
  const done = () => {
    for (const t of ends) window.removeEventListener(t, done, true);
    window.setTimeout(() => {
      if (dragging !== r) return;
      dragging = null;
      setHint(null);
    }, 0);
  };
  for (const t of ends) window.addEventListener(t, done, true);
}


// The meeting being carried from one place on the calendar to another. A drag says nothing of what it holds until it is
// let go, so what it is waits here.

import type { DragEvent } from 'react';
import type { Meeting } from './data';

interface Carried {
  m: Meeting;
  /** How far down it the pointer took hold. */
  grab: number;
}
let held: Carried | null = null;

export function carry(): Carried | null;
export function carry(e: DragEvent<HTMLElement>, m: Meeting): Carried;
export function carry(e?: DragEvent<HTMLElement>, m?: Meeting): Carried | null {
  if (!e || !m) return held;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', `[[${m.note?.title ?? m.name}]]`);
  held = { m, grab: e.clientY - e.currentTarget.getBoundingClientRect().top };
  return held;
}
export function letGo(): Carried | null {
  const was = held;
  held = null;
  return was;
}

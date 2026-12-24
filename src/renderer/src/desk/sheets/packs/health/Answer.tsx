// The questions, a line each, answered the way each one is: yes or no, a score, a figure, a few words. Kept as given;
// the same yes, no or score pressed again rubs it out.

import type { KeyboardEvent } from 'react';
import { entryOn, seriesOf, whenWords, valueWords, type Entry, type HealthDb, type Measure } from '../../../../../../shared/health';
import { useApp } from '../../../../state/store';
import { Tool } from '../../../kit/parts';
import { H, type Act } from './useHealth';

type Said = string | number | boolean | null;
const step = (m: Measure) => (m.unit === 'kg' || m.unit === 'cm' ? 0.1 : m.unit === 'h' ? 0.5 : 1);

export function Answer({ m, entry, onSay }: { m: Measure; entry?: Entry; onSay(said: Said): void }) {
  const canEdit = useApp((s) => s.canEdit);
  if (m.kind === 'yesno' || m.kind === 'scale') {
    const lo = m.min ?? 1;
    const of: { id: number | boolean; label: string }[] = m.kind === 'yesno' ? [{ id: true, label: 'Yes' }, { id: false, label: 'No' }] : Array.from({ length: (m.max ?? 10) - lo + 1 }, (_, i) => ({ id: lo + i, label: String(lo + i) }));
    const now = m.kind === 'yesno' ? entry?.yes : entry?.n;
    // One stop for Tab, on what is said; Left and Right walk the rest.
    const stop = Math.max(0, of.findIndex((o) => o.id === now));
    const walk = (e: KeyboardEvent<HTMLElement>) => {
      const at = e.target as HTMLElement;
      const to = e.key === 'ArrowRight' ? at.nextElementSibling : e.key === 'ArrowLeft' ? at.previousElementSibling : null;
      if (!to) return;
      e.preventDefault();
      (to as HTMLElement).focus();
    };
    return (
      <span className="ps-says" role="group" aria-label={m.name} onKeyDown={walk}>
        {of.map((o, i) => <button key={o.label} type="button" aria-pressed={now === o.id} tabIndex={i === stop ? 0 : -1} disabled={!canEdit} onClick={() => onSay(now === o.id ? null : o.id)}>{o.label}</button>)}
      </span>
    );
  }
  const shown = m.kind === 'text' ? (entry?.text ?? '') : entry?.n !== undefined ? String(Math.round(entry.n * 100) / 100) : (entry?.text ?? '');
  const by = (k: number) => {
    const next = Math.max(0, Math.round(((entry?.n ?? 0) + k * step(m)) * 100) / 100);
    onSay(next || null);
  };
  return (
    <span className="ps-says" data-kind={m.kind}>
      {m.daily !== undefined && <Tool icon="minus" name={`One less: ${m.name}`} disabled={!canEdit || !entry?.n} onClick={() => by(-1)} />}
      <input
        key={shown}
        className="d-box"
        defaultValue={shown}
        aria-label={m.unit ? `${m.name}, ${m.unit}` : m.name}
        inputMode={m.kind === 'text' ? undefined : 'decimal'}
        readOnly={!canEdit}
        onBlur={(e) => e.target.value.trim() !== shown && onSay(e.target.value.trim() || null)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = shown;
          if ((e.key === 'Enter' && !e.nativeEvent.isComposing) || e.key === 'Escape') e.currentTarget.blur();
        }}
      />
      {m.unit && <small>{m.unit}</small>}
      {m.daily !== undefined && <Tool icon="plus" name={`One more: ${m.name}`} disabled={!canEdit} onClick={() => by(1)} />}
    </span>
  );
}

/** A run of questions for a day. `last` says what each was the time before. */
export function Asks({ of, day, db, act, last, name }: { of: Measure[]; day: string; db: HealthDb; act: Act; last?: boolean; name: string }) {
  // Up and Down go from question to question.
  const walk = (e: KeyboardEvent<HTMLUListElement>) => {
    const line = (e.target as HTMLElement).closest('li');
    const to = (e.key === 'ArrowDown' ? line?.nextElementSibling : e.key === 'ArrowUp' ? line?.previousElementSibling : null)?.querySelector<HTMLElement>('input, [tabindex="0"]');
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  return (
    <ul className="ps-asks" aria-label={name} onKeyDown={walk}>
      {of.map((m) => {
        const entry = entryOn(db, m.id, day);
        const before = last && !entry ? seriesOf(db, m.id, undefined, day).at(-1) : undefined;
        const hint = before ? `${valueWords(m, before)} ${whenWords(before.day)}` : m.daily !== undefined ? `of ${m.daily}` : '';
        return (
          <li key={m.id} data-done={!!entry || undefined}>
            <span>
              {m.name}
              {hint && <small>{hint}</small>}
            </span>
            <Answer m={m} entry={entry} onSay={(v) => void act(H().entry(m.id, day, v))} />
          </li>
        );
      })}
    </ul>
  );
}

// Which columns a view shows and in what order: ticked on or off, moved by dragging a line or with Alt and the arrows.

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Btn, Slip, Tick, Tool } from '../../kit/parts';

export interface Column {
  key: string;
  label: string;
  /** How many have it, or that it is worked out. */
  note?: string;
}

export function Columns({ all, shown, onChange, onClose, say, name = 'What each one shows', children }: { all: Column[]; shown: string[]; onChange(next: string[]): void; onClose(): void; say: string; name?: string; children?: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<string | null>(null);
  const on = shown.map((key) => all.find((c) => c.key === key) ?? { key, label: key });
  const off = all.filter((c) => !shown.includes(c.key));
  const move = (key: string, to: number) => {
    const next = shown.filter((k) => k !== key);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, key);
    onChange(next);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .d-tick`)?.focus());
  };
  const keys = (key: string, i: number) => (e: KeyboardEvent) => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    if (e.altKey && i >= 0) return move(key, i + by);
    const ticks = [...list.current!.querySelectorAll<HTMLElement>('.d-tick')];
    ticks[ticks.indexOf(document.activeElement as HTMLElement) + by]?.focus();
  };
  const line = (c: Column, i: number) => (
    <li
      key={c.key}
      data-key={c.key}
      draggable={i >= 0}
      onDragStart={() => setHeld(c.key)}
      onDragEnd={() => setHeld(null)}
      onDragOver={(e) => {
        if (!held || i < 0) return;
        e.preventDefault();
        if (held !== c.key) onChange((next => (next.splice(i, 0, held), next))(shown.filter((k) => k !== held)));
      }}
      data-held={held === c.key || undefined}
      onKeyDown={keys(c.key, i)}
    >
      <Tick on={i >= 0} name={c.label} onChange={() => onChange(i >= 0 ? shown.filter((k) => k !== c.key) : [...shown, c.key])} />
      <span onClick={(e) => (e.currentTarget.previousElementSibling as HTMLElement).click()}>{c.label}</span>
      {c.note && <small>{c.note}</small>}
      {i >= 0 && (
        <>
          <Tool icon="chevronUp" name={`Move ${c.label} up`} tabIndex={-1} disabled={!i} onClick={() => move(c.key, i - 1)} />
          <Tool icon="chevronDown" name={`Move ${c.label} down`} tabIndex={-1} disabled={i === shown.length - 1} onClick={() => move(c.key, i + 1)} />
        </>
      )}
    </li>
  );
  return (
    <Slip onClose={onClose} name={name}>
      <div className="d-slip-in">
        <h2>{name}</h2>
        <p className="d-slip-say">{say}</p>
        <ul ref={list} className="rc-columns">
          {on.map(line)}
          {off.length > 0 && on.length > 0 && <li className="rc-columns-off">Not shown</li>}
          {off.map((c) => line(c, -1))}
        </ul>
        <div className="d-slip-acts">
          {children}
          <span className="d-gap" />
          <Btn kind="main" onClick={onClose}>Done</Btn>
        </div>
      </div>
    </Slip>
  );
}

// What the small pages share: a list with the thing chosen shown beside it, facts changed where they stand, and long
// lists drawn a stretch at a time. Styles in css/places.css.

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { openMenu, type MenuItem } from '../../../components/Menu';

/** The list on the left page, what is chosen on the right one. A narrow sheet has the list alone, unless what is beside
 *  it is to `stay`: then it comes after. Something to `read` has most of the room, and on a narrow sheet takes the
 *  list's place while it is `open`, with a way back. */
export function Beside({ children, look, name, stay, read }: { children: ReactNode; look: ReactNode; name: string; stay?: boolean; read?: { open: boolean; onBack(): void } }) {
  return (
    <div className="pl-beside" data-stay={stay || undefined} data-read={read ? (read.open ? 'open' : 'list') : undefined} data-alone={!look || undefined}>
      <div className="pl-list">{children}</div>
      {look && (
        <aside className="pl-look d-scroll" aria-label={name}>
          {read && <button type="button" className="d-link pl-back" onClick={read.onBack}>Back to the list</button>}
          {look}
        </aside>
      )}
    </div>
  );
}

/** Whether a press should open the thing itself: twice, from the keys, or with no page beside the list to show it on. */
export const opens = (e: MouseEvent): boolean => e.detail !== 1 || e.ctrlKey || e.metaKey || !e.currentTarget.closest('.pl-beside')?.querySelector('.pl-look')?.checkVisibility();

/** The row the keys or the pointer went to, by its data-id. */
export const idAt = (e: { target: EventTarget }): string | undefined => (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;

/** Things known about something, one to a line: what it is called on the left, what it says on the right. */
export const Facts = ({ children }: { children: ReactNode }) => <dl className="pl-facts">{children}</dl>;
export const Fact = ({ name, children }: { name: ReactNode; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** Words changed where they stand: kept on Enter or on leaving, put back by Escape. `lines` lets Shift+Enter make a new
 *  one. */
export function Saved({ value, onSave, name, placeholder, lines, disabled, className }: { value: string; onSave(next: string): void; name: string; placeholder?: string; lines?: boolean; disabled?: boolean; className?: string }) {
  const [words, setWords] = useState(value);
  const drop = useRef(false);
  useEffect(() => setWords(value), [value]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape') || (e.key === 'Enter' && e.shiftKey && lines)) return;
    e.preventDefault();
    e.stopPropagation();
    drop.current = e.key === 'Escape';
    e.currentTarget.blur();
  };
  return (
    <textarea
      className={`pl-saved${className ? ` ${className}` : ''}`}
      rows={1}
      value={words}
      aria-label={name}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setWords(lines ? e.target.value : e.target.value.replace(/[\r\n]+/g, ' '))}
      onFocus={() => void (drop.current = false)}
      onBlur={() => (drop.current ? setWords(value) : words.trim() !== value.trim() && onSave(words.trim()))}
      onKeyDown={onKeyDown}
    />
  );
}

/** Tags and the like: each a word that opens what can be done with it, then a way to add one. */
export function Labels({ of, menu, add, empty }: { of: readonly string[]; menu(one: string): MenuItem[]; add?(): MenuItem[]; empty: string }) {
  return (
    <span className="pl-labels">
      {of.map((l) => <button key={l} type="button" className="d-link" onClick={(e) => openMenu(e.currentTarget, menu(l))}>{l}</button>)}
      {add ? <button type="button" className="pl-add" onClick={(e) => openMenu(e.currentTarget, add())}>{of.length ? 'Add' : empty}</button> : !of.length && 'None'}
    </span>
  );
}

/** Words with a day in them the computer's way ("2026-12-03"), said the person's way: "Thursday 3 December", with its
 *  year when that isn't this one. */
export const inWords = (text: string, short = false): string =>
  text.replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, (iso, y: string, m: string, d: string) => {
    const at = new Date(Number(y), Number(m) - 1, Number(d));
    const o = (of: Intl.DateTimeFormatOptions) => at.toLocaleDateString('en-AU', of);
    return at.getDate() !== Number(d) ? iso : [!short && o({ weekday: 'long' }), at.getDate(), o({ month: 'long' }), at.getFullYear() !== new Date().getFullYear() && y].filter(Boolean).join(' ');
  });
/** What a note is called in a list: a day's page by its day, a week's or a month's by theirs, and a day before a name
 *  comes after it. */
export const called = (name: string): string =>
  inWords(
    name
      .replace(/^(\d{4})-W(\d{1,2})$/, (_, y: string, w: string) => `Week ${Number(w)}, ${y}`)
      .replace(/^(\d{4})-(0[1-9]|1[0-2])$/, (_, y: string, m: string) => new Date(Number(y), Number(m) - 1).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }))
      .replace(/^(\d{4}-\d{2}-\d{2})[ _-]+(?=\S)(.*)$/, (_, day: string, rest: string) => `${rest}, ${inWords(day, true)}`),
  );

/** Drawn on the desk itself, clear of the page it was asked on and that page's styles. */
export const OnDesk = ({ children }: { children: ReactNode }) => createPortal(children, document.getElementById('root')!);

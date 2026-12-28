// The box a value is changed in, laid over its cell. What the column already holds is offered under it and finished for
// you as you type; a day can be said ("fri", "24 dec", "in 3 days") or picked. Enter keeps it and goes down, Tab goes
// across, Escape puts it back.

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addDays, isoDay, readDay } from '../../../../../shared/days';
import type { ChoiceColour } from '../../../../../shared/prop-book';
import { isEnterKey } from '../../../lib/enterKey';
import { NUMERIC, type Kind } from './book';
import { ChoiceChip } from './Choice';

/** Where the keys go on from after a change; nowhere when it was kept by pressing elsewhere. */
export type Go = 'down' | 'right' | 'left' | 'stay' | undefined;
const longDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(iso.startsWith(String(new Date().getFullYear())) ? {} : { year: 'numeric' }) });

/** The days worth offering before one is said. */
const usual = (): { words: string; put: string }[] => {
  const now = new Date();
  const monday = addDays(now, ((8 - now.getDay()) % 7) || 7);
  return [
    { words: 'Today', put: isoDay(now) },
    { words: 'Tomorrow', put: isoDay(addDays(now, 1)) },
    { words: longDay(isoDay(monday)), put: isoDay(monday) },
  ];
};

export function CellBox({ kind, start, seed, used, tint, name, done }: { kind: Kind; start: string; seed: string | null; used: string[]; tint?(words: string): ChoiceColour | undefined; name: string; done(next: string | null | undefined, go?: Go): void }) {
  const isDay = kind === 'date';
  const many = kind === 'tags' || kind === 'links' || kind === 'choices';
  // The words and what is selected in them change together: a key that leaves the words as they were still selects.
  // `whole` is a word finished for you, written as the column already writes it unless you typed a capital of your own.
  const [{ text, select, whole }, setHeld] = useState<{ text: string; select?: [number, number]; whole?: string }>({ text: seed ?? (isDay && start ? longDay(start) : start), select: seed === null ? [0, 1e6] : [1e6, 1e6] });
  const [on, setOn] = useState(-1);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  // In a list of words only the one being typed is looked up.
  const head = many ? text.slice(0, text.lastIndexOf(',') + 1) : '';
  const typed = text.slice(head.length).trim().toLowerCase();
  const said = useMemo(() => (isDay && typed ? readDay(typed) : null), [isDay, typed]);
  const offers = useMemo(() => {
    if (isDay) return said ? [{ words: longDay(isoDay(said)), put: isoDay(said) }] : usual();
    if (NUMERIC.has(kind) || kind === 'long') return [];
    const has = many ? new Set(text.toLowerCase().split(',').map((w) => w.trim())) : null;
    const fits = used.filter((w) => (has ? !has.has(w.toLowerCase()) || w.toLowerCase() === typed : true) && (text === start || !typed || w.toLowerCase().includes(typed)));
    return fits.slice(0, tint ? 40 : 8).map((w) => ({ words: w, put: head ? `${head} ${w}` : w }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a colour changes nothing about what is offered
  }, [isDay, said, used, typed, head, text, start, kind, many]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    if (select) el.setSelectionRange(...select);
  }, [text, select]);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && !el.matches(':popover-open')) el.showPopover();
  }, [offers.length > 0]);

  const finish = (words: string, go?: Go) => {
    if (finished.current) return;
    const clean = (words === text && whole ? whole : words).replace(/\s*\n\s*/g, ' ').trim();
    let next: string | null = clean || null;
    if (isDay && clean) {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : clean === longDay(start || '1970-01-01') ? start : (d => d && isoDay(d))(readDay(clean));
      // Words that are no day are not kept; what was there stays.
      if (!day) return void box.current?.setAttribute('aria-invalid', 'true');
      next = day;
    }
    finished.current = true;
    done(next === (start || null) ? undefined : next, go);
  };
  const type = (value: string, native: InputEvent) => {
    box.current?.removeAttribute('aria-invalid');
    setOn(-1);
    // The first value that starts this way is finished for you, the rest of it selected, so typing on replaces it.
    const from = many ? value.slice(0, value.lastIndexOf(',') + 1) : '';
    const word = value.slice(from.length).trimStart();
    const caret = box.current?.selectionStart === value.length;
    const fit = !isDay && !NUMERIC.has(kind) && kind !== 'long' && native.inputType === 'insertText' && caret && word ? used.find((w) => w.length > word.length && w.toLowerCase().startsWith(word.toLowerCase())) : undefined;
    setHeld(fit ? { text: value + fit.slice(word.length), select: [value.length, value.length + fit.length - word.length], whole: word === word.toLowerCase() ? value.slice(0, value.length - word.length) + fit : undefined } : { text: value });
  };
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      finished.current = true;
      done(undefined, 'stay');
    } else if (isEnterKey(e) && !e.shiftKey) {
      e.preventDefault();
      finish(on >= 0 ? offers[on].put : text, 'down');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      finish(on >= 0 ? offers[on].put : text, e.shiftKey ? 'left' : 'right');
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && offers.length) {
      e.preventDefault();
      setOn((n) => (e.key === 'ArrowDown' ? (n + 1) % offers.length : (n <= 0 ? offers.length : n) - 1));
    }
  };

  return (
    <span className="rc-cellbox" data-n={NUMERIC.has(kind) || undefined} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <textarea
        ref={box}
        rows={1}
        value={text}
        aria-label={name}
        aria-autocomplete={offers.length ? 'list' : undefined}
        inputMode={NUMERIC.has(kind) ? 'decimal' : undefined}
        spellCheck={kind === 'long'}
        placeholder={isDay ? 'A day' : many ? 'With commas between' : undefined}
        onChange={(e) => type(e.target.value, e.nativeEvent as InputEvent)}
        onKeyDown={keys}
        onBlur={(e) => !(e.relatedTarget instanceof Node && e.currentTarget.parentElement?.contains(e.relatedTarget)) && (readDay(text) || !isDay || !text.trim() ? finish(text) : ((finished.current = true), done(undefined)))}
      />
      {offers.length > 0 && (
        <ul ref={list} className="d-menu rc-offers" popover="manual" role="listbox">
          {offers.map((o, i) => (
            <li key={o.put} role="option" aria-selected={i === on} onMouseDown={(e) => (e.preventDefault(), finish(o.put, 'stay'))}>{((c) => (c ? <ChoiceChip words={o.words} colour={c} /> : o.words))(tint?.(o.words))}</li>
          ))}
          {isDay && (
            <li role="option" aria-selected={false} onMouseDown={(e) => (e.preventDefault(), picker.current?.showPicker())}>
              Pick from a calendar
              <input ref={picker} type="date" tabIndex={-1} aria-hidden="true" defaultValue={start} onChange={(e) => e.target.value && finish(e.target.value, 'stay')} />
            </li>
          )}
        </ul>
      )}
    </span>
  );
}

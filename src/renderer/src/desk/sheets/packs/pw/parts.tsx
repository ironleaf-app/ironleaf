// What the money and work packs' pages are made of, over the kit: a value changed where it stands, and the words for
// a day.

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { daysFrom, dueWords, moneyWords } from '../../../../../../shared/finance';
import { checkedWords } from '../../../../../../shared/pack-dates';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import { isEnterKey } from '../../../../lib/enterKey';
import { moduleOfTab, partOfTab } from '../../../../state/module-tabs';
import { moduleChanged, openModule } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { type Stands, State as Shown } from '../../../kit/figures';
import { PackSheet } from '../../../kit/pack';
import { Btn, Tick, Tool, Wait } from '../../../kit/parts';
import { bared, briefly } from '../../../kit/words';
import { useFlat } from '../ledger';

export { type Col, Ledger } from '../ledger';

/** An amount: whole dollars without cents ("$6,800"), otherwise to the cent ("$312.50"), below nothing with a real minus. */
export function cash(n: number | null | undefined, currency = 'AUD'): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const of = Math.round(n * 100) / 100;
  try {
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(of) ? 0 : 2 }).format(of).replace(/^-/, '−');
  } catch {
    return moneyWords(of, currency);
  }
}

/** An amount in a figure or a headline: no cents. */
export const dollars = (n: number, currency = 'AUD') => cash(Math.round(n), currency);

/** "Thursday 24 December", with its year when that is another one. */
export function day(iso: string, today: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }).replace(',', '');
}
/** When something was last looked at, inside a sentence: "today", "yesterday", "on Mon 7 Dec". */
export function seen(iso: string, today: string): string {
  const w = checkedWords(iso, today);
  return /^[A-Z][a-z]+( checked)?$/.test(w) ? w.toLowerCase() : `on ${w}`;
}
/** A due day in a table: "2 days late", "Today", "Tomorrow", "Mon 1 Feb 2027". */
export function when(iso: string | null | undefined, today: string): { words: string; late: boolean } {
  if (!iso) return { words: '', late: false };
  const n = daysFrom(today, iso);
  if (n < 0) return { words: n === -1 ? '1 day late' : `${-n} days late`, late: true };
  return { words: n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : dueWords(iso, today), late: false };
}
export const When = ({ iso, today }: { iso: string | null | undefined; today: string }) => {
  const w = when(iso, today);
  return <span className="d-when" data-tone={w.late ? 'late' : undefined} title={iso && w.late ? day(iso, today) : undefined}>{w.words}</span>;
};

/** How a thing is, in a word with its mark. */
export const State = ({ tone, words }: { tone?: Stands; words: string }) => <Shown of={tone ?? 'none'}>{words.charAt(0).toLocaleUpperCase('en-AU') + words.slice(1)}</Shown>;

/** Which part of a pack a tab is at, or which of its records: "bills", or `bill:<key>`. */
export function place(tab: TabState): { part: string; kind?: string; key: string } {
  const part = partOfTab(tab) ?? 'overview';
  const m = /^([a-z]+):([^:]+)/.exec(part);
  if (!m) return { part, key: '' };
  try {
    return { part: m[1], kind: m[1], key: decodeURIComponent(m[2]) };
  } catch {
    return { part: m[1], kind: m[1], key: m[2] };
  }
}

/** A day asked for, where it is pressed on a line of them. */
export function askDay({ title, value, save }: { title: string; value: string; save(iso: string): Promise<unknown> }): void {
  openRecordForm({ title, icon: 'calendar', ok: 'Keep it', fields: [{ key: 'day', label: 'Day', kind: 'date', required: true, value }], submit: async (v) => void (await save(valueWords(v, 'day'))) });
}

/** A change written: what it said shown, every page that shows it read again. False when it could not be. */
export async function wrote(job: Promise<unknown>): Promise<boolean> {
  try {
    const said = await job;
    if (typeof said === 'string' && said) toast(said);
    moduleChanged();
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** What was just done stays on the page until the page has read it back, so what stood there before never shows again for
 *  a moment. `now`: what the page shows; `end`: it has been read back, or nothing came of it. */
function useHold(now: string, end?: () => void): [held: boolean, hold: (on: boolean) => void] {
  const [was, setWas] = useState<string | null>(null);
  useEffect(() => {
    if (was === null) return;
    const t = setTimeout(() => (setWas(null), end?.()), was === now ? 5000 : 0);
    return () => clearTimeout(t);
  }, [was, now]);
  return [was !== null, (on) => setWas(on ? now : null)];
}

/** A tick that answers at once, and stays under the keyboard once it is done. `at`: what else changes when it is done,
 *  where it does not stay ticked. */
export function Mark({ on, at = '', name, disabled, job }: { on: boolean; at?: string | null; name: string; disabled?: boolean; job(): Promise<boolean> }) {
  const [held, hold] = useHold(`${on} ${at}`);
  return <Tick on={on || held} name={name} disabled={disabled} onChange={() => on || held || (hold(true), void job().then((done) => done || hold(false)))} />;
}

/** A value changed where it stands: pressed, it becomes its own box, or offers the others (`of`). Enter or leaving the
 *  box keeps it, Escape puts it back. `none`: what stands there while it is empty. */
export function Change({ name, value, shown, kind = 'text', of, own, none = 'Add', save }: { name: string; value: string; shown?: ReactNode; kind?: 'text' | 'number' | 'date'; of?: readonly string[]; own?: boolean; none?: string; save(next: string): Promise<boolean> }) {
  const flat = useFlat();
  const canEdit = useApp((s) => s.canEdit) && !flat;
  const [text, setText] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const back = useRef(false);
  useEffect(() => {
    if (text !== null || !back.current) return;
    back.current = false;
    if (document.activeElement === document.body) button.current?.focus();
  }, [text]);
  const [held, hold] = useHold(value, () => setText(null));
  const briefed = (x: ReactNode) => (typeof x === 'string' && x.length > 64 ? <span title={x}>{briefly(x, 64)}</span> : bared(x));
  if (!canEdit) return <>{value ? briefed(shown ?? value) : ''}</>;
  const write = (from: string) => (hold(false), setText(from));
  const keep = async (next: string) => {
    if (busy.current || held) return;
    if (next.trim() === value.trim() || (kind === 'number' && next.trim() && value && Number(next) === Number(value))) return setText(null);
    busy.current = true;
    if (await save(next.trim())) hold(true);
    busy.current = false;
  };
  if (text === null) {
    const others = (): MenuItem[] => [
      ...(value && !of!.includes(value) ? [{ label: value, checked: true }] : []),
      ...of!.map((o) => ({ label: o || 'None', checked: o === value, run: () => void save(o) })),
      ...(own ? [{ separator: true } as const, { label: 'Something else', run: () => write('') }] : []),
    ];
    return (
      <button ref={button} type="button" className="pw-change" data-empty={!value || undefined} title={`Change ${name.toLocaleLowerCase('en-AU')}`} aria-label={`${name}: ${value || 'not set'}. Change it`} aria-haspopup={of ? 'menu' : undefined} onClick={(e) => (of?.length ? openMenu(e.currentTarget, others()) : write(value))}>
        {value ? briefed(shown ?? value) : none}
      </button>
    );
  }
  return (
    <input
      autoFocus
      className="d-inplace pw-in"
      type={kind === 'date' ? 'date' : 'text'}
      inputMode={kind === 'number' ? 'decimal' : undefined}
      max={kind === 'date' ? '2099-12-31' : undefined}
      aria-label={name}
      readOnly={held}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => kind !== 'date' && e.currentTarget.select()}
      onBlur={() => void keep(text)}
      onKeyDown={(e) => {
        if (isEnterKey(e)) {
          back.current = true;
          void keep(text);
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          back.current = true;
          setText(null);
        }
      }}
    />
  );
}

/** A value that leads somewhere (a project, a person, a supplier), with the way to change it beside it. */
export function Leads({ to, ...it }: Parameters<typeof Change>[0] & { to?(e: MouseEvent): void }) {
  if (useFlat() || !to || !it.value) return <Change {...it} />;
  return (
    <span className="pw-with">
      <button type="button" className="d-link" onClick={to}>{it.shown ?? it.value}</button>
      <Change {...it} shown="Change" />
    </span>
  );
}

/** Longer words written where they stand. Leaving them keeps them. */
export function Long({ name, value, none, save }: { name: string; value: string; none: string; save(next: string): Promise<boolean> }) {
  const canEdit = useApp((s) => s.canEdit);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <textarea className="d-box" aria-label={name} placeholder={none} readOnly={!canEdit} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== value.trim() && void save(text)} />;
}

/** Lines written in place, one under another: a runbook's steps, what a release changed. `ticks`: being worked through. */
export function Lines({ of, one, job, ticks }: { of: readonly string[]; one: string; job(change: { at: number; words: string } | { add: string } | { remove: number }): Promise<boolean>; ticks?: { done: ReadonlySet<number>; tick(at: number, on: boolean): void } }) {
  const canEdit = useApp((s) => s.canEdit) && !ticks;
  const [next, setNext] = useState('');
  const add = () => {
    const words = next.trim();
    if (!words) return;
    setNext('');
    void job({ add: words }).then((kept) => kept || setNext((now) => now || words));
  };
  return (
    <ol className="pw-lines">
      {of.map((words, i) => (
        <li key={i} data-done={ticks?.done.has(i) || undefined}>
          {ticks ? <Tick on={ticks.done.has(i)} name={words} onChange={(on) => ticks.tick(i, on)} /> : <span className="d-count">{i + 1}</span>}
          <span>{ticks ? words : <Change name={`The ${one} at ${i + 1}`} value={words} save={(to) => job({ at: i, words: to })} />}</span>
          {canEdit && <Tool icon="close" name={`Take out the ${one} at ${i + 1}`} onClick={() => void job({ remove: i })} />}
        </li>
      ))}
      {canEdit && <li><span className="d-count">{of.length + 1}</span><input className="d-inplace" placeholder={`Add a ${one}`} aria-label={`Add a ${one}`} value={next} onChange={(e) => setNext(e.target.value)} onKeyDown={(e) => isEnterKey(e) && add()} /></li>}
    </ol>
  );
}

/** A record that is not in its pack: one just added is still being read, any other has gone. */
export function Gone({ tab, opening, all, from = 'overview' }: { tab: TabState; opening: boolean; all: string; from?: string }) {
  return (
    <PackSheet tab={tab} record={{ title: opening ? 'Opening' : 'Not here any more', from }} lede={!opening && 'It may have been renamed, or moved to Recently deleted.'}>
      {opening ? <Wait /> : <Btn onClick={() => openModule(moduleOfTab(tab)!, from)}>{all}</Btn>}
    </PackSheet>
  );
}

/** Words written about a record that is only a line of a list: the first of them make it a note of its own. */
export function WriteAbout({ name, save }: { name: string; save(words: string): Promise<void> }) {
  const canEdit = useApp((s) => s.canEdit);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  if (!canEdit) return null;
  const go = () => {
    setBusy(true);
    void save(words.trim()).then(() => toast('It is a note of its own now.'), showError).finally(() => setBusy(false));
  };
  return (
    <div className="pw-write">
      <textarea className="d-box" value={words} disabled={busy} placeholder={`Write about ${name}. It becomes a note of its own.`} aria-label={`Write about ${name}`} onChange={(e) => setWords(e.target.value)} />
      {words.trim() && <Btn kind="main" disabled={busy} onClick={go}>{busy ? 'Saving…' : 'Keep it'}</Btn>}
    </div>
  );
}

// What the money and work packs' pages are made of, over the kit: a value changed where it stands, a ruled table whose
// lines open, and the words for a day.

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { daysFrom, dueWords, moneyWords } from '../../../../../../shared/finance';
import { checkedWords } from '../../../../../../shared/pack-dates';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import { isEnterKey } from '../../../../lib/enterKey';
import * as A from '../../../../state/actions';
import { moduleOfTab, partOfTab } from '../../../../state/module-tabs';
import { moduleChanged, openModule } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { PackSheet } from '../../../kit/pack';
import { Btn, Part, Row, Rows, Tick, Tool, Wait } from '../../../kit/parts';

/** An amount: whole dollars without cents ("$6,800"), otherwise to the cent ("$312.50"). */
export function cash(n: number | null | undefined, currency = 'AUD'): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const of = Math.round(n * 100) / 100;
  try {
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(of) ? 0 : 2 }).format(of);
  } catch {
    return moneyWords(of, currency);
  }
}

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
export const State = ({ tone, words }: { tone?: 'ok' | 'warn' | 'bad'; words: string }) => <span className="d-state" data-tone={tone}>{words}</span>;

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
  const canEdit = useApp((s) => s.canEdit);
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
  if (!canEdit) return <>{value ? (shown ?? value) : ''}</>;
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
        {value ? (shown ?? value) : none}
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
  if (!to || !it.value) return <Change {...it} />;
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
  return (
    <ol className="pw-lines">
      {of.map((words, i) => (
        <li key={i} data-done={ticks?.done.has(i) || undefined}>
          {ticks ? <Tick on={ticks.done.has(i)} name={words} onChange={(on) => ticks.tick(i, on)} /> : <span className="d-count">{i + 1}</span>}
          <span>{ticks ? words : <Change name={`The ${one} at ${i + 1}`} value={words} save={(to) => job({ at: i, words: to })} />}</span>
          {canEdit && <Tool icon="close" name={`Take out the ${one} at ${i + 1}`} onClick={() => void job({ remove: i })} />}
        </li>
      ))}
      {canEdit && <li><span className="d-count">{of.length + 1}</span><input className="d-inplace" placeholder={`Add a ${one}`} aria-label={`Add a ${one}`} value={next} onChange={(e) => setNext(e.target.value)} onKeyDown={(e) => isEnterKey(e) && next.trim() && void job({ add: next.trim() }).then((kept) => kept && setNext(''))} /></li>}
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

/** The files kept with a record. */
export function Files({ of, keep, none }: { of: readonly string[]; keep(): void; none: string }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Part name="Files" count={of.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={keep}>Keep a file with it</Btn>}>
      {of.length ? <Rows name="Files">{of.map((f) => <Row key={f} name={f.split('/').pop()!} say={/\b(old|expired|previous|superseded|archived?)\b/i.test(f) && 'Kept for reference'} onOpen={(e) => A.openPath(f, { where: A.whereOf(e) })} />)}</Rows> : <p className="d-said">{none}</p>}
    </Part>
  );
}

export interface Col<T> {
  name: string;
  /** A number: it stands at the right edge. */
  n?: boolean;
  /** Left out on a narrow sheet. */
  wide?: boolean;
  /** What it comes to, in the table's last line. */
  sum?: ReactNode;
  cell(x: T): ReactNode;
}

/** A ruled table whose lines open. Up and Down walk from line to line; a right click, or the last cell, gives what can
 *  be done to one. `say`: a second line under the name. `foot`: the last line, by itself or beside each column's `sum`. */
export function Ledger<T>({ name, first, of, id, title, say, tick, done, open, menu, cols, foot, cap = 60 }: { name: string; first: string; of: readonly T[]; id(x: T): string; title(x: T): ReactNode; say?(x: T): ReactNode; tick?(x: T): ReactNode; done?(x: T): boolean; open?(x: T, e: MouseEvent): void; menu?(x: T): MenuItem[]; cols: Col<T>[]; foot?: ReactNode; cap?: number }) {
  const [all, setAll] = useState(false);
  const walk = (e: KeyboardEvent<HTMLTableElement>) => {
    const step = ({ ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity } as Record<string, number>)[e.key];
    if (!step || (e.target as HTMLElement).closest('input, textarea, select')) return;
    const lines = [...e.currentTarget.querySelectorAll<HTMLElement>('.pw-open')];
    const at = lines.findIndex((x) => x.closest('tr')?.contains(document.activeElement));
    const next = lines[Math.max(0, Math.min(lines.length - 1, at + step))];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  };
  return (
    <>
      <div className="d-table-box">
        <table className="d-table pw-ledger" aria-label={name} onKeyDown={walk}>
          <thead>
            <tr>
              <th>{first}</th>
              {cols.map((c) => <th key={c.name} data-n={c.n || undefined} data-wide={c.wide || undefined}>{c.name}</th>)}
              {menu && <th aria-label="More" className="pw-more" />}
            </tr>
          </thead>
          <tbody>
            {(all ? of : of.slice(0, cap)).map((x) => (
              <tr
                key={id(x)}
                data-done={done?.(x) || undefined}
                onContextMenu={menu && ((e) => {
                  e.preventDefault();
                  openMenu(e, menu(x));
                })}
              >
                <td>
                  <div className="pw-line">
                    {tick?.(x)}
                    <div>
                      {open ? <button type="button" className="pw-open" onClick={(e) => open(x, e)} onAuxClick={(e) => e.button === 1 && open(x, e)}>{title(x)}</button> : <span className="pw-open">{title(x)}</span>}
                      {say && <small>{say(x)}</small>}
                    </div>
                  </div>
                </td>
                {cols.map((c) => <td key={c.name} data-n={c.n || undefined} data-wide={c.wide || undefined}>{c.cell(x)}</td>)}
                {menu && <td className="pw-more"><Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menu(x))} /></td>}
              </tr>
            ))}
          </tbody>
          {foot && <tfoot><tr data-wide={(cols.some((c) => c.sum) && cols.every((c) => !c.sum || c.wide)) || undefined}>{cols.some((c) => c.sum) ? <><td>{foot}</td>{cols.map((c) => <td key={c.name} data-n={c.n || undefined} data-wide={c.wide || undefined}>{c.sum}</td>)}{menu && <td className="pw-more" />}</> : <td colSpan={cols.length + (menu ? 2 : 1)}>{foot}</td>}</tr></tfoot>}
        </table>
      </div>
      {!all && of.length > cap && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {of.length}</Btn>}
    </>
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

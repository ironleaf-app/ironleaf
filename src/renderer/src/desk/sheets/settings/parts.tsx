// What every section of Settings is made of: a setting with its control, a switch kept in the preferences, a box that
// saves when it is left, and one quiet "More".

import { useEffect, useState, type FormEvent, type KeyboardEvent as Press, type ReactNode } from 'react';
import type { Prefs } from '../../../../../shared/prefs';
import { errorMessage } from '../../../lib/errors';
import { comboFromEvent, spareKeys } from '../../../lib/hotkeys';
import { savePrefs, showError, toast, useApp, usePrefs } from '../../../state/store';
import { Btn, Field, Switch } from '../../kit/parts';

export const set = (patch: Partial<Prefs>): void => void savePrefs(patch).catch(showError);
/** "24 Dec, 3:05 pm". */
export const when = (at: number | string): string => new Date(at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const goOut = (url: string): void => void window.open(url, '_blank', 'noopener');

/** Up and down go through a list, round and round. */
export function walk(e: Press, all: HTMLElement[]): void {
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!by || !all.length) return;
  e.preventDefault();
  all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length].focus();
}

/** One setting: its name, what it does, its control. A search or a link finds it by `find`, or its name. */
export function Setting({ name, say, children, below, find }: { name: ReactNode; say?: ReactNode; children?: ReactNode; below?: ReactNode; find?: string }) {
  return (
    <div className="set-row" data-setting={find ?? (typeof name === 'string' ? name : undefined)}>
      <div className="set-words">
        <h3>{name}</h3>
        {say && <p>{say}</p>}
      </div>
      {children && <div className="set-does">{children}</div>}
      {below && <div className="set-below">{below}</div>}
    </div>
  );
}

type Flag = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs];

export function OnOff({ name, say, of }: { name: string; say?: ReactNode; of: Flag }) {
  return (
    <Setting name={name} say={say}>
      <Switch on={usePrefs()[of]} name={name} onChange={(on) => set({ [of]: on })} />
    </Setting>
  );
}

/** A box of words, kept when it is left or Enter is pressed. Escape puts back what was there. */
export function Box({ name, value, onSave, placeholder, list, type, className = 'd-box set-box', fill }: { name: string; value: string; onSave(next: string): void; placeholder?: string; list?: string; type?: string; className?: string; fill?: boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const keep = () => draft.trim() !== value && onSave(draft.trim());
  return (
    <input
      className={className}
      data-fill={fill}
      aria-label={name}
      type={type}
      list={list}
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={keep}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) keep();
        if (e.key === 'Escape' && draft !== value) {
          e.stopPropagation();
          setDraft(value);
        }
      }}
    />
  );
}

/** One of several, from a short list. */
export function Choice<T extends string>({ name, value, of, onChange, disabled }: { name: string; value: T; of: readonly (readonly [T, string])[]; onChange(next: T): void; disabled?: boolean }) {
  return (
    <select className="d-box set-box" aria-label={name} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
      {of.map(([id, words]) => <option key={id} value={id}>{words}</option>)}
    </select>
  );
}

/** What most people never touch. A search that lands inside opens it. */
export function More({ children, name = 'More' }: { children: ReactNode; name?: string }) {
  return (
    <details className="set-more">
      <summary>{name}</summary>
      <div>{children}</div>
    </details>
  );
}

/** Something read once when the section opens, and again when asked. Null while it is being read. */
export function useRead<T>(read: () => Promise<T>, again: unknown = 0): [T | null, (next: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    void read().then((v) => live && setValue(v), () => undefined);
    return () => {
      live = false;
    };
  }, [again]);
  return [value, setValue];
}

/** Work begun by a press: one thing at a time, what went wrong said in the corner, and a word when it is done. */
export function useAct(): [boolean, (work: () => Promise<unknown>, done?: string) => Promise<boolean>] {
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) toast(done);
      return true;
    } catch (err) {
      showError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [busy, act];
}

export interface AskBox {
  id: string;
  name: string;
  help?: string;
  secret?: boolean;
  value?: string;
  placeholder?: string;
  optional?: boolean;
}
/** A few words asked for together and sent with one button (a passphrase, a server and its password). What went wrong is
 *  said under them, and what was typed stays. */
export function Ask({ boxes, ok, run, children }: { boxes: AskBox[]; ok: string; run(typed: Record<string, string>): Promise<unknown>; children?: ReactNode }) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const now = Object.fromEntries(boxes.map((b) => [b.id, typed[b.id] ?? b.value ?? '']));
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWrong('');
    try {
      await run(now);
      setTyped({});
    } catch (err) {
      setWrong(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="set-ask" onSubmit={(e) => void send(e)}>
      {boxes.map((b) => (
        <Field key={b.id} name={b.name} help={b.help}>
          <input className="d-box" type={b.secret ? 'password' : 'text'} value={now[b.id]} placeholder={b.placeholder} autoComplete={b.secret ? 'new-password' : 'off'} spellCheck={false} onChange={(e) => setTyped((t) => ({ ...t, [b.id]: e.target.value }))} />
        </Field>
      ))}
      <div className="set-ask-acts">
        <Btn kind="main" type="submit" disabled={busy || boxes.some((b) => !b.optional && !now[b.id].trim())}>{busy ? 'One moment' : ok}</Btn>
        {children}
      </div>
      {wrong && <p className="set-wrong" role="alert">{wrong}</p>}
    </form>
  );
}

/** Folders named one by one, each put back with a press. */
export function Folders({ list, back, add, name = '' }: { list: string[]; back(folder: string): void; add?(folder: string): void; name?: string }) {
  const folders = useApp((s) => s.folders).filter((f) => !list.includes(f));
  return (
    <div className="set-folders">
      {list.map((f) => <span key={f}>{f} <Btn kind="quiet" onClick={() => back(f)}>Bring back</Btn></span>)}
      {add && <Choice name={name} value="" disabled={!folders.length} of={[['', name], ...folders.map((f) => [f, f] as const)]} onChange={(f) => f && add(f)} />}
    </div>
  );
}

/** The keys for something: press it, then the keys wanted. Escape, Tab or going elsewhere leaves them as they were. */
export function Combo({ name, keys, onKeys }: { name: string; keys: string; onKeys(combo: string): void }) {
  const [asking, setAsking] = useState('');
  useEffect(() => {
    if (!asking) return;
    const press = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const combo = e.key === 'Escape' ? '' : comboFromEvent(e);
      if (combo === null) return;
      if (combo && !spareKeys(combo)) return setAsking('Hold Ctrl or Alt as well');
      setAsking('');
      if (combo) onKeys(combo);
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [asking, onKeys]);
  return (
    <button type="button" className={`set-combo${asking ? ' keys-recording' : ''}`} title="Change its keys" aria-label={asking || `${name}: ${keys || 'no keys'}. Change`} onClick={() => setAsking(asking ? '' : 'Press the keys, or Esc')} onBlur={() => setAsking('')}>
      {asking ? asking : keys ? <kbd>{keys}</kbd> : 'Set keys'}
    </button>
  );
}

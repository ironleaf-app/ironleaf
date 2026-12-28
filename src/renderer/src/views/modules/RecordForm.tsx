// A record's form: one slip of paper for every kind of record a pack keeps (a bill, a supplier, a server).
// `openRecordForm` asks; the first mounted host draws it.

import { useEffect, useId, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isoOf } from '../../../../shared/capture';
import { joinNames } from '../../../../shared/words';
import type { IconName } from '../../components/Icon';
import { Btn, Field, PickOne, Slip, Switch, Tool } from '../../desk/kit/parts';
import { errorMessage } from '../../lib/errors';
import { useLeaving } from '../../lib/useLeaving';

export type FormKind = 'text' | 'money' | 'number' | 'date' | 'choice' | 'toggle' | 'segment' | 'secret' | 'files' | 'vendor';

export interface RecordFormField {
  key: string;
  label: string;
  kind: FormKind;
  options?: string[];
  optionLabels?: Record<string, string>;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  value?: string | boolean | string[];
  /** Takes the whole row (words, a note). */
  wide?: boolean;
  /** Shown only when this says so (a CV's version only for a CV). */
  show?(values: FormValues): boolean;
  /** A choice that also takes words of the person's own ("Something else"). */
  own?: boolean;
}
export type FormValues = Record<string, string | boolean | string[]>;

export interface RecordFormSpec {
  title: string;
  icon?: IconName;
  line?: string;
  fields: RecordFormField[];
  ok: string;
  /** Does it; a thrown error's words show in the form, which stays open. */
  submit(values: FormValues): Promise<void>;
}

let current: RecordFormSpec | null = null;
let hosts: number[] = [];
let last = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function openRecordForm(spec: RecordFormSpec): void {
  current = spec;
  emit();
}
const closeForm = () => {
  current = null;
  emit();
};

export function RecordFormHost() {
  const [me] = useState(() => ++last);
  useEffect(() => {
    hosts = [...hosts, me];
    emit();
    return () => {
      hosts = hosts.filter((h) => h !== me);
      emit();
    };
  }, [me]);
  const mine = useSyncExternalStore(listen, () => hosts[0] === me);
  const held = useLeaving(useSyncExternalStore(listen, () => current), 160);
  if (!mine || !held.value) return null;
  return createPortal(<FormSlip key={held.value.title} spec={held.value} open={!held.leaving} />, document.getElementById('root') ?? document.body);
}

const OWN = '\u0000own';
const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const start = (f: RecordFormField) => f.value ?? (f.kind === 'toggle' ? false : f.kind === 'files' ? [] : f.kind === 'choice' || f.kind === 'segment' ? (f.options?.[0] ?? '') : '');

function FormSlip({ spec, open }: { spec: RecordFormSpec; open: boolean }) {
  const [values, setValues] = useState<FormValues>(() => Object.fromEntries(spec.fields.map((f) => [f.key, start(f)])));
  const [problem, setProblem] = useState<{ key?: string; words: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: string, v: string | boolean | string[]) => {
    setValues((x) => ({ ...x, [key]: v }));
    if (problem?.key === key) setProblem(null);
  };
  const fields = spec.fields.filter((f) => !f.show || f.show(values));
  const needed = fields.filter((f) => f.required);

  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    for (const f of fields) {
      const v = values[f.key];
      if (f.required && (typeof v === 'string' ? !v.trim() : Array.isArray(v) && !v.length)) return setProblem({ key: f.key, words: `${f.label} is needed.` });
      if ((f.kind === 'money' || f.kind === 'number') && typeof v === 'string' && v.trim() && !Number.isFinite(Number(v.replace(/[$,\s]/g, '')))) return setProblem({ key: f.key, words: `${f.label} should be a number, like 89.95.` });
    }
    setBusy(true);
    try {
      await spec.submit(values);
      closeForm();
    } catch (err) {
      setProblem({ words: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Slip open={open} wide={spec.fields.length > 5} name={spec.title} className="pw-form" onClose={() => open && !busy && closeForm()}>
      <form className="d-slip-in" noValidate onSubmit={(e) => void go(e)}>
        <h2>{spec.title}</h2>
        {spec.line && <p className="d-slip-say">{spec.line}</p>}
        <div className="d-form">
          {fields.map((f) => (
            <div key={f.key} data-wide={f.wide || undefined}>
              <FormField f={f} value={values[f.key]} onChange={(v) => set(f.key, v)} problem={problem?.key === f.key ? problem.words : undefined} of={spec.title} />
            </div>
          ))}
        </div>
        <div className="d-slip-acts pw-foot">
          {problem && !problem.key ? (
            <p className="d-said d-late" role="alert">{problem.words}</p>
          ) : (
            needed.length > 0 && needed.length < fields.length && <p className="d-said">Only {joinNames(needed.map((f) => `“${f.label}”`))} {needed.length > 1 ? 'are' : 'is'} needed.</p>
          )}
          <Btn kind="quiet" disabled={busy} onClick={closeForm}>Cancel</Btn>
          <Btn type="submit" kind="main" disabled={busy}>{busy ? 'Saving…' : spec.ok}</Btn>
        </div>
      </form>
    </Slip>
  );
}

function FormField({ f, value, onChange, problem, of }: { f: RecordFormField; value: FormValues[string]; onChange(v: FormValues[string]): void; problem?: string; of: string }) {
  const [own, setOwn] = useState(false);
  const [seen, setSeen] = useState(false);
  const id = useId();
  const words = typeof value === 'string' ? value : '';
  const files = Array.isArray(value) ? value : [];
  const help = problem ? <span id={`${id}-help`} className="d-late" role="alert">{problem}</span> : f.hint ? <span id={`${id}-help`}>{f.hint}</span> : undefined;
  const said = { 'aria-invalid': !!problem || undefined, 'aria-required': f.required || undefined, 'aria-describedby': help ? `${id}-help` : undefined };
  /** Several controls under one name: not a label, which would press the first of them. */
  const group = (body: ReactNode) => <div className="d-field"><span id={id}>{f.label}</span>{body}{help && <small>{help}</small>}</div>;

  if (f.kind === 'toggle') return group(<Switch on={value === true} name={f.label} onChange={onChange} />);
  if (f.kind === 'segment') return group(<PickOne name={f.label} value={words} onChange={onChange} of={(f.options ?? []).map((o) => ({ id: o, label: f.optionLabels?.[o] ?? o }))} />);
  if (f.kind === 'vendor') return group(<VendorPick name={f.label} options={f.options ?? []} value={words} onPick={onChange} said={said} />);
  if (f.kind === 'files')
    return group(
      <>
        {files.map((p) => (
          <div key={p} className="pw-with">
            <span>{fileName(p)}</span>
            <Tool icon="close" name={`Leave out ${fileName(p)}`} onClick={() => onChange(files.filter((x) => x !== p))} />
          </div>
        ))}
        <div>
          <Btn
            onClick={async () => {
              const picked = await window.nv.recmod.pickFiles(`Choose files for ${of.toLowerCase()}`).catch(() => []);
              if (picked.length) onChange([...files, ...picked].slice(0, 10));
            }}
          >
            {files.length ? 'Choose more' : 'Choose files'}
          </Btn>
        </div>
      </>,
    );
  if (f.kind === 'choice' && !own)
    return (
      <Field name={f.label} help={help}>
        <select
          className="d-box"
          {...said}
          value={words}
          onChange={(e) => {
            if (e.target.value === OWN) setOwn(true);
            onChange(e.target.value === OWN ? '' : e.target.value);
          }}
        >
          {(f.options ?? []).map((o) => <option key={o} value={o}>{f.optionLabels?.[o] ?? (o || 'None')}</option>)}
          {f.own && <option value={OWN}>Something else</option>}
        </select>
      </Field>
    );

  const box = (
    <input
      className="d-box"
      {...said}
      autoFocus={own}
      aria-label={f.kind === 'date' || f.kind === 'secret' ? f.label : undefined}
      type={f.kind === 'date' ? 'date' : f.kind === 'secret' && !seen ? 'password' : 'text'}
      inputMode={f.kind === 'money' ? 'decimal' : f.kind === 'number' ? 'numeric' : undefined}
      autoComplete="off"
      spellCheck={f.kind === 'text'}
      value={words}
      placeholder={f.placeholder ?? (f.kind === 'money' ? '0.00' : undefined)}
      max={f.kind === 'date' ? '2099-12-31' : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  );
  if (f.kind === 'date') return group(<div className="pw-with">{box}{!words && <Btn kind="quiet" onClick={() => onChange(isoOf(new Date()))}>Today</Btn>}</div>);
  if (f.kind === 'secret') return group(<div className="pw-with">{box}<Tool icon="eye" name={seen ? 'Hide it' : 'Show it'} aria-pressed={seen} onClick={() => setSeen(!seen)} /></div>);
  return <Field name={f.label} help={help}>{box}</Field>;
}

/** A supplier's name, typed: an exact one is used as it is, near ones are a press away, and anything else is said to be
 *  new before it is made. */
function VendorPick({ name, options, value, onPick, said }: { name: string; options: string[]; value: string; onPick(name: string): void; said: object }) {
  const [text, setText] = useState(value);
  const names = options.filter(Boolean);
  const typed = text.trim();
  const same = (o: string) => o.toLowerCase() === typed.toLowerCase();
  const exact = names.find(same);
  const near = exact || !typed ? [] : names.filter((o) => o.toLowerCase().includes(typed.toLowerCase())).slice(0, 5);
  const take = (next: string) => {
    setText(next);
    onPick(names.find((o) => o.toLowerCase() === next.trim().toLowerCase()) ?? next);
  };
  return (
    <>
      <input className="d-box" {...said} aria-label={name} autoComplete="off" spellCheck={false} value={text} placeholder="Their name" onChange={(e) => take(e.target.value)} />
      {typed && (
        <small role="status">
          {exact ? (
            `Uses ${exact}.`
          ) : near.length ? (
            <>
              Did you mean{' '}
              {near.map((o) => <button key={o} type="button" className="d-link" onClick={() => take(o)}>{o}</button>)}? Otherwise “{typed}” is a new supplier.
            </>
          ) : (
            `“${typed}” is a new supplier.`
          )}
        </small>
      )}
    </>
  );
}

/** A form's value as words, a number (money and numbers: "$1,234.50" → 1234.5), or files. */
export const valueWords = (v: FormValues, k: string): string => (typeof v[k] === 'string' ? (v[k] as string).trim() : '');
export const valueNumber = (v: FormValues, k: string): number | null => {
  const s = valueWords(v, k).replace(/[$,\s]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
export const valueFiles = (v: FormValues, k: string): string[] => (Array.isArray(v[k]) ? (v[k] as string[]) : []);

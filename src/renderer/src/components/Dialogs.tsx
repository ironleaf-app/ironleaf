// Small questions, on a slip of paper: a name to type, a yes or no, one of a few choices, a few boxes to fill in. Each
// returns a promise with the answer; they are asked one at a time.

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { PROTECTED_CLASS } from '../../../shared/css-snippets';
import { Btn, Field, Slip, Tick } from '../desk/kit/parts';
import { isEnterKey } from '../lib/enterKey';
import { useLeaving } from '../lib/useLeaving';

export interface FormField {
  id: string;
  label: string;
  value?: string;
  placeholder?: string;
}
export interface FormCheck {
  id: string;
  label: string;
  hint?: ReactNode;
  value: boolean;
}
export interface FormAnswer {
  values: Record<string, string>;
  checks: Record<string, boolean>;
}
export interface Choice {
  id: string;
  label: string;
  primary?: boolean;
  danger?: boolean;
}
type Arrival = { project: string; step: string } | { project: string; step: null } | null;

interface Ask {
  id: number;
  title: string;
  message?: ReactNode;
  body(): ReactNode;
  /** Escape, or a click outside. */
  cancel(): void;
}

let queue: Ask[] = [];
let asked = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function ask<T>(title: string, message: ReactNode, none: T, body: (done: (answer: T) => void) => ReactNode): Promise<T> {
  return new Promise((resolve) => {
    const entry: Ask = { id: ++asked, title, message, body: () => null, cancel: () => done(none) };
    const done = (answer: T) => {
      if (!queue.includes(entry)) return;
      queue = queue.filter((q) => q !== entry);
      emit();
      resolve(answer);
    };
    entry.body = () => body(done);
    queue = [...queue, entry];
    emit();
  });
}

/** The way out, then what goes ahead, last. */
const Acts = ({ no = 'Cancel', out, children }: { no?: string; out(): void; children: ReactNode }) => (
  <div className="d-slip-acts">
    <Btn kind="quiet" onClick={out}>{no}</Btn>
    {children}
  </div>
);

function One({ value: start, placeholder, ok, select, password, done }: { value: string; placeholder?: string; ok: string; select?: [number, number]; password?: boolean; done(v: string | null): void }) {
  const [value, setValue] = useState(start);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (select) box.current?.setSelectionRange(select[0], select[1]);
    else box.current?.select();
  }, []);
  return (
    <>
      <input ref={box} data-first className="d-box" aria-labelledby="d-asks" type={password ? 'password' : 'text'} autoComplete={password ? 'current-password' : 'off'} spellCheck={false} value={value} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => isEnterKey(e) && value.trim() && done(value.trim())} />
      <Acts out={() => done(null)}>
        <Btn kind="main" disabled={!value.trim()} onClick={() => done(value.trim())}>{ok}</Btn>
      </Acts>
    </>
  );
}
export function prompt(title: string, o: { message?: string; value?: string; placeholder?: string; ok?: string; select?: [number, number]; password?: boolean } = {}): Promise<string | null> {
  return ask<string | null>(title, o.message, null, (done) => <One value={o.value ?? ''} placeholder={o.placeholder} ok={o.ok ?? 'OK'} select={o.select} password={o.password} done={done} />);
}

export function confirm(title: string, o: { message?: ReactNode; ok?: string; danger?: boolean } = {}): Promise<boolean> {
  return ask(title, o.message, false, (done) => (
    <Acts out={() => done(false)}>
      <Btn data-first kind={o.danger ? 'danger-main' : 'main'} onClick={() => done(true)}>{o.ok ?? 'OK'}</Btn>
    </Acts>
  ));
}

export function choose(title: string, options: Choice[], message?: ReactNode): Promise<string | null> {
  return ask<string | null>(title, message, null, (done) => (
    <Acts out={() => done(null)}>
      {[...options].sort((a, b) => Number(!!a.primary) - Number(!!b.primary)).map((c, i) => (
        <Btn key={c.id} data-first={c.primary || (i === 0 && !options.some((x) => x.primary)) || undefined} kind={c.danger ? 'danger' : c.primary ? 'main' : undefined} onClick={() => done(c.id)}>{c.label}</Btn>
      ))}
    </Acts>
  ));
}

function Many({ placeholder, ok, done }: { placeholder?: string; ok: string; done(v: string | null): void }) {
  const [value, setValue] = useState('');
  return (
    <>
      <textarea data-first className="d-box" aria-labelledby="d-asks" rows={7} value={value} placeholder={placeholder} spellCheck onChange={(e) => setValue(e.target.value)} />
      <Acts out={() => done(null)}>
        <Btn kind="main" disabled={!value.trim()} onClick={() => done(value.trim())}>{ok}</Btn>
      </Acts>
    </>
  );
}
export function multiline(title: string, o: { message?: string; placeholder?: string; ok?: string } = {}): Promise<string | null> {
  return ask<string | null>(title, o.message, null, (done) => <Many placeholder={o.placeholder} ok={o.ok ?? 'Save it'} done={done} />);
}

function Boxes({ fields, checks: ticks, ok, done }: { fields: FormField[]; checks: FormCheck[]; ok: string; done(v: FormAnswer | null): void }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.id, f.value ?? ''])));
  const [checks, setChecks] = useState<Record<string, boolean>>(() => Object.fromEntries(ticks.map((c) => [c.id, c.value])));
  const give = () => done({ values, checks });
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isEnterKey(e) || (e.target as HTMLElement).tagName !== 'INPUT') return;
    e.preventDefault();
    give();
  };
  return (
    <div style={{ display: 'contents' }} onKeyDown={onKey}>
      {fields.map((f, i) => (
        <Field key={f.id} name={f.label}>
          <input data-first={i === 0 || undefined} className="d-box" value={values[f.id] ?? ''} placeholder={f.placeholder} spellCheck onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))} />
        </Field>
      ))}
      {ticks.map((c) => (
        <div key={c.id} className="d-row">
          <Tick on={!!checks[c.id]} name={c.label} onChange={(on) => setChecks((v) => ({ ...v, [c.id]: on }))} />
          <div className="d-row-main">
            <p>{c.label}</p>
            {c.hint && <small>{c.hint}</small>}
          </div>
        </div>
      ))}
      <Acts out={() => done(null)}>
        <Btn kind="main" onClick={give}>{ok}</Btn>
      </Acts>
    </div>
  );
}
/** A few named boxes (and ticks) asked at once. Boxes may be left empty. */
export function form(title: string, o: { message?: ReactNode; fields: FormField[]; checks?: FormCheck[]; ok?: string }): Promise<FormAnswer | null> {
  return ask<FormAnswer | null>(title, o.message, null, (done) => <Boxes fields={o.fields} checks={o.checks ?? []} ok={o.ok ?? 'OK'} done={done} />);
}

function Landed({ projects, all, picked: start, done }: { projects: { path: string; name: string; why: string }[]; all: { path: string; name: string }[]; picked: string; done(v: Arrival): void }) {
  const [picked, setPicked] = useState(start);
  const [step, setStep] = useState('');
  return (
    <>
      <Field name="Project" help={projects.find((p) => p.path === picked)?.why}>
        <select className="d-box" value={picked} onChange={(e) => setPicked(e.target.value)}>
          <option value="" disabled>Choose a project</option>
          {projects.map((p) => <option key={p.path} value={p.path}>{p.name}</option>)}
          {all.filter((p) => !projects.some((x) => x.path === p.path)).map((p) => <option key={p.path} value={p.path}>{p.name}</option>)}
        </select>
      </Field>
      <Field name="Next step" help="Leave it empty to file it and nothing more.">
        <input data-first className="d-box" value={step} placeholder="What needs doing?" spellCheck onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => isEnterKey(e) && picked && done({ project: picked, step: step.trim() || null } as Arrival)} />
      </Field>
      <Acts no="Not now" out={() => done(null)}>
        <Btn kind="main" disabled={!picked} onClick={() => done({ project: picked, step: step.trim() || null } as Arrival)}>File it</Btn>
      </Acts>
    </>
  );
}
/** The one question when an email or a PDF lands: which project, and what is the next step. */
export function arrivalQuestion(title: string, from: string, projects: { path: string; name: string; why: string }[], all: { path: string; name: string }[], picked: string): Promise<Arrival> {
  return ask<Arrival>('Where does this belong?', from ? `${title}, from ${from}` : title, null, (done) => <Landed projects={projects} all={all} picked={picked} done={done} />);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function DialogHost() {
  const now = useSyncExternalStore(subscribe, () => queue[0] ?? null);
  const held = useLeaving(now, 160);
  const show = held.value;
  const slip = useRef<HTMLDivElement>(null);
  // Opening a slip puts the keys on its first button, the one that leaves. They belong on the words to type, or on the
  // button that does it, so that Enter does it.
  useEffect(() => slip.current?.querySelector<HTMLElement>('[data-first]')?.focus(), [show?.id]);
  if (!show) return null;
  return (
    <Slip key={show.id} className={PROTECTED_CLASS} open={!held.leaving} name={show.title} onClose={() => !held.leaving && show.cancel()}>
      <div ref={slip} className="d-slip-in">
        <h2 id="d-asks">{show.title}</h2>
        {show.message && <div className="d-slip-say">{show.message}</div>}
        {show.body()}
      </div>
    </Slip>
  );
}

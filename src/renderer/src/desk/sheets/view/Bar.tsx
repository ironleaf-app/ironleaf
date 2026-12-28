// The row above a view: words that say what is on, each opening what changes it, and the sentence its filters read as.

import { useId, useState, type ReactNode } from 'react';
import { readDay, isoDay, dayLabel } from '../../../../../shared/days';
import { formulaProblem } from '../../../../../shared/formula';
import { Btn, Tool } from '../../kit/parts';
import { NUMERIC, type Kind } from './book';

/** A word on the bar that opens a small sheet under it. The platform keeps it on top, closes it and gives focus back. */
export function Pop({ words, name, children }: { words: ReactNode; name: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="d-pick" popoverTarget={id} aria-expanded={open} title={name}>{words}</button>
      <div id={id} popover="auto" className="rc-pop" role="dialog" aria-label={name} onToggle={(e) => setOpen(e.newState === 'open')}>{open && children}</div>
    </>
  );
}

export interface FieldOf {
  key: string;
  label: string;
  kind: Kind;
  /** What it holds already, most used first. */
  values: string[];
}
export interface Test {
  field: string;
  op: string;
  value: string;
}

/** One filter in words: "status is open". A formula says itself. */
export function testWords(t: Test, fields: FieldOf[], words: (op: string, f?: FieldOf) => string, bare: (op: string) => boolean): string {
  const f = fields.find((x) => x.key === t.field);
  if (!t.field) return t.value || 'a formula';
  const day = f?.kind === 'date' && t.value ? (/^today$/i.test(t.value) ? 'today' : (d => d ? dayLabel(d) : t.value)(readDay(t.value))) : t.value;
  return `${(f?.label ?? t.field).toLowerCase()} ${words(t.op, f) ?? t.op}${bare(t.op) ? '' : ` ${day || 'anything'}`}`;
}
export const listWords = (all: string[]): string => (all.length > 2 ? `${all[0]} and ${all.length - 1} more` : all.join(' and '));

/** "Show those where status is open and owner is Sam", each part changed where it stands. `except` is what is left out without a filter. */
export function Tests({ tests, fields, ops, words, bare, onChange, what, except, dated, children }: { tests: Test[]; fields: FieldOf[]; ops(f: FieldOf | undefined): readonly string[]; words(op: string, f?: FieldOf): string; bare(op: string): boolean; onChange(next: Test[]): void; what: string; except?: string; /** Days are kept as they fall, so today means this one. */ dated?: boolean; children?: ReactNode }) {
  const id = useId();
  const set = (i: number, t: Test | null) => onChange(t ? tests.map((x, j) => (j === i ? t : x)) : tests.filter((_, j) => j !== i));
  const first = fields.find((f) => f.kind === 'status') ?? fields[0];
  return (
    <>
      <p className="rc-pop-say">{tests.length ? `Only ${what} where` : `Every one of the ${what} shows${except ? `, except ${except}` : ''}.`}</p>
      {tests.map((t, i) => {
        const f = fields.find((x) => x.key === t.field);
        const can = ops(f);
        return (
          <div key={i} className="rc-test">
            <select className="d-box" aria-label="Which" autoFocus={!i} value={t.field} onChange={(e) => {
              const next = fields.find((x) => x.key === e.target.value);
              set(i, { field: e.target.value, op: ops(next).includes(t.op) ? t.op : ops(next)[0], value: '' });
            }}>
              {fields.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              {!f && <option value={t.field}>{t.field}</option>}
            </select>
            <select className="d-box" aria-label="How" value={t.op} onChange={(e) => set(i, { ...t, op: e.target.value })}>
              {can.map((op) => <option key={op} value={op}>{words(op, f)}</option>)}
              {!can.includes(t.op) && <option value={t.op}>{words(t.op, f) ?? t.op}</option>}
            </select>
            {bare(t.op) ? <span /> : f?.kind === 'date' ? (
              <DayBox value={t.value} dated={dated} onChange={(value) => set(i, { ...t, value })} />
            ) : (
              <>
                <input className="d-box" aria-label="What" inputMode={f && NUMERIC.has(f.kind) ? 'decimal' : undefined} value={t.value} list={`${id}-${i}`} spellCheck={false} placeholder={t.field ? undefined : 'price > 10 and not done'} title={(!t.field && formulaProblem(t.value)) || undefined} aria-invalid={!t.field && !!t.value && !!formulaProblem(t.value)} onChange={(e) => set(i, { ...t, value: e.target.value })} />
                <datalist id={`${id}-${i}`}>{f?.values.slice(0, 40).map((v) => <option key={v} value={v} />)}</datalist>
              </>
            )}
            <Tool icon="close" name="Take this one off" onClick={() => set(i, null)} />
          </div>
        );
      })}
      <div className="rc-pop-acts">
        <Btn autoFocus={!tests.length} onClick={() => first && onChange([...tests, { field: first.key, op: ops(first)[0], value: first.values[0] ?? '' }])}>{tests.length ? 'And another' : 'Show only some'}</Btn>
        {tests.length > 0 && <Btn kind="quiet" onClick={() => onChange([])}>Show every one</Btn>}
        <span className="d-gap" />
        {children}
      </div>
    </>
  );
}

/** A day typed in words ("today", "fri", "24 dec"), kept as it is meant: today stays today. */
function DayBox({ value, dated, onChange }: { value: string; dated?: boolean; onChange(next: string): void }) {
  const [text, setText] = useState(/^today$/i.test(value) ? 'Today' : (d => d ? dayLabel(d) : value)(readDay(value)));
  const keep = () => {
    const d = readDay(text);
    if (!dated && /^today$/i.test(text.trim())) onChange('today');
    else if (d) onChange(isoDay(d)), setText(dayLabel(d));
    else if (!text.trim()) onChange('');
  };
  return <input className="d-box" aria-label="What day" placeholder="Today, Fri, 24 Dec" value={text} spellCheck={false} aria-invalid={!!text.trim() && !readDay(text)} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />;
}

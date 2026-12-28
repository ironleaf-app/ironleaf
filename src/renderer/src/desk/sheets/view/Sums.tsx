// The two slips a worked-out column is made on: a formula over a thing's own values, or a rollup of one field across what
// it links to. Both show what they come to for the first few before they are kept.

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { formulaProblem, isFault, runFormula } from '../../../../../shared/formula';
import { computeFormulas, ROLLUP_OP_WORDS, ROLLUP_OPS, valueOf, valueText, type RollupDef, type RollupOp, type ViewRow } from '../../../../../shared/views';
import { showError } from '../../../state/store';
import { Btn, Field, Slip } from '../../kit/parts';

type Tried = { name: string; value: unknown }[];
interface Ask {
  /** Its name now; none for a new one. */
  name?: string;
  /** What the rows are: "notes", "bills". */
  many: string;
  drop?(): void;
}
export interface FormulaAsk extends Ask {
  expr: string;
  fields: { key: string; label: string }[];
  /** The view's other formulas. */
  others: string[];
  try(expr: string): Tried;
  /** Throws in plain words when it can't be kept. */
  keep(name: string, expr: string): void;
}
export interface RollupAsk extends Ask {
  now?: RollupDef;
  /** What can be followed, the ones holding links first. */
  relations: { key: string; label: string }[];
  fields: { key: string; label: string }[];
  try(rollup: RollupDef): Tried;
  keep(name: string, rollup: RollupDef): void;
}

/** What a formula comes to on some rows, the view's other formulas worked out first since it may use them. */
export const tryFormula = (rows: ViewRow[], others: Record<string, string>, expr: string): Tried =>
  rows.map((r) => {
    const row = { ...r, computed: computeFormulas(r, others) };
    const file = { title: r.title, folder: r.folder, modified: r.mtime, tags: r.tags } as Record<string, unknown>;
    return { name: r.title, value: runFormula(expr, { prop: (n) => valueOf(row, n), file: ((f: string) => file[f] ?? r.path) as never, formula: (n) => valueOf(row, `formula.${n}`), now: new Date() }) };
  });

const ONE_WORD = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const FUNCTIONS: [put: string, example: string][] = [
  ['if(', 'if(done, "Yes", "No")'],
  ['concat(', 'concat(owner, ", ", status)'],
  ['round(', 'round(price * 1.1, 2)'],
  ['daysBetween(', 'daysBetween(today(), due)'],
  ['dateAdd(', 'dateAdd(due, 2, "weeks")'],
  ['today()', 'today()'],
  ['now()', 'now()'],
  ['min(', 'min(a, b)'],
  ['max(', 'max(a, b)'],
  ['length(', 'length(tags)'],
  ['contains(', 'contains(tags, "urgent")'],
  ['empty(', 'empty(owner)'],
  ['lower(', 'lower(status)'],
  ['upper(', 'upper(code)'],
];

function says(v: unknown): ReactNode {
  if (isFault(v)) return <span className="d-late">{v.reason}</span>;
  if (v === null || v === undefined || v === '') return <span className="rc-none">Nothing</span>;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return v.toLocaleString('en-AU', { maximumFractionDigits: 4 });
  return Array.isArray(v) ? v.map((x) => valueText(x)).join(', ') : valueText(v);
}

function Kept({ ask, title, say, can, onKeep, onClose, tried, children, after }: { ask: Ask; title: string; say: string; can: boolean; onKeep(): void; onClose(): void; tried: ReactNode; children: ReactNode; after?: ReactNode }) {
  const keep = () => {
    if (!can) return;
    try {
      onKeep();
      onClose();
    } catch (err) {
      showError(err);
    }
  };
  return (
    <Slip wide onClose={onClose} name={title}>
      <form
        className="d-slip-in"
        onSubmit={(e) => (e.preventDefault(), keep())}
        onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (e.preventDefault(), keep())}
      >
        <h2>{title}</h2>
        <p className="d-slip-say">{say}</p>
        {children}
        <div className="rc-tried" role="status">{tried}</div>
        {after}
        <div className="d-slip-acts">
          {ask.drop && <Btn kind="danger" onClick={() => (ask.drop!(), onClose())}>Remove the column</Btn>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <button type="submit" className="d-btn" data-kind="main" disabled={!can}>{ask.name ? 'Keep the change' : 'Add the column'}</button>
        </div>
      </form>
    </Slip>
  );
}

const Tried = ({ rows, many }: { rows: Tried; many: string }) =>
  rows.length ? (
    <table className="d-table">
      <thead><tr><th scope="col">For the first {many}</th><th scope="col">It comes to</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}><td>{r.name}</td><td>{says(r.value)}</td></tr>)}</tbody>
    </table>
  ) : (
    <p className="d-said">What it comes to for the first few {many} shows here.</p>
  );

export function FormulaSlip({ ask, onClose }: { ask: FormulaAsk; onClose(): void }) {
  const [name, setName] = useState(ask.name ?? '');
  const [expr, setExpr] = useState(ask.expr);
  const box = useRef<HTMLTextAreaElement>(null);
  const problem = expr.trim() ? formulaProblem(expr) : null;
  const tried = useMemo(() => (expr.trim() && !problem ? ask.try(expr) : []), [expr, problem, ask]);
  const put = (words: string) => {
    const el = box.current!;
    el.focus();
    el.setRangeText(words, el.selectionStart, el.selectionEnd, 'end');
    setExpr(el.value);
  };
  const Words = ({ of, name: group }: { of: [put: string, words: string, title?: string][]; name: string }) =>
    of.length > 0 && (
      <div role="group" aria-label={group}>
        <span>{group}</span>
        {of.map(([p, words, title]) => <button key={p} type="button" className="d-link" title={title ?? `Put in ${p}`} onClick={() => put(p)}>{words}</button>)}
      </div>
    );
  return (
    <Kept
      ask={ask}
      title={ask.name ? `The formula for ${ask.name}` : 'A column worked out by a formula'}
      say="It is worked out for each one from its other values, and can be sorted, filtered and grouped like any column."
      can={!!name.trim() && !!expr.trim() && !problem}
      onKeep={() => ask.keep(name, expr)}
      onClose={onClose}
      tried={problem ? <p className="d-late">{problem}</p> : <Tried rows={tried} many={ask.many} />}
      after={
        <div className="rc-words">
          <Words name="Values" of={[...ask.fields.slice(0, 30).map((f): [string, string] => [/^file\./.test(f.key) || ONE_WORD.test(f.key) ? f.key : `note[${JSON.stringify(f.key)}]`, f.label])]} />
          <Words name="Formulas" of={ask.others.map((n) => [ONE_WORD.test(n) ? `formula.${n}` : `formula[${JSON.stringify(n)}]`, n])} />
          <Words name="Functions" of={FUNCTIONS.map(([p, example]) => [p, p.replace(/\(\)?$/, ''), example])} />
          <p className="d-said">Work with + - * and /, compare with {'< > ='}, join with and, or, not. Words go in quotes. A day moves on: due + "1 week".</p>
        </div>
      }
    >
      <Field name="Name"><input className="d-box" value={name} autoFocus={!ask.name} placeholder="Days left" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.ctrlKey && (e.preventDefault(), box.current?.focus())} /></Field>
      <Field name="Formula"><textarea ref={box} className="d-box rc-code" value={expr} autoFocus={!!ask.name} spellCheck={false} placeholder="daysBetween(today(), due)" aria-invalid={!!problem} onChange={(e) => setExpr(e.target.value)} /></Field>
    </Kept>
  );
}

const HELP: Record<RollupOp, string> = {
  sum: 'Adds the numbers up.',
  count: 'How many of them have it. Pick Name to count them all.',
  average: 'The average of the numbers.',
  min: 'The smallest number, the first day, or the first word.',
  max: 'The largest number, the last day, or the last word.',
  list: 'Every value, one after another.',
};

export function RollupSlip({ ask, onClose }: { ask: RollupAsk; onClose(): void }) {
  const [name, setName] = useState(ask.name ?? '');
  const [relation, setRelation] = useState(ask.now?.relation ?? ask.relations[0]?.key ?? '');
  const [field, setField] = useState(ask.now?.field ?? '');
  const [op, setOp] = useState<RollupOp>(ask.now?.op ?? 'sum');
  const tried = useMemo(() => (relation && field ? ask.try({ relation, field, op }) : []), [ask, relation, field, op]);
  return (
    <Kept
      ask={ask}
      title={ask.name ? `The rollup ${ask.name}` : 'A column added up from what each links to'}
      say="It follows a link to other notes and brings back one of their values: the hours of a project’s tasks, added up."
      can={!!name.trim() && !!relation && !!field}
      onKeep={() => ask.keep(name, { relation, field, op })}
      onClose={onClose}
      tried={ask.relations.length ? <Tried rows={tried} many={ask.many} /> : <p className="d-said">None of these link to anything yet. Give one a value holding a [[link]] to another note, then it can be followed here.</p>}
    >
      <Field name="Name"><input className="d-box" value={name} autoFocus placeholder="Total hours" onChange={(e) => setName(e.target.value)} /></Field>
      <div className="d-form">
        <Field name="Follow"><select className="d-box" value={relation} onChange={(e) => setRelation(e.target.value)}>{ask.relations.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
        <Field name="Bring back">
          <select className="d-box" value={field} onChange={(e) => setField(e.target.value)}>
            {!field && <option value="">Pick a value</option>}
            {ask.fields.filter((f) => f.key !== relation).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </Field>
        <Field name="As" help={HELP[op]}><select className="d-box" value={op} onChange={(e) => setOp(e.target.value as RollupOp)}>{ROLLUP_OPS.map((o) => <option key={o} value={o}>{ROLLUP_OP_WORDS[o]}</option>)}</select></Field>
      </div>
    </Kept>
  );
}

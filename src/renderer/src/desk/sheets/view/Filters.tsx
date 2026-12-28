// The filters of notes, in words: what each kind of value can be asked, and the sheet they are changed on.

import { FILTER_OPS, FILTER_WORDS, noValueOp, type FilterOp, type ViewFilter } from '../../../../../shared/views';
import { listWords, Tests, testWords, type FieldOf } from './Bar';

const bare = (op: string) => noValueOp(op as FilterOp);
const opsOf = (f?: FieldOf): FilterOp[] => (!f?.key ? ['matches'] : f.kind === 'date' ? ['is', 'gt', 'lt', 'empty', 'not-empty'] : f.kind === 'number' ? ['is', 'is-not', 'gt', 'lt', 'empty', 'not-empty'] : FILTER_OPS.filter((op) => !['gt', 'lt', 'matches'].includes(op)));
const sayOp = (op: string, f?: FieldOf) => (f?.kind === 'date' && op === 'gt' ? 'is after' : f?.kind === 'date' && op === 'lt' ? 'is before' : FILTER_WORDS[op as FilterOp]);
const asTest = (f: ViewFilter) => ({ field: f.prop, op: f.op, value: f.value ?? '' });

export const filterWords = (filters: ViewFilter[], fields: FieldOf[]): string => (filters.length ? `Filter: ${listWords(filters.map((f) => testWords(asTest(f), fields, sayOp, bare)))}` : 'Filter');

export const Filters = ({ filters, fields, what, onChange }: { filters: ViewFilter[]; fields: FieldOf[]; what: string; onChange(next: ViewFilter[]): void }) => (
  <Tests tests={filters.map(asTest)} fields={fields} ops={opsOf} words={sayOp} bare={bare} what={what} dated onChange={(next) => onChange(next.map((t) => ({ prop: t.field, op: t.op as FilterOp, ...(t.value ? { value: t.value } : {}) })))} />
);

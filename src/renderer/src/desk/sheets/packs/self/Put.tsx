// A value changed where it stands. Pressed, it becomes its box: Enter or leaving keeps it, Escape puts it back.

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { plainText } from '../../../../../../shared/plain-text';
import { useApp } from '../../../../state/store';
import { Pick } from '../../../kit/parts';

export function Put({ value, shown, name, kind = 'text', add = 'Add', onSave }: { value: string; shown?: ReactNode; name: string; kind?: 'text' | 'long' | 'number' | 'date' | 'time'; add?: string; onSave(next: string): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [draft, setDraft] = useState<string | null>(null);
  // The keys closed it, so they get their place back; Escape closed it, so nothing is kept.
  const keys = useRef(false);
  const undone = useRef(false);
  if (!canEdit) return <>{value ? (shown ?? value) : 'None'}</>;
  if (draft === null)
    return (
      <button
        type="button"
        className="ps-put"
        data-empty={!value || undefined}
        autoFocus={keys.current}
        title={`Change: ${name}`}
        aria-label={value ? undefined : `${add}: ${name}`}
        onClick={() => {
          keys.current = undone.current = false;
          setDraft(value);
        }}
      >
        {value ? (shown ?? value) : add}
      </button>
    );
  const box = {
    autoFocus: true,
    className: 'd-inplace ps-box',
    'data-kind': kind,
    'aria-label': name,
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      setDraft(null);
      if (!undone.current && draft.trim() !== value) onSave(draft.trim());
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement & HTMLTextAreaElement>) => {
      e.stopPropagation();
      if (e.key === 'Escape') undone.current = true;
      else if (e.key !== 'Enter' || (kind === 'long' && !e.ctrlKey && !e.metaKey)) return;
      e.preventDefault();
      keys.current = true;
      e.currentTarget.blur();
    },
  };
  return kind === 'long' ? <textarea {...box} /> : <input type={kind === 'number' ? 'text' : kind} inputMode={kind === 'number' ? 'decimal' : undefined} {...box} />;
}

/** The same for one of a few. */
export function PutOne({ value, of, name, add = 'Choose', onSave }: { value: string; of: readonly (string | { id: string; label: string })[]; name: string; add?: string; onSave(next: string): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const all = of.map((o) => (typeof o === 'string' ? { id: o, label: o } : o));
  const now = all.find((o) => o.id === value)?.label ?? value;
  if (!canEdit) return <>{now || 'None'}</>;
  return <Pick name={name} className="ps-put" data-empty={!now || undefined} menu={() => all.map((o) => ({ label: o.label, checked: o.id === value, run: () => o.id !== value && onSave(o.id) }))}>{now || add}</Pick>;
}

/** A box in a table: leaving it keeps what it says, Enter goes on to the next one. */
export function Cell({ value, name, hint, number, onSave }: { value: string; name: string; hint?: string; number?: boolean; onSave(next: string): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const Box = number ? 'input' : 'textarea';
  return (
    <Box
      key={value}
      className="ps-cell"
      data-number={number || undefined}
      defaultValue={value}
      placeholder={hint}
      aria-label={name}
      inputMode={number ? 'decimal' : undefined}
      readOnly={!canEdit}
      onBlur={(e) => e.target.value.trim() !== value && onSave(e.target.value.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.value = value;
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        const all = [...(e.currentTarget.closest('table')?.querySelectorAll<HTMLElement>('.ps-cell') ?? [])];
        const next = e.key === 'Enter' ? all[all.indexOf(e.currentTarget) + 1] : undefined;
        if (next) next.focus();
        else e.currentTarget.blur();
      }}
    />
  );
}

/** The blank last line of a table: Enter, or leaving it, keeps it as a new row once `onAdd` says there is enough. */
export function NewLine({ before, cells, after, onAdd }: { before?: ReactNode; cells: { key: string; name: string; hint?: string; number?: boolean }[]; after?: ReactNode; onAdd(said: Record<string, string>): boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [n, setN] = useState(0);
  const keys = useRef(false);
  const keep = (row: HTMLElement) => onAdd(Object.fromEntries([...row.querySelectorAll('input')].map((i) => [i.name, i.value.trim()]))) && setN(n + 1);
  if (!canEdit) return null;
  return (
    <tr
      key={n}
      className="ps-new"
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        keys.current = false;
        keep(e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        keys.current = true;
        keep(e.currentTarget);
      }}
    >
      {before}
      {cells.map((c, i) => (
        <td key={c.key} data-n={c.number || undefined}>
          <input name={c.key} className="ps-cell" data-number={c.number || undefined} placeholder={c.hint} aria-label={c.name} inputMode={c.number ? 'decimal' : undefined} autoFocus={!i && keys.current} />
        </td>
      ))}
      {after}
    </tr>
  );
}

/** Written words as they read, line by line, without the marks they are kept with. */
export const asRead = (s = ''): string => s.split('\n').map((l) => plainText(l) || l).join('\n');

/** A number as typed, or nothing. */
export const numberIn = (s: string): number | undefined => {
  const n = Number(s.replace(/[$,\s]/g, ''));
  return s.trim() && Number.isFinite(n) ? n : undefined;
};

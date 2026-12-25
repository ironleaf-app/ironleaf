// Properties above a note: each one with an editor that suits it (tags and lists as items, tick-boxes, numbers, dates,
// text), added, renamed, retyped and removed here, written back to the note's YAML so it stays plain text.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Document } from 'yaml';
import { asStrings, isMap, type PropKind } from '../../../shared/frontmatter';
import { getState, toast } from '../state/store';
import { GrowField } from './GrowField';
import { Icon, type IconName } from './Icon';
import { isEnterKey } from '../lib/enterKey';

export const KIND_ICON: Record<PropKind, IconName> = { text: 'text', list: 'list', number: 'hash', checkbox: 'task', date: 'calendar', datetime: 'calendar', tags: 'tag', aliases: 'link' };
export const KIND_NAME: Record<PropKind, string> = { text: 'Text', list: 'List', number: 'Number', checkbox: 'Tick-box', date: 'Date', datetime: 'Date and time', tags: 'Tags', aliases: 'Other names' };


export function setValue(doc: Document, key: string, value: unknown): void {
  const existing = isMap(doc.contents) ? doc.contents.items.find((p) => String((p.key as { value?: unknown })?.value ?? p.key) === key) : undefined;
  const node = doc.createNode(value);
  // A list written [a, b] stays that way.
  if (existing && typeof existing.value === 'object' && existing.value && 'flow' in existing.value && (existing.value as { flow?: boolean }).flow && typeof node === 'object' && node && 'flow' in node) (node as { flow?: boolean }).flow = true;
  if (existing) existing.value = node;
  else doc.set(key, node);
}

export function renameKey(doc: Document, from: string, to: string): void {
  if (!isMap(doc.contents)) return;
  const pair = doc.contents.items.find((p) => String((p.key as { value?: unknown })?.value ?? p.key) === from);
  if (pair) pair.key = doc.createNode(to);
}

export function convert(value: unknown, kind: PropKind): unknown {
  const first = Array.isArray(value) ? value[0] : value;
  switch (kind) {
    case 'list':
    case 'tags':
    case 'aliases':
      return asStrings(value);
    case 'number': {
      // Nothing invented (9.2 uplift F131): what cannot convert stays empty, and the retype says so.
      if (first === null || first === undefined || String(first).trim() === '') return '';
      const n = Number(first);
      return Number.isFinite(n) ? n : '';
    }
    case 'checkbox':
      return first === true || first === 'true';
    case 'date':
      return /^\d{4}-\d{2}-\d{2}/.test(String(first ?? '')) ? String(first).slice(0, 10) : '';
    case 'datetime':
      return /^\d{4}-\d{2}-\d{2}/.test(String(first ?? '')) ? String(first).slice(0, 16).replace(' ', 'T') : '';
    default:
      return first === null || first === undefined ? '' : Array.isArray(value) ? value.join(', ') : String(first);
  }
}

/** Retype a field (9.2 uplift F131), shared by the properties panel and the note inline fields: a value that
 *  cannot convert is left empty, and said so, instead of today, now or 0 appearing from nowhere. */
export function retypeValue(doc: Document, key: string, value: unknown, kind: PropKind): void {
  const next = convert(value, kind);
  const first = Array.isArray(value) ? value[0] : value;
  if (next === '' && (kind === 'number' || kind === 'date' || kind === 'datetime') && first !== null && first !== undefined && String(first).trim() !== '') {
    toast(`“${key}” had no ${kind === 'number' ? 'number' : 'date'} in it, so it was left empty.`);
  }
  setValue(doc, key, next);
}

/** A list's items (tags, other names, a list). `chip` draws an item its own way (the note page's links to notes). */
export function ListEditor({ name, items, kind, readOnly, onChange, onOpenTag, chip }: { name: string; items: string[]; kind: PropKind; readOnly: boolean; onChange(v: string[]): void; onOpenTag(tag: string): void; chip?(item: string): ReactNode | null }) {
  const [draft, setDraft] = useState('');
  const suggestions = useMemo(() => {
    if (kind !== 'tags' || !draft) return [];
    const all = new Set<string>();
    for (const n of getState().notes) for (const t of n.tags) all.add(t);
    return [...all].filter((t) => t.toLowerCase().startsWith(draft.replace(/^#/, '').toLowerCase()) && !items.includes(t)).slice(0, 6);
  }, [draft, kind, items]);
  const add = (raw: string) => {
    const value = (kind === 'tags' ? raw.replace(/^#/, '') : raw).trim();
    if (!value || items.includes(value)) return setDraft('');
    onChange([...items, value]);
    setDraft('');
  };
  return (
    <div className="prop-list">
      {items.map((item, i) => (
        <span key={`${item}-${i}`} className={`prop-item${kind === 'tags' ? ' is-tag' : ''}`}>
          {chip?.(item) ?? (
            <button className="prop-item-text" onClick={() => kind === 'tags' && onOpenTag(item)} disabled={kind !== 'tags'}>
              {kind === 'tags' ? `#${item}` : item}
            </button>
          )}
          {!readOnly && (
            <button className="prop-item-remove" title="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
              <Icon name="close" size={11} />
            </button>
          )}
        </span>
      ))}
      {!readOnly && (
        <span className="prop-add-wrap">
          <input
            className="prop-add-input"
            aria-label={`Add to ${name}`}
            value={draft}
            placeholder={items.length ? '' : 'Empty'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (isEnterKey(e) || e.key === ',') {
                e.preventDefault();
                add(draft);
              } else if (e.key === 'Backspace' && !draft && items.length) onChange(items.slice(0, -1));
            }}
            onBlur={() => draft && add(draft)}
          />
          {suggestions.length > 0 && (
            <span className="prop-suggest">
              {suggestions.map((s) => (
                <button key={s} onMouseDown={(e) => { e.preventDefault(); add(s); }}>
                  #{s}
                </button>
              ))}
            </span>
          )}
        </span>
      )}
    </div>
  );
}

export function TextEditor({ value, readOnly, onChange, autoFocus, onCancel }: { value: string; readOnly: boolean; onChange(v: string): void; autoFocus?: boolean; onCancel?(): void }) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);
  const cancelled = useRef(false);
  return (
    <GrowField
      className="prop-text"
      value={draft}
      readOnly={readOnly}
      placeholder="Empty"
      autoFocus={autoFocus}
      onFocus={() => {
        focused.current = true;
        cancelled.current = false;
      }}
      onChange={setDraft}
      onBlur={() => {
        focused.current = false;
        // Esc leaves it as it was (the draft put back may not have reached this yet).
        if (cancelled.current) {
          setDraft(value);
          onCancel?.();
          return;
        }
        if (draft !== value) onChange(draft);
        else onCancel?.();
      }}
      onEnter={(e) => e.currentTarget.blur()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}

// A list to choose from with the keys: type to narrow it, arrows to walk it, Enter to take one. Behind every "which
// note", "which folder" and "find a file".

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Slip } from '../desk/kit/parts';
import { OnDesk } from '../desk/sheets/places/parts';
import { usePickerHover } from '../lib/usePickerHover';
import { Icon, type IconName } from './Icon';

export interface PickerItem {
  id: string;
  label: ReactNode;
  detail?: string;
  hint?: ReactNode;
  icon?: IconName;
  /** In place of the icon (a file's kind). */
  lead?: ReactNode;
  /** A second line (where the words were found). */
  sub?: ReactNode;
  /** The heading above the first item that carries it. */
  section?: string;
}

/** Rows found a moment after typing, under their own heading after the list's own. */
export interface PickerMore {
  title: string;
  /** Only once this many letters are typed. */
  min?: number;
  load(query: string): Promise<PickerItem[]>;
  /** Said under the heading while it reads, or when it has nothing yet. */
  note?: ReactNode;
}

interface PickerProps {
  placeholder: string;
  items(query: string): PickerItem[];
  onPick(item: PickerItem, held: { shift: boolean; mod: boolean; alt: boolean }): void;
  /** Last in the list when it returns something ("Make a note called …"). Shift+Enter takes it, unless shiftCreatesExtra is false. */
  extraRow?(query: string): { label: string; run(): void } | null;
  shiftCreatesExtra?: boolean;
  onQueryChange?(query: string): void;
  footer?: ReactNode;
  more?: PickerMore;
  /** On its way out, for its fade. */
  leaving?: boolean;
  onClose(): void;
}

export function Picker({ placeholder, items, onPick, extraRow, shiftCreatesExtra = true, onQueryChange, footer, more, leaving, onClose }: PickerProps) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const [found, setFound] = useState<{ query: string; items: PickerItem[] }>({ query: '', items: [] });
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  const told = useRef(onQueryChange);
  told.current = onQueryChange;
  const own = items(query);
  const rows = [...own, ...(more && found.query === query.trim() ? found.items : [])];
  const extra = extraRow?.(query) ?? null;
  const count = rows.length + (extra ? 1 : 0);

  useEffect(() => {
    setAt(0);
    told.current?.(query);
  }, [query]);
  useEffect(() => setAt((i) => Math.min(i, Math.max(0, count - 1))), [count]);
  useEffect(() => {
    const q = query.trim();
    if (!more || q.length < (more.min ?? 2)) return setFound({ query: q, items: [] });
    let live = true;
    const wait = setTimeout(() => more.load(q).then((r) => live && setFound({ query: q, items: r }), () => live && setFound({ query: q, items: [] })), 180);
    return () => {
      live = false;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words alone decide
  }, [query]);
  const hover = usePickerHover(list, '[aria-selected="true"]', at, setAt);
  const take = (i: number, held: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) => (i < rows.length ? onPick(rows[i], { shift: held.shiftKey, mod: held.ctrlKey || held.metaKey, alt: held.altKey }) : extra?.run());
  /** What an item is, in more than a few words, goes under its name; a folder or a word or two stands at the right. */
  const long = (x: ReactNode) => typeof x === 'string' && x.length > 34 && !x.includes('/');
  const row = (i: number, name: ReactNode, item?: PickerItem) => (
    <button key={i} type="button" role="option" tabIndex={-1} id={`${listId}-${i}`} aria-selected={i === at} onMouseMove={() => hover(i)} onClick={(e) => take(i, e)}>
      {item?.lead ?? (item?.icon && <Icon name={item.icon} size={16} />)}
      <span>
        <b>{name}</b>
        {[item?.sub, long(item?.detail) && item!.detail, long(item?.hint) && item!.hint].map((words, k) => words && <small key={k}>{words}</small>)}
      </span>
      {item?.detail && !long(item.detail) && <small>{item.detail.replaceAll('/', ' / ')}</small>}
      {item?.hint && !long(item.hint) && <small>{item.hint}</small>}
    </button>
  );
  return (
    <OnDesk>
      <Slip open={!leaving} className="sl-pick" name={placeholder} onClose={onClose}>
        <input
          autoFocus
          value={query}
          role="combobox"
          aria-label={placeholder}
          aria-controls={listId}
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={at < count ? `${listId}-${at}` : undefined}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            const step = e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey) ? 1 : e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey) ? -1 : 0;
            if (!step && e.key !== 'Enter') return;
            e.preventDefault();
            if (step) setAt((i) => (count ? (i + step + count) % count : 0));
            else if (count) take(shiftCreatesExtra && e.shiftKey && extra ? rows.length : at, e);
          }}
        />
        <div className="d-scroll" id={listId} ref={list} role="listbox" aria-label={placeholder}>
          {rows.map((item, i) => (
            <Fragment key={item.id}>
              {item.section && rows[i - 1]?.section !== item.section && <h3>{item.section}</h3>}
              {more && i === own.length && <h3>{more.title}</h3>}
              {row(i, item.label, item)}
            </Fragment>
          ))}
          {more?.note && query.trim().length >= (more.min ?? 2) && <p>{more.note}</p>}
          {extra && row(rows.length, extra.label, { id: '', label: '', icon: 'filePlus' })}
          {!count && <p>{query.trim() ? 'Nothing is called that.' : 'There is nothing to choose from yet.'}</p>}
        </div>
        {footer && <footer>{footer}</footer>}
      </Slip>
    </OnDesk>
  );
}

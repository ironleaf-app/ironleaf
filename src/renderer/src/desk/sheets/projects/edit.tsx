// Words changed where they stand: press them; Enter keeps them, Escape puts them back.

import { useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { readDay } from '../../../../../shared/days';
import { addDays, dueDayWords, isoOf, weekOf } from '../../../../../shared/hub';
import { unmarked } from '../../../../../shared/step-marks';
import { prompt } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { renderInline, renderMarkdown, wikilinkFromClick } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { toast } from '../../../state/store';
import { Btn, Row, Rows, Tool } from '../../kit/parts';

/** Words without their marks, a tick box's own among them, for a name or a label. */
export const plain = (s: string) => unmarked(s).replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').trim();

/** Words as they read: links open, bold is bold. `block` keeps paragraphs and lists. */
export function Said({ text, from, block }: { text: string; from: string; block?: boolean }) {
  const Tag = block ? 'div' : 'span';
  return (
    <Tag
      className={block ? 'markdown pj-md' : undefined}
      onClick={(e) => {
        const target = wikilinkFromClick(e);
        if (target === null) return;
        e.preventDefault();
        e.stopPropagation();
        void A.openLink(target, from, A.whereOf(e));
      }}
      dangerouslySetInnerHTML={{ __html: block ? renderMarkdown(text, { from }) : renderInline(unmarked(text), { from }) }}
    />
  );
}

/** The box the words become. `lines` keeps more than one line: there Ctrl+Enter keeps them. */
export function Write({ value, name, lines, list, onDone }: { value: string; name: string; lines?: boolean; list?: readonly string[]; onDone(next: string | null): void }) {
  const [words, setWords] = useState(value);
  const ended = useRef(false);
  const end = (next: string | null) => {
    if (ended.current) return;
    ended.current = true;
    onDone(next === null || next.trim() === value.trim() ? null : lines ? next.trimEnd() : next.replace(/\s+/g, ' ').trim());
  };
  const props = {
    className: `d-inplace${lines ? ' pj-lines' : ''}`,
    value: words,
    autoFocus: true,
    'aria-label': name,
    onChange: (e: { target: { value: string } }) => setWords(e.target.value),
    onClick: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onBlur: () => end(words),
    onKeyDown: (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') end(null);
      else if (e.key === 'Enter' && (!lines || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        end(words);
      }
    },
  };
  if (list)
    return (
      <>
        <input {...props} list={`pj-${name}`} />
        <datalist id={`pj-${name}`}>{list.map((x) => <option key={x} value={x} />)}</datalist>
      </>
    );
  return <textarea {...props} rows={1} onFocus={(e) => e.target.setSelectionRange(value.length, value.length)} />;
}

/** One written line of a project: a decision, a risk, a date. Pressing it changes its words unless it opens something. */
export function Entry({ words, shown = words, from, name, onWords, onOpen, menu, at, ...row }: {
  words: string;
  shown?: string;
  from: string;
  /** What it is, for its box ("Decision"). */
  name: string;
  onWords?(next: string): void;
  onOpen?(e: React.MouseEvent): void;
  menu?: () => MenuItem[];
  /** Where it sits in the project ("dates:2"), so a link can land on it. */
  at: string;
  say?: ReactNode;
  facts?: ReactNode;
  aside?: ReactNode;
  late?: boolean;
  done?: boolean;
  tick?: ReactNode;
  lead?: ReactNode;
  acts?: ReactNode;
}) {
  const [writing, setWriting] = useState(false);
  const change = onWords && (() => setWriting(true));
  return (
    <Row
      {...row}
      name={writing ? <Write value={words} name={name} onDone={(next) => (setWriting(false), next && onWords?.(next))} /> : <Said text={shown} from={from} />}
      onOpen={writing ? undefined : onOpen ?? change}
      title={!onOpen && change ? 'Change the words' : undefined}
      menu={change || menu ? () => [...(change ? [{ label: 'Change the words', icon: 'pencil' as const, run: change }] : []), ...(menu?.() ?? [])] : undefined}
      data={{ 'data-item': at }}
    />
  );
}

/** A run of lines, the first few shown and the rest offered. */
export function Some<T>({ of, limit = 6, name, className, children }: { of: readonly T[]; limit?: number; name: string; className?: string; children(x: T): ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all || of.length <= limit + 1 ? of : of.slice(0, limit);
  return (
    <>
      <Rows name={name} className={className}>{shown.map(children)}</Rows>
      {shown.length < of.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {of.length}</Btn>}
    </>
  );
}

/** Lines put away under their name until asked for. */
export const Fold = ({ name, n, children }: { name: string; n: number; children: ReactNode }) => (
  <details className="pj-fold">
    <summary>{name} <span className="d-count">{n}</span></summary>
    {children}
  </details>
);

/** The empty line at the foot of a list: write on it, Enter adds it, and it is ready for the next one. Words that
 *  couldn't be saved (`onAdd` says false) come back, if nothing has been begun since. */
export function AddLine({ say, onAdd, open = false, onShut }: { say: string; onAdd(words: string): unknown; open?: boolean; onShut?(): void }) {
  const [words, setWords] = useState('');
  const dropped = useRef(false);
  const add = () => {
    const next = words.replace(/\s+/g, ' ').trim();
    if (!next) return;
    setWords('');
    void Promise.resolve(onAdd(next)).then((ok) => ok === false && setWords((now) => now || next));
  };
  return (
    <input
      className="pj-add"
      value={words}
      placeholder={say}
      aria-label={say}
      autoFocus={open}
      onChange={(e) => setWords(e.target.value)}
      onPaste={(e: ClipboardEvent) => {
        // A pasted list is as many lines.
        const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i, '').trim()).filter(Boolean);
        if (words || lines.length < 2) return;
        e.preventDefault();
        void lines.reduce<Promise<unknown>>((after, l) => after.then(() => onAdd(l)), Promise.resolve());
      }}
      onBlur={() => (dropped.current || add(), (dropped.current = false), onShut?.())}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') add();
        else if (e.key === 'Escape') {
          dropped.current = true;
          setWords('');
          e.currentTarget.blur();
        }
      }}
    />
  );
}

/** A stretch of prose, changed as it was written. */
export function Prose({ value, name, from, onSave, empty }: { value: string; name: string; from: string; onSave?(next: string): void; empty?: string }) {
  const [writing, setWriting] = useState(false);
  if (writing && onSave) return <Write value={value} name={name} lines onDone={(next) => (setWriting(false), next !== null && onSave(next))} />;
  const press = onSave && (() => !window.getSelection()?.toString() && setWriting(true));
  return (
    <div className="pj-prose" onClick={(e) => !(e.target as HTMLElement).closest('a, button') && press?.()}>
      {value.trim() ? <Said block text={value} from={from} /> : <p className="d-said">{empty}</p>}
      {press && <Tool icon="pencil" name={`Change ${name}`} size={14} onClick={() => setWriting(true)} />}
    </div>
  );
}

/** A day asked for in words; null takes it off, undefined leaves it. */
export async function askDay(title: string, had: string, clears = true): Promise<string | null | undefined> {
  const typed = await prompt(title, { value: had, message: `Friday, 24 Oct, in two weeks.${clears && had ? ' Empty takes it off.' : ''}`, ok: 'Set the day' });
  if (typed === null) return undefined;
  if (!typed.trim()) return clears && had ? null : undefined;
  const day = readDay(typed.trim());
  if (!day) {
    toast('Ironleaf can’t read that as a day. Try 24 Oct.');
    return undefined;
  }
  return isoOf(day);
}

/** The days a thing can be given. */
export function dayMenu({ today, had, set, canEdit = true }: { today: string; had: string; set(iso: string | null): void; canEdit?: boolean }): MenuItem[] {
  const monday = addDays(weekOf(today)[0], 7);
  const day = (label: string, iso: string, hint = true): MenuItem => ({ label, icon: 'calendar', disabled: !canEdit, ...(hint ? { hint: dueDayWords(iso, today) } : {}), run: () => set(iso) });
  return [
    day('Today', today, false),
    day('Tomorrow', addDays(today, 1), false),
    day('Next Monday', monday),
    day('In two weeks', addDays(today, 14)),
    { label: 'Another day', icon: 'calendar', disabled: !canEdit, run: () => void askDay('Which day?', had).then((d) => d !== undefined && set(d)) },
    ...(had ? [{ label: 'No day', icon: 'close' as const, disabled: !canEdit, run: () => set(null) }] : []),
  ];
}

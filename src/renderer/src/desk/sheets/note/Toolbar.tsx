// The bar of tools along the top of a note (9.0): what a word processor has, where anyone would look for it. It works on the
// words chosen in the note or in a table's cell; what doesn't fit a narrow sheet is under More. Every tool is also in the bar
// over chosen words, in a right click, in "/" and in Ctrl+K, by the same commands (editor/looks.ts, state/commands.ts).

import { PART_INSERTS } from '../../../parts/commands';
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { findPlain } from '../../../../../shared/plain-words';
import { TEXT_COLOURS, type Align } from '../../../../../shared/text-style';
import { Icon, type IconName } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { keysFor } from '../../../editor/keysFor';
import {
  alignLines, carrying, clearLooks, colourAgain, colourText, drawnNow, highlightAgain, highlightWith, kindNow, lastHighlight, lastTextColour, LEADS, LINE_KINDS, lookNow, pickUpLook, setLineKind,
  setLines, setLook, stepWords, toggleKind, toggleUnderline, type Now,
} from '../../../editor/looks';
import { setToolbar, useEditing } from '../../../editor/nowEditing';
import { deskIn } from '../../../editor/tableDesk';
import { stepBack, wholeOf } from '../../../editor/within';
import { HIGHLIGHT_COLOURS } from '../../../lib/highlights';
import { formatHotkey } from '../../../lib/hotkeys';
import { NOTE_FONTS } from '../../../lib/noteFont';
import { available, COMMANDS, commandContext, hotkeyOf, noteCommandUsed, runCommand, type Command } from '../../../state/commands';
import { savePrefs, usePrefs } from '../../../state/store';

/** Every tool there is, in the bar's order: a group is kept together, and goes under More together. */
export const TOOLS: readonly (readonly { id: string; name: string }[])[] = [
  [{ id: 'undo', name: 'Undo' }, { id: 'redo', name: 'Redo' }],
  [{ id: 'style', name: 'Styles' }, { id: 'font', name: 'Font' }, { id: 'size', name: 'Size' }],
  [{ id: 'bold', name: 'Bold' }, { id: 'italic', name: 'Italic' }, { id: 'underline', name: 'Underline' }, { id: 'strike', name: 'Strikethrough' }, { id: 'colour', name: 'Text colour' }, { id: 'highlight', name: 'Highlight' }],
  [{ id: 'align-left', name: 'Left' }, { id: 'align-center', name: 'Centre' }, { id: 'align-right', name: 'Right' }, { id: 'align-justify', name: 'Justify' }, { id: 'spacing', name: 'Line spacing' }],
  [{ id: 'bullets', name: 'Bulleted list' }, { id: 'numbers', name: 'Numbered list' }, { id: 'task', name: 'Tick-box' }],
  [{ id: 'link', name: 'Link' }, { id: 'picture', name: 'Picture' }, { id: 'table', name: 'Table' }, { id: 'insert', name: 'Insert' }],
  [{ id: 'copy-look', name: 'Copy a look' }, { id: 'clear', name: 'Clear formatting' }],
  [{ id: 'pages', name: 'Pages' }],
];

/** What Insert offers, by command. */
const INSERTS: (string | null)[] = ['picture-pc', 'table', 'task', 'link-note', null, 'divider', 'page-break', 'contents-list', 'fold-section', 'callout', 'quote', null, 'date', 'footnote', 'code-block', 'math-block', 'insert-mermaid', null, 'columns-2', 'synced-block', 'insert-template'];

const keep = (e: MouseEvent) => e.preventDefault();
const said = (name: string, command?: string) => {
  const keys = command && keysFor(command);
  return keys ? `${name} (${keys})` : name;
};

function T({ icon, name, command, on, wide, disabled, onPress, children, onDouble }: { icon?: IconName; name: string; command?: string; on?: boolean; wide?: boolean; disabled?: boolean; onPress(e: MouseEvent<HTMLButtonElement>): void; children?: ReactNode; onDouble?(): void }) {
  return (
    <button type="button" className="n-tool" data-wide={wide || undefined} title={said(name, command)} aria-label={name} aria-pressed={on} disabled={disabled} onMouseDown={keep} onClick={onPress} onDoubleClick={onDouble}>
      {icon && <Icon name={icon} size={17} />}
      {children}
    </button>
  );
}

/** A button that opens a small sheet under it. The words stay chosen; the platform closes it and gives the keys back. */
function Drop({ name, words, narrow, disabled, children }: { name: string; words: ReactNode; narrow?: boolean; disabled?: boolean; children(close: () => void): ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && byKey.current) (box.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? box.current?.querySelector<HTMLElement>('button, input'))?.focus();
  }, [open]);
  const walk = (e: KeyboardEvent) => {
    if (!/^Arrow|^Home$|^End$/.test(e.key) || (e.target as HTMLElement).tagName === 'INPUT') return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : at + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1);
    all[(next + all.length) % all.length]?.focus();
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <>
      <button type="button" className="n-tool" data-drop={narrow ? 'narrow' : 'wide'} popoverTarget={id} aria-haspopup="dialog" aria-expanded={open} aria-label={name} title={name} disabled={disabled} onMouseDown={keep} onClick={(e) => void (byKey.current = !e.detail)}>
        {words}
        <Icon name="chevronDown" size={12} />
      </button>
      <div ref={box} id={id} popover="auto" className="n-drop" role="dialog" aria-label={name} onToggle={(e) => setOpen(e.newState === 'open')} onKeyDown={walk}>
        {open && children(() => box.current?.hidePopover())}
      </div>
    </>
  );
}

function Swatches({ of, now, none, onPick }: { of: readonly { id: string; label: string; ink: string }[]; now?: string; none: string; onPick(id: string | undefined): void }) {
  return (
    <div className="n-swatches" role="radiogroup">
      {of.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={now === c.id} aria-label={c.label} title={c.label} onMouseDown={keep} onClick={() => onPick(c.id)} style={{ ['--c' as string]: c.ink }}>
          <i />
        </button>
      ))}
      <button type="button" className="n-none" onMouseDown={keep} onClick={() => onPick(undefined)}>{none}</button>
    </div>
  );
}

/** The size in numbers: a step either way, or typed. */
function Size({ size, view, disabled }: { size: number; view: EditorView; disabled: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const put = () => {
    const n = Math.round(Number(draft));
    setDraft(null);
    if (draft !== null && n >= 8 && n <= 96 && n !== size) setLook(view, { size: n });
    view.focus();
  };
  return (
    <span className="n-size" role="group" aria-label="Size">
      <button type="button" aria-label="Smaller" title={said('Smaller', 'smaller-words')} disabled={disabled} onMouseDown={keep} onClick={() => stepWords(view, -1)}><Icon name="minus" size={13} /></button>
      <input aria-label="Size of the words" inputMode="numeric" value={draft ?? size} disabled={disabled} onFocus={(e) => (setDraft(String(size)), e.currentTarget.select())} onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 2))} onBlur={() => setDraft(null)} onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) put();
        else if (e.key === 'Escape') (setDraft(null), view.focus());
        else return;
        e.preventDefault();
        e.stopPropagation();
      }} />
      <button type="button" aria-label="Bigger" title={said('Bigger', 'bigger-words')} disabled={disabled} onMouseDown={keep} onClick={() => stepWords(view, 1)}><Icon name="plus" size={13} /></button>
    </span>
  );
}

/** Finds any tool by saying it plainly, and does it. */
function FindTool({ view, brief }: { view: EditorView; brief?: boolean }) {
  const [asked, setAsked] = useState('');
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const found = useMemo(() => {
    if (!asked.trim()) return [];
    const ctx = commandContext();
    return findPlain(asked, COMMANDS.filter((c) => !c.aliasOf && available(c, ctx)), 9, (c) => !!c.editor);
  }, [asked]);
  const shows = open && !!asked.trim();
  useEffect(() => {
    const el = list.current;
    if (el && el.matches(':popover-open') !== shows) (shows ? el.showPopover() : el.hidePopover());
  }, [shows]);
  const run = (c: Command) => {
    setAsked('');
    setOpen(false);
    view.focus();
    noteCommandUsed(c.id);
    runCommand(c.id);
  };
  return (
    <div className="n-find-tool" data-brief={brief || undefined}>
      <Icon name="search" size={15} />
      <input type="search" role="combobox" aria-label="Find a tool" aria-expanded={shows} aria-controls={id} aria-activedescendant={shows && found[at] ? `${id}-${at}` : undefined} placeholder="Find a tool" value={asked} onChange={(e) => (setAsked(e.target.value), setAt(0), setOpen(true))} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAt((n) => (found.length ? (n + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length : 0));
        else if (e.key === 'Enter' && !e.nativeEvent.isComposing && found[at]) run(found[at]);
        else if (e.key === 'Escape') (setAsked(''), view.focus());
        else return;
        e.preventDefault();
        e.stopPropagation();
      }} />
      <ul ref={list} id={id} popover="manual" className="n-drop n-found-tools" role="listbox" aria-label="Tools">
        {found.map((c, i) => {
          const keys = hotkeyOf(c);
          return (
            <li key={c.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={keep} onMouseMove={() => setAt(i)} onClick={() => run(c)}>
              {c.icon ? <Icon name={c.icon} size={16} /> : <i />}
              <span>{c.name}</span>
              {keys && <kbd>{formatHotkey(keys)}</kbd>}
            </li>
          );
        })}
        {asked.trim() && !found.length && <li className="n-no-tool">Nothing here is called that. Try another word for it.</li>}
      </ul>
    </div>
  );
}

const ALIGNS: { id: Align; tool: string; icon: IconName; name: string }[] = [
  { id: 'left', tool: 'align-left', icon: 'alignLeft', name: 'Left' },
  { id: 'center', tool: 'align-center', icon: 'alignCenter', name: 'Centre' },
  { id: 'right', tool: 'align-right', icon: 'alignRight', name: 'Right' },
  { id: 'justify', tool: 'align-justify', icon: 'alignBoth', name: 'Justify' },
];
const INKS = TEXT_COLOURS.map((c) => ({ id: c.hex as string, label: c.label as string, ink: `var(--tx-${c.id})` }));
const MARKERS = HIGHLIGHT_COLOURS.map((c) => ({ id: c.id as string, label: c.label, ink: c.id === 'yellow' ? 'var(--hi)' : `var(--hi-${c.id})` }));
const inkOf = (hex: string) => INKS.find((c) => c.id === hex)?.ink ?? hex;

/** Which tools stand on the bar, and the way to be rid of it. */
export function toolChoices(off: readonly string[]): MenuItem[] {
  const set = (id: string) => void savePrefs({ toolbarOff: off.includes(id) ? off.filter((x) => x !== id) : [...off, id] });
  return [
    { heading: 'Tools on the bar' },
    ...TOOLS.map((group): MenuItem => ({
      label: group.length > 4 ? `${group[0].name}, ${group[1].name.toLowerCase()} and more` : group.map((t, i) => (i ? t.name.toLowerCase() : t.name)).join(', ').replace(/, ([^,]*)$/, ' and $1'),
      submenu: group.map((t) => ({ label: t.name, checked: !off.includes(t.id), run: () => set(t.id) })),
    })),
    { label: 'Find a tool', checked: !off.includes('find'), run: () => set('find') },
    { separator: true },
    { label: 'Every tool', disabled: !off.length, run: () => void savePrefs({ toolbarOff: [] }) },
    { label: 'Hide the bar', icon: 'close', run: () => void savePrefs({ toolbar: false }) },
  ];
}

export function Toolbar({ tab, free, onPaper, setNote }: { tab: string; free: boolean; onPaper: boolean; setNote(key: 'font' | 'text size', value: string | number | null): void }) {
  const desk = useEditing(tab);
  const { toolbarOff: off } = usePrefs();
  const bar = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<[number, number]>([TOOLS.length, TOOLS.length]);
  const wide = useRef<number[]>([]);
  const gap = useRef(0);
  /** "Find a tool" as its mark alone: that is often all it takes for every tool to stand in one row. */
  const [brief, setBrief] = useState(false);
  const findWide = useRef(0);

  // How many groups stand on the first row, and how many on the bar at all: one row when they fit, two on a sheet beside
  // another (every tool in sight), and only in a narrow one is anything left under More.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () => {
      row.current?.querySelectorAll<HTMLElement>(':scope > div > [data-group]').forEach((g) => {
        // With the gap before it: the first in a row has none, so the widest it has been is what counts.
        const n = Number(g.dataset.group);
        // The line before it and the room on both sides of that belong to the gap, not to the group.
        const css = getComputedStyle(g);
        const inside = (parseFloat(css.paddingInlineStart) || 0) + (parseFloat(css.borderInlineStartWidth) || 0);
        gap.current = Math.max(gap.current, (parseFloat(css.marginInlineStart) || 0) + inside);
        if (g.offsetWidth) wide.current[n] = g.offsetWidth - inside;
      });
      const css = getComputedStyle(el);
      const find = el.querySelector<HTMLElement>('.n-find-tool');
      const whole = el.clientWidth - parseFloat(css.paddingInlineStart) - parseFloat(css.paddingInlineEnd);
      if (find && !find.dataset.brief) findWide.current = find.offsetWidth;
      const room = whole - (find ? findWide.current + 12 : 0);
      const take = (from: number, space: number): number => {
        let n = from;
        for (let used = 0; n < TOOLS.length; n++) {
          used += (wide.current[n] ?? 0) + (n > from ? gap.current : 0);
          if (used > space) break;
        }
        return n;
      };
      const small = take(0, room) < TOOLS.length && take(0, whole - 46) === TOOLS.length;
      const one = small ? TOOLS.length : take(0, room);
      setBrief(small);
      // What doesn't all stand in one row leaves a fair part of itself for the next: never one tool alone under the rest.
      const first = one === TOOLS.length ? one : Math.min(TOOLS.length - 3, Math.max(1, take(0, whole)));
      let all = one === TOOLS.length ? one : take(first, room);
      if (all < TOOLS.length) all = take(first, room - 46);
      setRows((was) => (was[0] === first && was[1] === all ? was : [first, all]));
    };
    measure();
    // The bar, and each group on it: the name of a font or a kind of line is as long as it is.
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    row.current?.querySelectorAll(':scope > div > [data-group]').forEach((g) => watch.observe(g));
    return () => watch.disconnect();
  }, [off, !!desk, rows]);

  useEffect(() => setToolbar(tab, () => row.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()), [tab]);

  if (!desk || desk.view.state.readOnly) return <div ref={bar} className="n-tools" aria-hidden="true" />;
  const { view, note } = desk;
  const table = deskIn(note);
  const inCell = !!table;
  const now: Now = lookNow(view.state);
  const drawn = drawnNow(view);
  const kind = kindNow(now);
  const ink = lastTextColour();
  const marker = lastHighlight();
  const font = NOTE_FONTS.find((f) => f.value && (f.value === now.font || (!now.font && f.css.replace(/["']/g, '').startsWith(drawn.font))))?.label ?? drawn.font;
  const has = (id: string) => !off.includes(id);
  const runs = (id: string) => () => (note.focus(), runCommand(id));

  const tools: Record<string, ReactNode> = {
    undo: <T key="undo" icon="undo" name="Undo" disabled={!undoDepth(wholeOf(note).state)} onPress={() => void stepBack(note, undo)} />,
    redo: <T key="redo" icon="redo" name="Redo" disabled={!redoDepth(wholeOf(note).state)} onPress={() => void stepBack(note, redo)} />,
    style: (
      <Drop key="style" name="Styles" disabled={inCell} words={<b>{LINE_KINDS.find((k) => k.id === kind)?.name ?? `Heading ${now.heading}`}</b>}>
        {(close) => LINE_KINDS.map((k) => (
          <button key={k.id} type="button" role="menuitemradio" aria-checked={kind === k.id} className="n-style" data-kind={k.id} onMouseDown={keep} onClick={() => (setLineKind(view, k.id), close())}>{k.name}</button>
        ))}
      </Drop>
    ),
    font: (
      <Drop key="font" name="Font" words={<b>{font}</b>}>
        {(close) => (
          <>
            <div className="n-fonts">
              {NOTE_FONTS.map((f) => (
                <button key={f.label} type="button" role="menuitemradio" aria-checked={f.value ? font === f.label : false} style={{ fontFamily: f.css }} onMouseDown={keep} onClick={() => (setLook(view, { font: f.value || undefined }), close())}>{f.value ? f.label : 'The note’s own'}</button>
              ))}
            </div>
            <button type="button" className="n-drop-foot" onMouseDown={keep} onClick={(e) => openMenu(e.currentTarget, [
              { label: 'Font', submenu: NOTE_FONTS.map((f) => ({ label: f.label, run: () => (setNote('font', f.value || null), close()) })) },
              { label: 'Size', submenu: [null, 14, 15, 16, 17, 18, 20, 22, 24].map((n) => ({ label: n ? String(n) : 'As in Settings', run: () => (setNote('text size', n), close()) })) },
            ])}>For the whole note <Icon name="chevron" size={12} /></button>
          </>
        )}
      </Drop>
    ),
    size: <Size key="size" size={now.size ?? drawn.size} view={view} disabled={false} />,
    bold: <T key="bold" icon="bold" name="Bold" command="bold" on={now.bold} onPress={() => toggleKind(view, 'bold')} />,
    italic: <T key="italic" icon="italic" name="Italic" command="italic" on={now.italic} onPress={() => toggleKind(view, 'italic')} />,
    underline: <T key="underline" icon="underline" name="Underline" command="underline" on={!!now.under} onPress={() => toggleUnderline(view)} />,
    strike: <T key="strike" icon="strike" name="Strikethrough" command="strike" on={now.strike} onPress={() => toggleKind(view, 'strike')} />,
    colour: (
      <span key="colour" className="n-tool-pair">
        <T name="Text colour" command="text-colour" on={now.color === ink} onPress={() => colourAgain(view)}><span className="n-ink" style={{ ['--c' as string]: inkOf(ink) }}><Icon name="inkA" size={17} /></span></T>
        <Drop name="Choose a text colour" words={null} narrow>
          {(close) => (
            <>
              <Swatches of={INKS} now={now.color} none="No colour" onPick={(c) => (colourText(view, c), close())} />
              <label className="n-drop-foot n-own">A colour of your own <input type="color" defaultValue={now.color ?? ink} onChange={(e) => colourText(view, e.target.value.toLowerCase())} /></label>
            </>
          )}
        </Drop>
      </span>
    ),
    highlight: (
      <span key="highlight" className="n-tool-pair">
        <T name="Highlight" command="highlight" on={now.highlight === marker} onPress={() => highlightAgain(view)}><span className="n-ink" style={{ ['--c' as string]: MARKERS.find((c) => c.id === marker)?.ink ?? 'var(--hi)' }}><Icon name="highlight" size={17} /></span></T>
        <Drop name="Choose a highlight colour" words={null} narrow>
          {(close) => <Swatches of={MARKERS} now={now.highlight} none="No highlight" onPick={(c) => (highlightWith(view, c), close())} />}
        </Drop>
      </span>
    ),
    ...Object.fromEntries(ALIGNS.map((a) => [a.tool, <T key={a.id} icon={a.icon} name={a.name} command={a.tool} on={(inCell ? table?.side || 'left' : now.align ?? 'left') === a.id} disabled={inCell && a.id === 'justify'} onPress={() => (inCell ? table?.act(a.tool) : alignLines(view, a.id))} />])),
    spacing: (
      <Drop key="spacing" name="Line spacing" words={<Icon name="lead" size={17} />} narrow disabled={inCell}>
        {(close) => LEADS.map((l) => <button key={l.id} type="button" role="menuitemradio" aria-checked={now.lead === l.lead} className="n-choice" onMouseDown={keep} onClick={() => (setLines(view, { lead: l.lead }), close())}>{l.name}</button>)}
      </Drop>
    ),
    bullets: <T key="bullets" icon="list" name="Bulleted list" command="bullets" on={now.bullets} disabled={inCell} onPress={runs('bullets')} />,
    numbers: <T key="numbers" icon="numbered" name="Numbered list" command="numbers" on={now.numbers} disabled={inCell} onPress={runs('numbers')} />,
    task: <T key="task" icon="task" name="Tick-box" command="task" on={now.task} onPress={runs('task')} />,
    link: <T key="link" icon="link" name="Link" command="link" onPress={runs('link')} />,
    picture: <T key="picture" icon="image" name="Picture" command="picture-pc" onPress={runs('picture-pc')} />,
    table: <T key="table" icon="table" name={inCell ? 'This table' : 'Table'} command="table" on={inCell} onPress={(e) => (table ? openMenu(e.currentTarget, table.items()) : runCommand('table'))} />,
    insert: (
      <T key="insert" icon="plus" name="Insert" wide onPress={(e) => {
        const ctx = commandContext();
        const items = [...INSERTS, ...(PART_INSERTS.length ? [null, ...PART_INSERTS] : [])].map((id): MenuItem | null => {
          if (!id) return { separator: true };
          const c = COMMANDS.find((x) => x.id === id);
          const keys = c && hotkeyOf(c);
          return c && available(c, ctx) ? { label: c.name.replace(/^Insert (?:(?:an?|the) )?/, '').replace(/^\w/, (x) => x.toUpperCase()), icon: c.icon, hotkey: keys, run: runs(id) } : null;
        });
        openMenu(e.currentTarget, items.filter((x): x is MenuItem => !!x));
      }}>Insert</T>
    ),
    'copy-look': <T key="copy-look" icon="brush" name="Copy a look: press, then choose the words to have it" on={!!carrying()} onPress={() => pickUpLook(view)} onDouble={() => pickUpLook(view, true)} />,
    pages: (
      <T key="pages" icon="file" name="Pages" wide on={onPaper} onPress={(e) => {
        const has = (id: string) => COMMANDS.find((x) => x.id === id)!;
        const row = (id: string, label: string): MenuItem => ({ label, icon: has(id).icon, hotkey: hotkeyOf(has(id)), run: runs(id) });
        openMenu(e.currentTarget, [{ label: onPaper ? 'Put the pages away' : 'Show as pages', icon: 'file', run: runs('page-view') }, row('page-setup', 'Page set-up…'), row('paper-look', 'Lines and colour…'), row('page-break', 'Page break'), { separator: true }, row('print', 'Print…'), row('pages-pdf', 'Save the pages as a PDF…'), row('save-word', 'Save as a Word file…')]);
      }}>Pages</T>
    ),
    clear: <T key="clear" icon="clearA" name="Clear formatting" command="clear-looks" onPress={() => clearLooks(view)} />,
  };

  const groups = TOOLS.map((g, i) => ({ i, shown: g.filter((t) => has(t.id) && !(free && t.id === 'pages')) })).filter((g) => g.shown.length);
  const draw = (g: (typeof groups)[number]) => <div key={g.i} className="n-tool-group" data-group={g.i}>{g.shown.map((t) => tools[t.id])}</div>;
  const [first, all] = rows;
  const under = groups.filter((g) => g.i >= all);
  const second = groups.filter((g) => g.i >= first && g.i < all);
  const more = !!second.length || !!under.length;
  const find = has('find') && <FindTool view={note} brief={brief} />;

  return (
    <div ref={bar} className="n-tools" role="toolbar" aria-label="Tools for writing" onContextMenu={(e) => (e.preventDefault(), openMenu(e, toolChoices(off)))} onKeyDown={(e) => {
      if (e.key === 'Escape') return void view.focus();
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).closest('.n-drop')) return;
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.n-tool:not(:disabled), .n-size button, .n-tools input')].filter((x) => x.offsetParent && !x.closest('.n-drop'));
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]?.focus();
      e.preventDefault();
    }}>
      <div ref={row} className="n-tool-row">
        <div>
          {groups.filter((g) => g.i < first).map(draw)}
          {!more && find}
        </div>
        {more && (
          <div>
            {second.map(draw)}
            {!!under.length && (
              <div className="n-tool-group">
                <Drop name="More tools" words={<Icon name="more" size={17} />} narrow>
                  {() => <div className="n-more-tools">{under.map(draw)}</div>}
                </Drop>
              </div>
            )}
            {find}
          </div>
        )}
      </div>
    </div>
  );
}

/** How many words, at the head of the sheet; and of them, how many are chosen. */
export function Words({ tab }: { tab: string }) {
  const desk = useEditing(tab);
  if (!desk) return null;
  const { state } = wholeOf(desk.note);
  const count = wordsIn(state.doc.toString());
  const sel = desk.view.state.selection.main;
  const chosen = sel.empty ? 0 : wordsIn(desk.view.state.sliceDoc(sel.from, sel.to));
  const n = (x: number) => x.toLocaleString('en-AU');
  return <p className="n-words">{chosen ? `${n(chosen)} of ${n(count)} words` : `${n(count)} ${count === 1 ? 'word' : 'words'}`}</p>;
}

let last: { text: string; count: number } | null = null;
/** The words a person would count: not the properties, the marks or an address. */
function wordsIn(text: string): number {
  if (last?.text === text) return last.count;
  const said = text.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '').replace(/<[^<>\n]*>|\]\([^)\n]*\)|%%[\s\S]*?%%|^\s*\|?[\s|:-]+\|?\s*$/gm, ' ');
  const count = said.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.,-]*/gu)?.length ?? 0;
  if (text.length > 400) last = { text, count };
  return count;
}

// Notes as a view draws them (book.ts): how each property reads, what changing it writes, what can be done to a note.

import { useMemo, type ReactNode } from 'react';
import { isoDay } from '../../../../../shared/days';
import { isFinished } from '../../../../../shared/finished';
import { isFault } from '../../../../../shared/formula';
import { propKind, type PropValue } from '../../../../../shared/frontmatter';
import { isMoney } from '../../../../../shared/in-common';
import { linkTargetType, notesOfType, typeOfNote } from '../../../../../shared/note-types';
import { normalizeTarget } from '../../../../../shared/markdown';
import { choicesFor, colourOf, propSaid, type PropSort } from '../../../../../shared/prop-book';
import { addLink, kindKeyFor, LINK_KINDS, linkFor, readLinkKinds, relationTargets, removeLink, resolveRelation, setLinkKind } from '../../../../../shared/relation-links';
import { amountSign, amountText, cellValue, columnKind, columnLabel, FIELD_FOLDER, FIELD_MODIFIED, FIELD_TAGS, FIELD_TITLE, formulaName, isField, isFormulaKey, isRollupKey, movedDate, readDate, usesColumns, valueOf, valueText, viewRelation, type ViewDef, type ViewRow } from '../../../../../shared/views';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { pick } from '../../../components/Pickers';
import { fuzzyFilter } from '../../../lib/fuzzy';
import { linkTarget } from '../../../lib/links';
import { resolveFile } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { fileMenu } from '../../../state/menus';
import { getNoteTypes } from '../../../state/noteTypes';
import { getState, loadFiles, prefs, showError, useApp } from '../../../state/store';
import { choicesOfKind, getPropBook, usePropBook } from '../../../state/propBook';
import { DRAG_MIME } from '../../../views/saved/common';
import { PATHS } from '../../paths';
import type { Book, Kind } from './book';
import { Choices, fileOfLink, Files, filesFromPc, Reach } from './Choice';
import { inMoney } from './totals';
import type { Notes } from './useNotes';
import { saidTitle } from '../../work/notes';
import { dayOf, isStatusField, nameOf, said, standing, unlink, worked } from './values';

/** The order the kind they all are gives a choice: for a board whose columns nobody has put in order. */
export function orderOfKind(rows: readonly ViewRow[], key: string): string[] {
  const said = propSaid(getPropBook(), key)?.choices;
  if (said?.length) return said.map((c) => c.name);
  const types = getNoteTypes();
  const kinds = new Set(rows.map((r) => typeOfNote(r, types, prefs().templatesFolder)));
  const type = kinds.size === 1 ? types.find((t) => kinds.has(t.id)) : undefined;
  return type?.fields.find((f) => f.key.toLowerCase() === key.toLowerCase())?.options ?? [];
}

export type Write = Notes['write'];
export type Named = { path: string; title: string };
export function useNamed(): Named[] {
  const all = useApp((s) => s.notes);
  return useMemo(() => all.map((n) => ({ path: n.path, title: n.label || n.title })), [all]);
}
/** The note a link names. They are gone through once for a whole table, not once for each link in it. */
function finder(named: Named[]): (to: string) => Named | undefined {
  let index: { path: Map<string, Named>; title: Map<string, Named> } | null = null;
  return (to) => {
    index ??= { path: new Map(named.map((n) => [normalizeTarget(n.path), n])), title: new Map(named.map((n) => [n.title.trim().toLowerCase(), n] as const).reverse()) };
    return index.path.get(normalizeTarget(to)) ?? index.title.get(to.trim().toLowerCase());
  };
}
let carried: ViewRow | null = null;

/** The values a property has already, most used first. */
export function usedIn(rows: ViewRow[], col: string): string[] {
  const count = new Map<string, number>();
  for (const r of rows) for (const one of [valueOf(r, col)].flat(3)) {
    const w = valueText(one);
    if (w && w.length <= 80) count.set(w, (count.get(w) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([w]) => w);
}

const SAID: Partial<Record<PropSort, Kind>> = { number: 'number', date: 'date', checkbox: 'bool', choice: 'status', choices: 'choices', person: 'links', relation: 'links', file: 'file', url: 'url', email: 'email', phone: 'phone' };
/** What a column holds: what the person said it does, or else from how the notes write it. */
export function kindOf(def: ViewDef, { source, known }: Pick<Notes, 'source' | 'known'>, col: string): Kind {
  if (col === FIELD_MODIFIED) return 'date';
  if (col === FIELD_TAGS) return 'tags';
  if (col === FIELD_TITLE || col === FIELD_FOLDER) return 'text';
  const said = isField(col) ? undefined : propSaid(getPropBook(), col)?.kind;
  if (said && SAID[said]) return SAID[said];
  if (!said && viewRelation(def, col, source)) return 'links';
  const own = isField(col) ? columnKind(source.slice(0, 200), col) : (known.get(col.toLowerCase())?.kind ?? 'text');
  if (own === 'number') return isMoney(col) ? 'money' : 'number';
  if (own === 'checkbox') return 'bool';
  if (own === 'date' || own === 'datetime') return 'date';
  if (own !== 'text') return 'tags';
  if (!said && (isStatusField(col) || choicesOfKind(source, col).length)) return 'status';
  if (!said && amountSign(source.slice(0, 200), col)) return 'money';
  const long = source.slice(0, 60).map((r) => valueText(valueOf(r, col)).length).filter(Boolean).sort((a, b) => a - b);
  return (long[Math.floor(long.length * 0.75)] ?? 0) > 46 ? 'long' : 'text';
}

/** A note to link to: the kind this field is for first, every note one press away, or a new one made in `folder`. */
export async function pickNote({ words, field, of, folder, notes, not }: { words: string; field: string; of: string | null; folder: string; notes: Named[]; not: string[] }): Promise<Named | null> {
  const types = getNoteTypes();
  const person = propSaid(getPropBook(), field)?.kind === 'person';
  const want = person ? 'person' : linkTargetType(types, of, field);
  const some = want ? new Set(notesOfType(getState().notes, want, types, prefs().templatesFolder).map((n) => n.path)) : null;
  const many = types.find((t) => t.id === want)?.plural.toLowerCase();
  let made: Promise<Named | null> | null = null;
  const make = async (typed: string) => {
    const title = typed.replace(/[\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    try {
      if (person) {
        const { newNoteOfType } = await import('../../../state/noteTypes');
        const made = await newNoteOfType('person', { title, open: false });
        return made ? { path: made, title } : null;
      }
      const path = await window.nv.files.create(folder, title, '.md', '');
      await loadFiles();
      return { path, title };
    } catch (err) {
      showError(err);
      return null;
    }
  };
  for (let all = !some; ; all = true) {
    const from = notes.filter((n) => !not.includes(n.path) && (all || some!.has(n.path)));
    const id = await pick({
      placeholder: words,
      items: (q) => [
        ...fuzzyFilter(from, q, (n) => `${n.title} ${n.path}`, 40).map((n) => ({ id: n.path, label: n.title, detail: n.path.split('/').slice(0, -1).join(' / '), icon: 'notes' as const })),
        ...(all ? [] : [{ id: 'all', label: 'Look in every note', detail: `Only ${many} show`, icon: 'search' as const }]),
      ],
      extraRow: (q) => (q.trim() && !notes.some((n) => n.title.toLowerCase() === q.trim().toLowerCase()) ? { label: `New “${q.trim().slice(0, 60)}”`, run: () => void (made = make(q)) } : null),
    });
    if (id !== 'all') return made ?? notes.find((n) => n.path === id) ?? null;
  }
}

async function link(row: ViewRow, field: string, notes: Named[], write: Write): Promise<void> {
  const value = valueOf(row, field);
  const of = typeOfNote({ path: row.path, props: row.props }, getNoteTypes(), prefs().templatesFolder);
  const to = await pickNote({ words: `Link “${row.title}” to`, field, of, folder: row.folder, notes, not: [row.path, ...resolveRelation(relationTargets(value), notes)] });
  if (to) write(row.path, field, addLink(value, linkFor(to, [...notes, to])));
}

/** What can be done to a cell's links: each opened, said to be a kind of link, or taken off. */
function linkItems(row: ViewRow, field: string, notes: Named[], write: Write): MenuItem[] {
  const value = valueOf(row, field);
  const targets = relationTargets(value);
  const kinds = readLinkKinds(row.props, field, targets.length);
  const kindKey = Object.keys(row.props).find((k) => k.toLowerCase() === kindKeyFor(field).toLowerCase()) ?? kindKeyFor(field);
  return [
    ...targets.map((t, i): MenuItem => {
      const [path] = resolveRelation([t], notes);
      const drop = () => {
        const left = (Array.isArray(value) ? value.flat(3) : [value]).filter((x) => typeof x === 'string' && !relationTargets(x).includes(t)) as PropValue[];
        write(row.path, field, path ? removeLink(value, path, notes) : left.length ? left : null);
      };
      return {
        label: notes.find((n) => n.path === path)?.title ?? unlink(t),
        hint: path ? kinds[i] || undefined : 'Not written yet',
        submenu: [
          { label: 'Open', icon: 'external', disabled: !path, run: () => A.openPath(path) },
          { heading: 'What kind of link' },
          ...['', ...LINK_KINDS].map((k) => ({ label: k ? k.charAt(0).toUpperCase() + k.slice(1) : 'Just a link', checked: (kinds[i] ?? '') === k, run: () => write(row.path, kindKey, setLinkKind(row.props, field, targets.length, i, k || null)) })),
          { separator: true },
          { label: 'Take the link off', icon: 'close', run: drop },
        ],
      };
    }),
    { separator: true },
    { label: 'Link another', icon: 'plus', run: () => void link(row, field, notes, write) },
  ];
}

/** What can be done to a property's files: each opened or taken off, and more brought in. */
export function fileItems(note: string, value: unknown, write: (next: PropValue | null) => void): MenuItem[] {
  const now = [value].flat(3).map(valueText).filter(Boolean);
  const put = (next: string[]) => write(next.length > 1 ? next : (next[0] ?? null));
  const add = (paths: string[]) => paths.length && put([...now, ...paths.map((p) => `[[${linkTarget(p)}]]`).filter((l) => !now.includes(l))]);
  const fromNotes = async () => {
    const files = getState().files.filter((f) => f.kind !== 'note').map((f) => f.rel);
    const id = await pick({ placeholder: 'Which file?', items: (q) => fuzzyFilter(files, q, (f) => f, 40).map((f) => ({ id: f, label: f.split('/').pop()!, detail: f.split('/').slice(0, -1).join(' / '), icon: 'file' as const })) });
    if (id) add([id]);
  };
  const fromPc = async () => {
    const paths = await filesFromPc(note);
    if (paths.length) await loadFiles();
    add(paths);
  };
  return [
    ...now.map((v): MenuItem => ({ label: fileOfLink(v).split('/').pop()!, icon: 'file', submenu: [
      { label: 'Open', icon: 'external', disabled: !resolveFile(fileOfLink(v), note), run: () => A.openPath(resolveFile(fileOfLink(v), note)!) },
      { label: 'Take it off', icon: 'close', hint: 'The file stays', run: () => put(now.filter((x) => x !== v)) },
    ] })),
    ...(now.length ? [{ separator: true as const }] : []),
    { label: 'Bring one in from this PC', icon: 'plus', run: () => void fromPc().catch(showError) },
    { label: 'One already in the notes', icon: 'search', run: () => void fromNotes() },
  ];
}

export function useNoteBook(def: ViewDef, notes: Notes, near?: (r: ViewRow) => void): Book<ViewRow> {
  const named = useNamed();
  const held = usePropBook();
  return useMemo(() => {
    const { source, known, canEdit, write } = notes;
    const kinds = new Map<string, Kind>();
    const kind = (col: string): Kind => {
      if (!kinds.has(col)) kinds.set(col, kindOf(def, notes, col));
      return kinds.get(col)!;
    };
    const today = isoDay(new Date());
    const dated = def.layout === 'calendar' || def.layout === 'timeline' || (usesColumns(def.layout) ? def.columns : def.cardProps).some((c) => c !== FIELD_MODIFIED && kind(c) === 'date');
    const stands = ['status', ...[...known.values()].map((p) => p.key).filter((k) => k.toLowerCase() !== 'status' && isStatusField(k))];
    const done = (r: ViewRow) => valueOf(r, 'done') === true || stands.some((k) => isFinished(valueText(valueOf(r, k))));
    const late = (r: ViewRow, col: string) => /^(due|deadline|follow.?up)/i.test(col) && !done(r) && (readDate(valueOf(r, col))?.iso ?? today) < today;

    const findNote = finder(named);
    const links = (r: ViewRow, col: string): ReactNode => {
      const targets = relationTargets(valueOf(r, col));
      const ways = readLinkKinds(r.props, col, targets.length);
      return targets.length ? (
        <span className="rc-list">
          {targets.map((t, i) => {
            const { path, title: name = unlink(t) } = findNote(t) ?? {};
            return <span key={t}>{path ? <button type="button" className="rc-go" tabIndex={-1} title={`Open ${name}`} onClick={(e) => (e.stopPropagation(), A.openPath(path, { where: A.whereOf(e) }))}>{saidTitle(name)}</button> : <span className="rc-none" title="Not written yet">{name}</span>}{ways[i] && <small>{ways[i]}</small>}</span>;
          })}
        </span>
      ) : null;
    };
    const draw = (r: ViewRow, col: string, beside?: boolean): ReactNode => {
      const v = valueOf(r, col);
      if (col === FIELD_FOLDER) return r.folder ? r.folder.replaceAll('/', ' / ') : 'Top of the notes';
      if (col === FIELD_MODIFIED) return <span className="d-when">{dayOf(isoDay(new Date(r.mtime)))}</span>;
      if (isFault(v)) return worked(v);
      if (v === undefined || v === null || v === '') return null;
      const as = kind(col);
      if (!isField(col) && (as === 'status' || as === 'choices')) return <Choices value={v} prop={col} book={held} />;
      const stands = standing(v, col, isFormulaKey(col) ? def.formulas[formulaName(col)] : undefined);
      if (stands) return stands;
      switch (as) {
        case 'file':
          return <Files value={v} from={r.path} />;
        case 'url':
        case 'email':
        case 'phone':
          return <Reach value={v} as={as} />;
        case 'links':
          return links(r, col);
        case 'bool':
          return v === true ? (beside ? columnLabel(def, col) : 'Yes') : beside ? null : <span className="rc-none">No</span>;
        case 'date':
          return dayOf(v) ? <span className="d-when" data-tone={late(r, col) ? 'late' : undefined}>{dayOf(v)}</span> : said(v);
        case 'money':
          return typeof v === 'number' ? inMoney(v) : said(v);
        case 'number':
          // Four figures may be a year, so they stand as written.
          return typeof v === 'number' && Math.abs(v) >= 10000 ? v.toLocaleString('en-AU') : said(v);
        case 'tags':
          return said(v, col === FIELD_TAGS || propKind(col, v) === 'tags');
        default:
          return typeof v === 'boolean' ? worked(v) : said(v);
      }
    };
    return {
      nameKey: FIELD_TITLE,
      id: (r) => r.path,
      name: (r) => nameOf(r.title, dated),
      label: (col) => columnLabel(def, col),
      kind,
      draw,
      words: (r, col) => {
        if (col === FIELD_TITLE) return A.titleOf(r.path);
        const v = valueOf(r, col);
        return kind(col) === 'bool' ? (v === true ? 'Yes' : '') : kind(col) === 'date' ? (readDate(v)?.iso ?? valueText(v)) : valueText(v);
      },
      day: (r, col) => (col === FIELD_MODIFIED ? isoDay(new Date(r.mtime)) : (readDate(valueOf(r, col))?.iso ?? null)),
      can: (_, col) => canEdit && (col === FIELD_TITLE || !isField(col)),
      set: (r, col, next) => {
        const v = valueOf(r, col);
        if (col === FIELD_TITLE) return void (next && A.renamePath(r.path, String(next)));
        if (typeof next !== 'string') return write(r.path, col, next);
        const as = kind(col);
        const own = as === 'choices' ? 'list' : ['status', 'url', 'email', 'phone'].includes(as) ? 'text' : (known.get(col.toLowerCase())?.kind ?? propKind(col, v));
        // A bare number typed among amounts is one of them.
        const sign = as === 'money' && typeof v !== 'number' && amountSign(source.slice(0, 200), col);
        if (sign && /^-?\d[\d,]*(\.\d+)?$/.test(next.trim())) return write(r.path, col, amountText(Number(next.replace(/,/g, '')), sign));
        write(r.path, col, kind(col) === 'date' && readDate(next) ? movedDate(v, next) : cellValue(next, typeof v === 'number' ? 'number' : own));
      },
      used: (col) => {
        const as = kind(col);
        const used = usedIn(source, col).slice(0, 50);
        return as === 'status' || as === 'choices' ? choicesFor(held, col, used, choicesOfKind(source, col)).map((c) => c.name) : used;
      },
      tint: (col, w) => (isField(col) || !['status', 'choices'].includes(kind(col)) ? undefined : colourOf(held, col, w)),
      choose: (r, col) => {
        const cell = document.activeElement;
        if (kind(col) === 'file') return openMenu(cell instanceof HTMLElement ? cell : { clientX: innerWidth / 2, clientY: innerHeight / 3 }, fileItems(r.path, valueOf(r, col), (next) => write(r.path, col, next))), true;
        if (kind(col) !== 'links') return false;
        if (relationTargets(valueOf(r, col)).length && cell instanceof HTMLElement) openMenu(cell, linkItems(r, col, named, write));
        else void link(r, col, named, write);
        return true;
      },
      open: (r, e) => A.openPath(r.path, { where: e?.button === 1 ? 'beside' : A.whereOf(e as MouseEvent) }),
      menu: (r) => fileMenu(r.path),
      owns: () => canEdit,
      bin: (these) => void A.trashPaths(these.map((r) => r.path)),
      done,
      late,
      lift: (e, r) => {
        carried = r;
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData(PATHS, r.path);
        e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ path: r.path, from: '' }));
        e.dataTransfer.setData('text/plain', `[[${r.title}]]`);
        addEventListener('dragend', () => (carried = null), { once: true, capture: true });
      },
      held: () => carried,
      near,
    };
  }, [def, notes, named, near, held]);
}

/** The worked-out columns of a view, by key. */
export const sumsOf = (def: ViewDef): string[] => [...Object.keys(def.formulas).map((n) => `formula.${n}`), ...Object.keys(def.rollups ?? {}).map((n) => `rollup.${n}`)];
export const isSum = (col: string): boolean => isFormulaKey(col) || isRollupKey(col);

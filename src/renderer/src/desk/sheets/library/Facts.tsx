// What a note says about itself: how far it has come, where it stands, its days, what it costs. Beside a list a choice
// and a day are changed where they stand; on a card the first few are only said.

import { type ReactNode, useMemo } from 'react';
import type { PropValue } from '../../../../../shared/frontmatter';
import { type FarOne, howFar, isMoney } from '../../../../../shared/in-common';
import { notesOfType, type NoteType, typeOfNote } from '../../../../../shared/note-types';
import { isoDay, todayDay } from '../../../../../shared/timeline';
import { knownProps, movedDate, propWords, readDate, valueOf, valueText, type ViewRow } from '../../../../../shared/views';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { getNoteTypes, useAllNoteTypes } from '../../../state/noteTypes';
import { setProp } from '../../../state/savedViews';
import { getState, prefs, useApp } from '../../../state/store';
import { moneyText } from '../../../views/workspace/recordParts';
import { farWords, Run } from '../../kit/figures';
import { dayMenu } from '../projects/edit';
import { usedIn } from '../view/notes';
import { dayOf, isStatusField, said, standing } from '../view/values';

/** Said elsewhere, or how the page is drawn. */
const SAID = /^(type|tags?|area|cover|cssclasses?|created|updated|modified|title|name|id)$/i;
/** How far it has come says these. */
const IN_FAR = /^(current|target|target_value|start_value|unit|progress|started|by)$/i;
const MOST = 8;

interface Own {
  row: ViewRow;
  type: NoteType | undefined;
  far: FarOne | null;
  keys: string[];
}
function useOwn(path: string): Own | null {
  const note = useApp((s) => s.byPath.get(path));
  const types = useAllNoteTypes();
  return useMemo(() => {
    if (!note) return null;
    const row: ViewRow = { path, title: note.title, folder: '', mtime: note.mtime ?? 0, tags: note.tags ?? [], props: note.props ?? {} };
    const far = howFar(row, isoDay(todayDay()));
    const id = typeOfNote(note, types, prefs().templatesFolder);
    const type = types.find((t) => t.id === id);
    const written = Object.keys(row.props);
    // In the order its kind has them, then as they are written. A bill whose kind is Bill says nothing by it.
    const at = (key: string) => ((type?.fields.findIndex((f) => f.key.toLowerCase() === key.toLowerCase()) ?? -1) + 1 || 100) * 100 + written.indexOf(key);
    const keys = knownProps([row]).map((p) => p.key).filter((key) => !SAID.test(key) && !(far && IN_FAR.test(key)) && valueText(valueOf(row, key)) && valueText(valueOf(row, key)) !== type?.name).sort((a, b) => at(a) - at(b));
    return keys.length || far ? { row, type, far, keys } : null;
  }, [note, types, path]);
}

function draw(row: ViewRow, key: string): ReactNode {
  const value = valueOf(row, key);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number' && isMoney(key)) return moneyText(value).replace(/\.00$/, '');
  return standing(value, key) ?? dayOf(value) ?? (typeof value === 'number' ? value.toLocaleString('en-AU', { useGrouping: Math.abs(value) >= 10000 }) : said(value));
}

const Far = ({ far }: { far: FarOne }) => <div className="lb-far"><Run part={far.part} due={far.due} tone="ok" name={farWords(far.part, far.due)} /><p><b>{far.say}</b>{far.by && `, by ${dayOf(far.by)}`}</p></div>;

/** What can be chosen instead: a day, or one of the words its kind has for it. */
function menuFor({ row, type }: Own, key: string): (() => MenuItem[]) | null {
  const value = valueOf(row, key);
  const set = (next: PropValue | null) => void setProp(row.path, key, next);
  const iso = readDate(value)?.iso;
  if (iso) return () => dayMenu({ today: isoDay(todayDay()), had: iso, set: (next) => set(next && movedDate(value, next)) });
  const own = type?.fields.find((f) => f.key.toLowerCase() === key.toLowerCase())?.options ?? [];
  if (typeof value !== 'string' || !(own.length || isStatusField(key) || /^(kind|category)$/i.test(key))) return null;
  return () => {
    const alike = type ? notesOfType(getState().notes, type.id, getNoteTypes(), prefs().templatesFolder) : [];
    const used = usedIn(alike.map((n): ViewRow => ({ ...row, props: n.props ?? {} })), key);
    return [...new Set([...own, ...used, value])].slice(0, 16).map((label) => ({ label, checked: label.toLowerCase() === value.trim().toLowerCase(), run: () => set(label) }));
  };
}

export function Facts({ path }: { path: string }) {
  const own = useOwn(path);
  const canEdit = useApp((s) => s.canEdit);
  if (!own) return null;
  return (
    <>
      {own.far && <Far far={own.far} />}
      {own.keys.length > 0 && (
        <dl className="lb-facts">
          {own.keys.slice(0, MOST).map((key) => {
            const menu = canEdit ? menuFor(own, key) : null;
            return (
              <div key={key}>
                <dt>{propWords(key)}</dt>
                <dd>{menu ? <button type="button" className="g-press" aria-haspopup="menu" title={`Change ${propWords(key).toLowerCase()}`} onClick={(e) => openMenu(e.currentTarget, menu())}>{draw(own.row, key)}</button> : draw(own.row, key)}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </>
  );
}

/** The first few, on the front of a card. */
export function CardFacts({ path, most }: { path: string; most: number }) {
  const own = useOwn(path);
  if (!own) return null;
  return (
    <div className="lb-front-facts">
      {own.far && <Far far={own.far} />}
      {own.keys.length > 0 && <dl className="lb-facts">{own.keys.slice(0, own.far ? most - 2 : most).map((key) => <div key={key}><dt>{propWords(key)}</dt><dd>{draw(own.row, key)}</dd></div>)}</dl>}
    </div>
  );
}

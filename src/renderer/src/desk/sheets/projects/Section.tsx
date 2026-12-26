// A section of the project's own: a table as a table, its cells changed where they stand; anything else as it is written.
// Its tick boxes are tasks like any other, so they are drawn by the page with the same rows.

import { type CSSProperties, useMemo, useState, type ReactNode } from 'react';
import { addTableRow, moveTableRow, readTable, removeTableRow, setTableCell } from '../../../../../shared/layouts';
import { longColumns, tableRoom } from '../../../../../shared/table-room';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { healthTone } from '../../../lib/projectLook';
import { useWidth, wideAs } from '../../kit/figures';
import { Part, Tool } from '../../kit/parts';
import { AddLine, plain, Prose, Said, Write } from './edit';
import { dayWords } from './say';
import type { ProjectApi } from './useProject';

const RULED = /^\s*\|.*\|\s*$/;
/** As long as a state gets while it is still one: past this it is an account of how things stand, and reads as words. */
const STATE = 30;
const WORDS = '400 16px serif';
const needs = (table: { head: string[]; rows: string[][] }) => tableRoom(table.head, table.rows.map((r) => r.map(plain)), (w) => wideAs(w, WORDS));
/** Whether a section is a table with more to say than one column of the page has room for. */
export const wordyTable = (body: string): boolean => ((table) => !!table && needs(table) > 620)(readTable(body));

export function Section({ heading, body, path, api, ticks, adding, onAdding }: { heading: string; body: string; path: string; api: ProjectApi; ticks?: ReactNode; adding: boolean; onAdding(on: boolean): void }) {
  const table = readTable(body);
  const save = (next: string, words: string) => next !== body && void api.edit({ kind: 'section', heading, body: next, words });
  const words = body.split(/\r?\n/).filter((l) => !(table && RULED.test(l)) && !(ticks && /^(\s*[-*+]\s+\[[ xX]\]|#{3}\s)/.test(l))).join('\n').trim();
  const thing = (table?.head[0] || 'row').toLowerCase();
  return (
    <Part
      name={heading}
      acts={
        api.canEdit && (
          <>
            {table && <Tool icon="plus" name={`Add a ${thing}`} onClick={() => onAdding(true)} />}
            <Tool icon="more" name={`More for ${heading}`} onClick={(e) => openMenu(e.currentTarget, [{ label: 'Take this part out', icon: 'trash', danger: true, run: () => save('', `Took out ${heading}.`) }])} />
          </>
        )
      }
    >
      {table && <Ruled table={table} body={body} path={path} today={api.today} save={api.canEdit ? save : undefined} />}
      {table && adding && <AddLine open say={`Add a ${thing}`} onAdd={(w) => save(addTableRow(body, table.head, [w]), `Added ${w}.`)} onShut={() => onAdding(false)} />}
      {ticks}
      {(words || (!table && !ticks)) && <Prose value={table || ticks ? words : body} name={heading.toLowerCase()} from={path} empty="Nothing written here yet." onSave={api.canEdit ? (next) => save(table || ticks ? body.replace(words, next) : next, `Changed ${heading}.`) : undefined} />}
    </Part>
  );
}

function Ruled({ table, body, path, today, save }: { table: { head: string[]; rows: string[][] }; body: string; path: string; today: number; save?(next: string, words: string): void }) {
  const [at, setAt] = useState('');
  const [box, width] = useWidth<HTMLDivElement>();
  const { rows } = table;
  const head = table.head.length ? table.head : (rows[0] ?? []).map(() => '');
  // Side by side while every column can be read. With less room than that, a row is a thing with its facts under it.
  const need = useMemo(() => needs(table), [body]);
  const stacked = width > 0 && need > width && head.length > 2;
  // The facts stand in the same columns in every row: all of them on one line where there is room.
  const long = useMemo(() => longColumns(rows.map((r) => r.map(plain))), [body]);
  const parts = head.slice(1).map((_, i) => (long[i + 1] ? 2 : 1));
  const across = stacked && width >= parts.reduce((n, p) => n + p, 0) * 150 ? { '--facts': parts.map((p) => `minmax(0, ${p}fr)`).join(' ') } : undefined;
  const menu = (r: number): MenuItem[] => [
    { label: 'Move up', icon: 'chevronUp', disabled: r === 0, run: () => save?.(moveTableRow(body, r, r - 1), 'Moved it up.') },
    { label: 'Move down', icon: 'chevronDown', disabled: r === rows.length - 1, run: () => save?.(moveTableRow(body, r, r + 1), 'Moved it down.') },
    { separator: true },
    { label: 'Take it out', icon: 'trash', danger: true, run: () => save?.(removeTableRow(body, r), `Took out ${plain(rows[r][0] ?? 'the row')}.`) },
  ];
  return (
    <div className="d-table-box" ref={box}>
      <table className="d-table pj-table" data-stacked={stacked ? (across ? 'across' : 'down') : undefined} style={across as CSSProperties | undefined}>
        {table.head.length > 0 && <thead><tr>{head.map((h, c) => <th key={c}>{h}</th>)}</tr></thead>}
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} onContextMenu={save && ((e) => (e.preventDefault(), openMenu(e, menu(r))))}>
              {head.map((h, c) => {
                const words = row[c] ?? '';
                const name = `${h || 'Words'}${c ? ` for ${plain(row[0] ?? '')}` : ''}`;
                const shown = /^\d{4}-\d{2}-\d{2}$/.test(words) ? dayWords(words, today) : words;
                const said = /status|state|health/i.test(h) && words && plain(shown).length <= STATE ? <span className="d-state" data-tone={/done|finished|complete/i.test(words) ? 'ok' : /progress|under way|started|doing|active/i.test(words) ? undefined : healthTone(words)}>{plain(shown).replace(/^\p{Ll}/u, (l) => l.toLocaleUpperCase('en-AU'))}</span> : <Said text={shown} from={path} />;
                const is = stacked ? { 'data-name': c ? h : undefined, 'data-long': long[c] || undefined } : {};
                if (at === `${r}:${c}`) return <td key={c} {...is}><Write value={words} name={name} onDone={(next) => (setAt(''), next !== null && save?.(setTableCell(body, r, c, next), `Changed ${name.toLowerCase()}.`))} /></td>;
                return <td key={c} {...is}>{save ? <button type="button" className="pj-cell" aria-label={`${name}: ${plain(shown) || 'empty'}. Change it`} onClick={() => setAt(`${r}:${c}`)}>{said}</button> : said}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

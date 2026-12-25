// A section of the project's own: a table as a table, its cells changed where they stand; anything else as it is written.
// Its tick boxes are tasks like any other, so they are drawn by the page with the same rows.

import { useState, type ReactNode } from 'react';
import { addTableRow, moveTableRow, readTable, removeTableRow, setTableCell } from '../../../../../shared/layouts';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { healthTone } from '../../../lib/projectLook';
import { Part, Tool } from '../../kit/parts';
import { AddLine, plain, Prose, Said, Write } from './edit';
import { dayWords } from './say';
import type { ProjectApi } from './useProject';

const RULED = /^\s*\|.*\|\s*$/;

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
  const { rows } = table;
  const head = table.head.length ? table.head : (rows[0] ?? []).map(() => '');
  const menu = (r: number): MenuItem[] => [
    { label: 'Move up', icon: 'chevronUp', disabled: r === 0, run: () => save?.(moveTableRow(body, r, r - 1), 'Moved it up.') },
    { label: 'Move down', icon: 'chevronDown', disabled: r === rows.length - 1, run: () => save?.(moveTableRow(body, r, r + 1), 'Moved it down.') },
    { separator: true },
    { label: 'Take it out', icon: 'trash', danger: true, run: () => save?.(removeTableRow(body, r), `Took out ${plain(rows[r][0] ?? 'the row')}.`) },
  ];
  return (
    <div className="d-table-box">
      <table className="d-table pj-table">
        {table.head.length > 0 && <thead><tr>{head.map((h, c) => <th key={c}>{h}</th>)}</tr></thead>}
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} onContextMenu={save && ((e) => (e.preventDefault(), openMenu(e, menu(r))))}>
              {head.map((h, c) => {
                const words = row[c] ?? '';
                const name = `${h || 'Words'}${c ? ` for ${plain(row[0] ?? '')}` : ''}`;
                const shown = /^\d{4}-\d{2}-\d{2}$/.test(words) ? dayWords(words, today) : words;
                const said = /status|state|health/i.test(h) && words ? <span className="d-state" data-tone={/done|finished|complete/i.test(words) ? 'ok' : /progress|under way|started|doing|active/i.test(words) ? undefined : healthTone(words)}>{plain(shown).replace(/^\p{Ll}/u, (l) => l.toLocaleUpperCase('en-AU'))}</span> : <Said text={shown} from={path} />;
                if (at === `${r}:${c}`) return <td key={c}><Write value={words} name={name} onDone={(next) => (setAt(''), next !== null && save?.(setTableCell(body, r, c, next), `Changed ${name.toLowerCase()}.`))} /></td>;
                return <td key={c}>{save ? <button type="button" className="pj-cell" aria-label={`${name}: ${plain(shown) || 'empty'}. Change it`} onClick={() => setAt(`${r}:${c}`)}>{said}</button> : said}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

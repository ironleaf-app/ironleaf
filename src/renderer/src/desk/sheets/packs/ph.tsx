// What Publications, Weekly, Trips, House, Cars and Career share: where a pack's tab is, a value or a table changed
// where it stands, the files kept with a record, the full table of records, and days and amounts in words.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { isoDay } from '../../../../../shared/days';
import { linkWords } from '../../../../../shared/markdown';
import { dayWords, moneyWords, whenWords } from '../../../../../shared/personal-records';
import { cleanRecordView, fieldsOf, type RecordViewDef } from '../../../../../shared/record-views';
import type { PropNote } from '../../../../../shared/room-links';
import { plural } from '../../../../../shared/words';
import type { FieldValue, WsRecord } from '../../../../../shared/workspace-records';
import type { IconName } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { fileUrl } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { moduleChanged, openModule, partOfTab } from '../../../state/modules';
import { showError, useApp } from '../../../state/store';
import { useWorkOptions, workCall, workDid } from '../../../state/workModules';
import type { TabState, Where } from '../../../state/workspace';
import { openRecordForm, valueWords, type RecordFormField } from '../../../views/modules/RecordForm';
import { RecordView } from '../../../views/workspace/RecordView';
import { RecordContext, type RecordCtx } from '../../../views/workspace/recordParts';
import { Facts } from '../../kit/pack';
import { Btn, None, Part, Row, Rows, Tool, Wait } from '../../kit/parts';

// ── Where the tab is ──

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** One of a pack's parts, or one record in it ("trip:<path>"). Links made before 7.0 may start with "classic". */
export function placeIn(tab: TabState): { part: string; key?: string } {
  const part = (partOfTab(tab) ?? '').replace(/^classic:?/, '') || 'overview';
  const at = part.indexOf(':');
  return at < 0 ? { part } : { part: part.slice(0, at), key: decode(part.slice(at + 1)) };
}
export const openRecord = (module: string, kind: string, key: string, where?: Where) => openModule(module, `${kind}:${encodeURIComponent(key)}`, where);

/** Reading a pack's records, or why they couldn't be read. */
export function Reading({ error, again }: { error: string; again?(): void }) {
  return error ? <None title="This couldn’t be read just now." act={again && <Btn onClick={again}>Try again</Btn>}>{error}</None> : <Wait />;
}

// ── Days and amounts ──

const ISO = /^\d{4}-\d\d-\d\d/;
/** "Thursday 24 December", with its year when it isn't this one. A day written some other way stays as it was written. */
export const day = (iso: string | null | undefined, today: string): string =>
  iso && ISO.test(iso) ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }).replace(',', '') : (iso ?? '');
/** "Thu 24 Dec": a day at the end of a line. */
export const shortDay = (iso: string | null | undefined, today: string): string => (iso && ISO.test(iso) ? dayWords(iso, today) : (iso ?? ''));
/** "today", "in 5 days", "2 days late". */
export const dueIn = (days: number): string => (days < 0 ? `${plural(-days, 'day')} late` : whenWords(days));
export const money = (n: number | null | undefined, currency: string, cents = true) => moneyWords(n ?? null, currency, cents);
/** "ferry, dinner and a show": names in a sentence. */
export const listed = (all: readonly string[]): string => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`);
/** Words from a note without their link marks, even of a link that a table's bar has cut in two. */
export const plain = (s: string) => linkWords(s).replace(/\[\[|\]\]/g, '');
export const lower = (s: string) => s.charAt(0).toLocaleLowerCase('en-AU') + s.slice(1);
export const fileName = (p: string) => p.split('/').pop() ?? p;

// ── Changing things ──

/** A value of a record, or of one line of its tables, written to its note by the pack's own job. */
export async function setField(module: string, kind: string, path: string, field: string, value: string, row?: { row: number; title: string }): Promise<boolean> {
  const job = workCall<string | null>(module, 'set-field', { kind, path, field, value, ...(row ? { ref: { row: row.row }, title: row.title } : {}) });
  return (await workDid(job.then((said) => ({ said })), (x) => x.said ?? '')) !== null;
}

/** A change to one record's note, with the note as it was a press away. */
export async function withUndo(path: string, job: () => Promise<string>, words?: string): Promise<void> {
  const read = async () => (await docs.flush(path), window.nv.notes.read(path).catch(() => null));
  const was = await read();
  let now: string | null = null;
  const undo = async () => {
    if ((await read()) !== now) throw new Error('The note has changed since, so it was left as it is.');
    await window.nv.notes.write(path, was!);
    moduleChanged();
  };
  await workDid(job().then(async (said) => ((now = await read()), said)), words, was === null ? undefined : { label: 'Undo', run: () => void undo().catch(showError) });
}
/** A line taken out of a table in a record's note. */
export const takeOut = (module: string, path: string, table: string, row: { row: number; title: string }) => void withUndo(path, () => workCall<string>(module, 'remove-row', path, table, row.row, row.title), ISO.test(row.title) || !row.title ? 'Taken out.' : `“${row.title}” is taken out.`);
/** A line added to one. */
export const addRow = async (module: string, path: string, table: string, values: Record<string, string>) => (await workDid(workCall<string>(module, 'add-row', path, table, values))) !== null;

/** A line of a table changed in the form: only what is different is written. */
export function openChange({ save, fields, ...spec }: { title: string; icon: IconName; line?: string; fields: RecordFormField[]; save(field: string, value: string): Promise<boolean> }): void {
  openRecordForm({
    ...spec,
    ok: 'Save',
    fields,
    submit: async (v) => {
      for (const f of fields) if (valueWords(v, f.key) !== String(f.value ?? '')) await save(f.key, valueWords(v, f.key));
    },
  });
}

/** Files from this PC kept beside a record. */
export async function keepFiles(module: string, rel: string, name: string, kind?: 'documents' | 'photos'): Promise<void> {
  const files = await workDid(workCall<string[]>(module, 'pick-files', `Files to keep with ${name}`, kind ?? ''), '');
  if (files?.length) await workDid(workCall<string>(module, 'keep-files', rel, files));
}

type As = 'words' | 'day' | 'time' | 'number' | 'line' | 'long';
export interface Val {
  value: string;
  shown?: ReactNode;
  as?: As;
  /** One of these. `own`: or words of the person's own. */
  of?: readonly string[];
  own?: boolean;
  /** Opens what the value names; a pencil beside it changes it. */
  go?(e: MouseEvent): void;
}

/** A value changed where it stands: press it, and Enter or leaving keeps it, Escape does not. */
export function InPlace({ name, value, shown, as = 'words', of, own, go, save, start, onDone, empty = 'Add' }: Val & { name: string; save(v: string): Promise<boolean>; start?: boolean; onDone?(): void; empty?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [editing, setEditing] = useState(!!start && !of);
  const [text, setText] = useState(value);
  // What was just written, shown until the page has read it back.
  const [kept, setKept] = useState<string | null>(null);
  const home = useRef<HTMLElement>(null);
  const back = useRef(false);
  const busy = useRef(false);
  useEffect(() => {
    if (editing) return;
    setText(value);
    if (back.current) (home.current?.querySelector<HTMLElement>('.d-tool') ?? home.current)?.focus();
    back.current = false;
  }, [editing, value]);
  useEffect(() => {
    if (kept === null) return;
    const t = setTimeout(() => setKept(null), 6000);
    return () => (clearTimeout(t), setKept(null));
  }, [kept, value]);
  const write = async (v: string) => {
    const ok = await save(v);
    if (ok) setKept(v);
    return ok;
  };
  const leave = (byKey: boolean) => {
    back.current = byKey;
    setEditing(false);
    onDone?.();
  };
  const keep = async (byKey: boolean) => {
    if (busy.current) return;
    busy.current = true;
    if (text.trim() === value.trim() || (await write(text.trim()))) leave(byKey);
    busy.current = false;
  };
  const edit = (e: MouseEvent<HTMLElement>) => (of ? openMenu(e.currentTarget, choices(of, value, (v) => void write(v), own ? () => setEditing(true) : undefined)) : setEditing(true));
  if (editing) {
    const box = { 'aria-label': name, value: text, autoFocus: true, onBlur: () => void keep(false) };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return false;
      e.stopPropagation();
      setText(value);
      leave(true);
      return true;
    };
    if (as === 'long' || as === 'line') return <textarea {...box} rows={1} className={as === 'long' ? 'd-inplace ph-long' : 'd-inplace ph-line'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (!escape(e) && as === 'line' && isEnterKey(e)) { e.preventDefault(); void keep(true); } }} />;
    return <input {...box} className="d-inplace" type={as === 'day' ? 'date' : as === 'time' ? 'time' : 'text'} inputMode={as === 'number' ? 'decimal' : undefined} onChange={(e) => setText(e.target.value)} onFocus={(e) => as === 'words' && e.target.select()} onKeyDown={(e) => void (escape(e) || (isEnterKey(e) && keep(true)))} />;
  }
  const now = kept ?? value;
  const said = kept === null && typeof shown === 'string' ? shown : as === 'day' ? day(now, isoDay(new Date())) : plain(now);
  const words = kept === null ? shown ?? said : said;
  if (go && now)
    return (
      <span className="ph-goes" ref={home}>
        <button type="button" className="d-link" onClick={go}>{words}</button>
        {canEdit && <Tool icon="pencil" size={13} name={`Change ${lower(name)}`} onClick={edit} />}
      </span>
    );
  if (!canEdit) return <span>{words}</span>;
  return <button ref={home as Ref<HTMLButtonElement>} type="button" className="ph-set" title={`Change ${lower(name)}`} aria-label={`${name}: ${now ? said : 'not filled in'}`} aria-haspopup={of ? 'menu' : undefined} onClick={edit}>{now ? words : <i>{empty}</i>}</button>;
}

/** A box to write one more line in: Enter keeps it and waits for the next. */
export function LineBox({ name, save }: { name: string; save(v: string): Promise<boolean> }) {
  const [text, setText] = useState('');
  const keep = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    if (!(await save(t))) setText(t);
  };
  return <input className="ph-add" value={text} placeholder={name} aria-label={name} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => (isEnterKey(e) ? void keep() : e.key === 'Escape' && setText(''))} onBlur={() => void keep()} />;
}

const choices = (of: readonly string[], value: string, pick: (v: string) => void, other?: () => void): MenuItem[] => [
  ...of.map((o) => ({ label: o || 'None', checked: o === value, run: () => pick(o) })),
  ...(other ? [{ separator: true as const }, { label: 'Something else', icon: 'pencil' as const, run: other }] : []),
];

export interface Fact extends Val {
  name: string;
  field: string;
}

/** A record's facts, each changed where it stands. What isn't filled in yet is offered in one line under them. */
export function FactList({ of, save, also = [] }: { of: (Fact | null | false)[]; save(field: string, value: string): Promise<boolean>; also?: (readonly [string, ReactNode] | null | false)[] }) {
  const canEdit = useApp((s) => s.canEdit);
  const [filling, setFilling] = useState('');
  const facts = of.filter((f): f is Fact => !!f);
  const blank = facts.filter((f) => !f.value && f.field !== filling);
  return (
    <Facts
      of={[
        ...facts.filter((f) => f.value || f.field === filling).map((f) => [f.name, <InPlace key={f.field} {...f} save={(v) => save(f.field, v)} start={f.field === filling} onDone={() => setFilling('')} />] as const),
        ...also,
        canEdit && blank.length > 0 && [
          'Not filled in',
          <span key="blank" className="ph-blanks">
            {blank.map((f) => (
              <button key={f.field} type="button" className="d-link" onClick={(e) => (f.of ? openMenu(e.currentTarget, choices(f.of.filter(Boolean), '', (v) => void save(f.field, v), f.own ? () => setFilling(f.field) : undefined)) : setFilling(f.field))}>{f.name}</button>
            ))}
          </span>,
        ],
      ]}
    />
  );
}

export interface Col {
  key: string;
  name: string;
  as?: As;
  of?: readonly string[];
  /** A number: it stands to the right. */
  n?: boolean;
  /** Worked out, so never changed here. */
  fixed?: boolean;
  shown?(v: string): ReactNode;
}

/** A table kept in a record's note, changed cell by cell. `title`: the column a line is known by. */
export function Ledger({ name, cols, rows, title, save, remove, first = 12 }: { name: string; cols: Col[]; rows: { row: number; values: Record<string, string> }[]; title: string; save(row: { row: number; title: string }, field: string, value: string): Promise<boolean>; remove(row: { row: number; title: string }): void; first?: number }) {
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, first);
  return (
    <>
      <div className="d-table-box">
        <table className="d-table ph-ledger" aria-label={name}>
          <thead>
            <tr>
              {cols.map((c) => <th key={c.key} scope="col" data-n={c.n || undefined}>{c.name}</th>)}
              {canEdit && <th aria-label="Take out" />}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const at = { row: r.row, title: r.values[title] ?? '' };
              const said = cols[0].shown?.(r.values[cols[0].key] ?? '');
              return (
                <tr key={r.row}>
                  {cols.map((c) => {
                    const v = r.values[c.key] ?? '';
                    return <td key={c.key} data-n={c.n || undefined} data-day={c.as === 'day' || undefined}>{c.fixed ? c.shown?.(v) ?? v : <InPlace name={c.name} value={v} shown={v && c.shown ? c.shown(v) : undefined} as={c.as} of={c.of} save={(x) => save(at, c.key, x)} />}</td>;
                  })}
                  {canEdit && <td><Tool icon="trash" size={14} name={`Take out ${(typeof said === 'string' && said) || at.title || 'this line'}`} onClick={() => remove(at)} /></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length < rows.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {rows.length}</Btn>}
    </>
  );
}

/** The box a slip opens at: a dialog looks for the attribute, which React's autoFocus doesn't leave. */
export const startHere = (el: HTMLElement | null) => el?.setAttribute('autofocus', '');

// ── Files kept with a record ──

const PICTURE = /\.(png|jpe?g|gif|webp|avif|heic|bmp)$/i;

/** The papers and pictures kept with a record. `say`: what belongs here, when there is nothing yet. */
export function Kept({ module, rel, of, files, say, name = 'Papers and photos', kind }: { module: string; rel: string; of: string; files: string[]; say: string; name?: string; kind?: 'documents' }) {
  const canEdit = useApp((s) => s.canEdit);
  const pictures = files.filter((f) => PICTURE.test(f));
  const papers = files.filter((f) => !PICTURE.test(f));
  const menu = (f: string) => (): MenuItem[] => [
    { label: 'Show in its folder', icon: 'folder', run: () => A.revealInExplorer(f) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(f) },
  ];
  return (
    <Part name={name} count={files.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => void keepFiles(module, rel, of, kind)}>Add</Btn>}>
      {!files.length && <p className="d-said">{say}</p>}
      {papers.length > 0 && <Rows name={name}>{papers.map((f) => <Row key={f} name={fileName(f)} onOpen={(e) => A.openPath(f, { where: A.whereOf(e) })} menu={menu(f)} />)}</Rows>}
      {pictures.length > 0 && (
        <div className="ph-pictures">
          {pictures.map((f) => <button key={f} type="button" title={fileName(f)} onClick={(e) => A.openPath(f, { where: A.whereOf(e) })} onContextMenu={(e) => { e.preventDefault(); openMenu(e, menu(f)()); }}><img src={fileUrl(f)} alt={fileName(f)} loading="lazy" /></button>)}
        </div>
      )}
    </Part>
  );
}

/** Notes of another kind that belong with this (a trip's albums, a home's projects), and a way to add one. */
export function Belongs({ name, of, others, open, add, say }: { name: string; of: PropNote[]; others: PropNote[]; open(n: PropNote, e: MouseEvent): void; add(n: PropNote): void; say: string }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!of.length && !others.length) return null;
  return (
    <Part name={name} count={of.length || undefined} acts={canEdit && others.length > 0 && <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, others.slice(0, 40).map((n) => ({ label: n.title, run: () => add(n) })))}>Add</Btn>}>
      {!of.length && <p className="d-said">{say}</p>}
      <Rows name={name}>{of.map((n) => <Row key={n.path} name={n.title} onOpen={(e) => open(n, e)} />)}</Rows>
    </Part>
  );
}
/** Every note of one type, as the links between packs read them. */
export function useTyped(is: (props: Record<string, unknown>) => boolean): PropNote[] {
  const notes = useApp((s) => s.notes);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => notes.filter((n) => is(n.props ?? {})).map((n) => ({ path: n.path, title: n.title, props: n.props ?? {} })), [notes]);
}

// ── Numbers over time ──

/** One number week by week or fill by fill, oldest first: a line, with every point said under the pointer. */
export function Trend({ name, points, say, also }: { name: string; points: { at: string; value: number }[]; say(v: number): string; also?: ReactNode }) {
  const all = points.map((p) => p.value);
  const low = Math.min(...all);
  const span = Math.max(...all) - low || 1;
  const at = points.map((p, i) => ({ ...p, x: points.length > 1 ? (i / (points.length - 1)) * 100 : 50, y: 90 - ((p.value - low) / span) * 80 }));
  const [first, last] = [points[0], points[points.length - 1]];
  return (
    <figure className="ph-trend">
      <figcaption><b>{name}</b><span>{say(last.value)}</span>{also}</figcaption>
      <div role="img" aria-label={points.map((p) => `${p.at}, ${say(p.value)}`).join('; ')}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={at.map((p) => `${p.x},${p.y}`).join(' ')} /></svg>
        {at.map((p, i) => <i key={i} style={{ left: `${p.x}%`, top: `${p.y}%` }} title={`${p.at}: ${say(p.value)}`} />)}
      </div>
      <p className="d-facts"><span>{first.at}</span>{points.length > 1 && <span>{last.at}</span>}</p>
    </figure>
  );
}

// ── Records as a table ──

/** Whether a part is read as a list or as the full table (sorted, grouped and filtered as the person left it). */
export function useAsTable(key: string): [boolean, ReactNode] {
  const [on, setOn] = useState(() => localStorage.getItem(`ph-table-${key}`) === '1');
  useEffect(() => setOn(localStorage.getItem(`ph-table-${key}`) === '1'), [key]);
  return [
    on,
    <Tool key="look" icon={on ? 'list' : 'table'} name={on ? 'As a list' : 'As a table'} onClick={() => {
      localStorage.setItem(`ph-table-${key}`, on ? '' : '1');
      setOn(!on);
    }} />,
  ];
}

/** A pack's records in the views the vault keeps for this part, each value changed by the pack's own job. */
export function RecordTables({ module, part, made, records, editable, people = [], open }: { module: string; part: string; made: RecordViewDef[]; records: WsRecord[]; editable: Record<string, string[]>; people?: string[]; open(r: WsRecord): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const { options, save } = useWorkOptions(module);
  const saved = options?.[module]?.views ?? {};
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void window.nv.today.data().then((d) => live && setMe(d.me ?? null), () => undefined);
    return () => void (live = false);
  }, []);
  const ctx = useMemo<RecordCtx>(
    () => ({
      canEdit,
      fields: fieldsOf(records),
      editable: (r) => editable[r.kind] ?? [],
      setField: async (r: WsRecord, field: string, value: FieldValue) =>
        (await workDid(workCall<string | null>(module, 'set-field', { kind: r.kind, id: r.id, path: r.path ?? null, ref: r.ref ?? null, field, value }).then((said) => ({ said })), (x) => x.said ?? '')) !== null,
      open: (r, e) => (r.path && (e?.ctrlKey || e?.metaKey) ? A.openPath(r.path, { where: 'tab' }) : open(r)),
      plan: () => null,
      drop: () => undefined,
      byId: new Map(records.map((r) => [r.id, r])),
      people,
      me,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, canEdit, module, me],
  );
  return (
    <RecordContext.Provider value={ctx}>
      {made.map((first, i) => {
        const key = `${part}:${i}`;
        const keep = (next: RecordViewDef | null) => void save({ views: { [key]: next } as Record<string, unknown> });
        const def = saved[key] ? ({ ...cleanRecordView(saved[key]), scope: 'vault' } as RecordViewDef) : first;
        return <RecordView key={key} def={def} records={records} titled={made.length > 1} hideFills onChange={keep} onReset={saved[key] ? () => keep(null) : undefined} />;
      })}
    </RecordContext.Provider>
  );
}

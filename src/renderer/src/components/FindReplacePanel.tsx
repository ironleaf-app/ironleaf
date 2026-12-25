// Find and replace in every note: each change is shown on its line before it is made, with its own tick, and one Undo
// puts them all back.

import { startTransition, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { ReplaceFile, ReplaceMatch, ReplacePreview, ReplaceQuery } from '../../../shared/vault-replace';
import { plural } from '../../../shared/words';
import { Btn, Field, None, Part, Pick, Tick, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { called } from '../desk/sheets/places/parts';
import * as A from '../state/actions';
import { getState, showError, toast } from '../state/store';
import { pickFolder } from './Pickers';

const key = (path: string, id: number) => `${path}\u0000${id}`;
const placeOf = (path: string) => path.split('/').slice(0, -1).join(' / ');
const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity };

/** The words being looked for, kept while one of the notes found is open. */
let kept: ReplaceQuery | null = null;

/** A line with its change in it, and as much either side as shows where it is. */
function Changed({ m }: { m: ReplaceMatch }) {
  const before = m.before.slice(0, m.col);
  const after = m.before.slice(m.col + m.found.length);
  return (
    <span>
      {before.length > 120 ? before.slice(before.indexOf(' ', before.length - 100) + 1) : before}
      <del>{m.found}</del>
      {m.replacement && <ins>{m.replacement}</ins>}
      {after.length > 180 ? after.slice(0, after.indexOf(' ', 140)) : after}
    </span>
  );
}

export function FindReplacePanel({ onClose }: { onClose(): void }) {
  const [q, setQ] = useState<ReplaceQuery>(() => kept ?? { find: '', replace: '', regex: false, matchCase: false, wholeWord: false, folder: '' });
  const [preview, setPreview] = useState<ReplacePreview | null>(null);
  // The words the changes shown were found with: only those are ever made.
  const [shownQ, setShownQ] = useState<ReplaceQuery>(q);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => void (kept = null), []);
  // What is found follows the typing, a moment after it stops.
  useEffect(() => {
    if (!q.find) return setPreview(null);
    let live = true;
    const t = setTimeout(() => {
      window.nv.replace.preview(q).then((p) => live && startTransition(() => {
        setPreview(p);
        setShownQ(q);
        setOff(new Set());
      }), (err) => live && showError(err));
    }, 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  const files = preview?.files ?? [];
  const on = (f: ReplaceFile) => f.matches.filter((m) => !off.has(key(f.path, m.id)));
  const count = files.reduce((n, f) => n + on(f).length, 0);
  const all = files.reduce((n, f) => n + f.matches.length, 0);
  const set = (patch: Partial<ReplaceQuery>) => setQ((was) => ({ ...was, ...patch }));
  const turn = (of: ReplaceFile[], ids: number[] | null, to: boolean) =>
    setOff((was) => {
      const next = new Set(was);
      for (const f of of) for (const m of f.matches) if (!ids || ids.includes(m.id)) next[to ? 'delete' : 'add'](key(f.path, m.id));
      return next;
    });
  const open = (e: React.MouseEvent, path: string) => {
    kept = q;
    onClose();
    A.openPath(path, { where: A.whereOf(e) });
  };
  const replace = async () => {
    const picks = files.map((f) => ({ path: f.path, version: f.version ?? '', ids: on(f).map((m) => m.id) })).filter((p) => p.ids.length);
    const { words, undo } = await window.nv.replace.apply(shownQ, picks);
    onClose();
    toast(words, undo ? { label: 'Undo', run: () => void window.nv.replace.undo(undo).then(toast, showError) } : undefined, 15_000);
  };
  // Enter never replaces from a box: it goes on to what was found, and turns the tick it is on.
  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (e.target.type === 'checkbox') e.target.click();
    else list.current?.querySelector('button')?.focus();
  };
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    onEnter(e);
    if (!STEP[e.key]) return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('button, input')];
    e.preventDefault();
    stops[Math.max(0, Math.min(stops.length - 1, stops.indexOf(e.target as HTMLElement) + STEP[e.key]))]?.focus();
  };
  const changes = useMemo(
    () =>
      files.map((f, i) => (
        <Part
          key={f.path}
          name={
            <>
              <Tick on={on(f).length === f.matches.length} name={`Every change in ${called(f.title)}`} onChange={(to) => turn([f], null, to)} />
              <button type="button" title="Open the note" tabIndex={i ? -1 : 0} onClick={(e) => open(e, f.path)}>{called(f.title)}</button>
            </>
          }
          count={f.matches.length}
          acts={<span className="d-count">{placeOf(f.path)}</span>}
        >
          {f.matches.map((m) => (
            <label key={m.id}>
              <input type="checkbox" className="d-tick" tabIndex={-1} checked={!off.has(key(f.path, m.id))} onChange={(e) => turn([f], [m.id], e.target.checked)} />
              <small title={`Line ${m.line + 1}`}>{m.line + 1}</small>
              <Changed m={m} />
            </label>
          ))}
        </Part>
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as long as the notes are many: only when what is shown changes
    [preview, off, q],
  );
  const where = q.folder.replaceAll('/', ' / ');
  return (
    <Ask
      wide
      title="Find and replace in all notes"
      say={!q.find && 'Every change is shown here before it is made.'}
      ok={count ? `Replace ${count}` : 'Replace'}
      onGo={count && shownQ === q ? replace : undefined}
      more={all > 0 && <Btn kind="quiet" onClick={() => turn(files, null, !count)}>{count ? 'Untick all' : 'Tick all'}</Btn>}
      onClose={onClose}
    >
      <div className="d-form" onKeyDown={onEnter}>
        <Field name="Find" help={q.regex && 'A pattern, as in Acme( Ltd)?'}>
          <input className="d-box" value={q.find} spellCheck={false} onFocus={(e) => e.target.select()} onChange={(e) => set({ find: e.target.value })} />
        </Field>
        <Field name="Replace with" help={q.regex ? '$1 is what the first bracket found' : !!q.find && !q.replace && 'Left empty, the words are taken out'}>
          <input className="d-box" value={q.replace} spellCheck={false} onChange={(e) => set({ replace: e.target.value })} />
        </Field>
      </div>
      <div className="d-bar sl-bar">
        <label className="sl-tick"><Tick on={q.matchCase} name="Match case" onChange={(matchCase) => set({ matchCase })} />Match case</label>
        <label className="sl-tick"><Tick on={q.wholeWord} name="Whole words" onChange={(wholeWord) => set({ wholeWord })} />Whole words</label>
        <label className="sl-tick"><Tick on={q.regex} name="Pattern" onChange={(regex) => set({ regex })} />Pattern</label>
        <span className="d-gap" />
        <Pick
          name="Which notes"
          menu={() => [
            { label: 'All notes', checked: !q.folder, run: () => set({ folder: '' }) },
            { label: 'Choose a folder', icon: 'folder', run: () => void pickFolder(getState().folders).then((folder) => folder !== null && set({ folder })) },
          ]}
        >
          {where || 'All notes'}
        </Pick>
      </div>
      {!q.find ? null : preview?.error ? <p className="sl-wrong" role="alert">{preview.error}</p> : !preview ? <Wait lines={4} name="Looking" /> : !all ? (
        <None title={`No note${where && ` in ${where}`} says “${shownQ.find}”.`} />
      ) : (
        <>
          <p className="d-said" role="status">
            {count ? `${plural(count, 'change')} in ${plural(files.filter((f) => on(f).length).length, 'note')}. One Undo puts them all back.` : 'Nothing is ticked, so nothing will change.'}
            {preview.total > all ? ` ${preview.total - all} more are not shown. Look for something narrower to see them.` : preview.skipped > 0 && ' Private notes are left alone.'}
          </p>
          <div ref={list} className="sl-list d-scroll pl-woven rd-changes" onKeyDown={walk}>{changes}</div>
        </>
      )}
    </Ask>
  );
}

// A view's form: its name and one box for each of its properties, opened from the view's menu or from a link to it
// ([[view#form]]). Each time it is filled in there is a new note. What it asks is kept in the view's file.

import { useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { readViewFile, writeViewFile } from '../../../../shared/base-file';
import { isoDay } from '../../../../shared/days';
import { propKind } from '../../../../shared/frontmatter';
import { typeForFolder } from '../../../../shared/note-types';
import { fitTypedName } from '../../../../shared/paths';
import { linkFor, relationTargets, resolveRelation } from '../../../../shared/relation-links';
import { fieldInput, fieldOptions, formKeys, formValues, validateForm } from '../../../../shared/view-forms';
import { isField, newNoteText, propWords, valueOf, viewName, viewRelation } from '../../../../shared/views';
import { Btn, Field, Slip, Switch, Tick, Tool, Wait } from '../../desk/kit/parts';
import { pickNote, useNamed, usedIn } from '../../desk/sheets/view/notes';
import { useNotes } from '../../desk/sheets/view/useNotes';
import { useViewFile } from '../../desk/sheets/view/useViewFile';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { getNoteTypes, newNoteOfType } from '../../state/noteTypes';
import { showError, toast, useApp } from '../../state/store';

type Answer = string | boolean | string[];
let open: string | null = null;
const listeners = new Set<() => void>();
const show = (path: string | null) => {
  open = path;
  listeners.forEach((l) => l());
};
export const openFormDialog = ({ viewPath }: { viewPath: string }): void => show(viewPath);

export function FormDialogHost() {
  const path = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => open);
  return path && <Form key={path} path={path} />;
}

function Form({ path }: { path: string }) {
  const { text, setText, failed } = useViewFile(path);
  const canEdit = useApp((s) => s.canEdit);
  const [name, setName] = useState('');
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [missing, setMissing] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const def = useMemo(() => readViewFile(path, text ?? '').def, [path, text]);
  const { source, known } = useNotes(def);
  const folder = def.source.kind === 'folder' ? def.source.value : undefined;
  const must = new Set((def.form?.required ?? []).map((k) => k.toLowerCase()));
  const hidden = new Set((def.form?.hidden ?? []).map((k) => k.toLowerCase()));
  const fields = formKeys(def).map((key) => {
    const kind = known.get(key.toLowerCase())?.kind ?? propKind(key, source[0] && valueOf(source[0], key));
    const options = fieldOptions(usedIn(source.slice(0, 200), key), kind);
    return { key, kind, options, label: propWords(key), required: must.has(key.toLowerCase()), input: fieldInput(kind, viewRelation(def, key, source), !!options) };
  });
  const setForm = (patch: NonNullable<typeof def.form>) => {
    const next = writeViewFile(path, text ?? '', { ...def, form: { ...def.form, ...patch } });
    if (canEdit) docs.update(path, next, 'view');
    else setText(next);
  };
  const flip = (set: Set<string>, key: string, on: boolean) => [...set].filter((k) => k !== key.toLowerCase()).concat(on ? [key] : []);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const typed = name.replace(/[\\/]/g, ' ').replace(/\s+/g, ' ').trim();
    const wrong = validateForm(typed, fields, answers);
    setMissing(wrong);
    if (wrong.length) return;
    try {
      const values = formValues(fields, answers);
      const fit = fitTypedName(typed);
      const kept = fit.name || 'Untitled';
      const type = folder ? typeForFolder(folder, getNoteTypes()) : undefined;
      if (type) await newNoteOfType(type.id, { folder, where: 'tab', values, title: kept });
      else await A.newNote(folder, 'tab', newNoteText(def, values), kept);
      toast(`Added “${kept}”.${fit.cut ? ' That name was shortened to fit.' : ''}`);
      show(null);
    } catch (err) {
      showError(err);
    }
  };

  const box = (f: (typeof fields)[number]): ReactNode => {
    const v = answers[f.key];
    const words = typeof v === 'string' ? v : '';
    const set = (next: Answer) => setAnswers((a) => ({ ...a, [f.key]: next }));
    switch (f.input) {
      case 'relation':
        return <Links field={f.key} label={f.label} folder={folder} links={Array.isArray(v) ? v : []} onChange={set} />;
      case 'checkbox':
        return <Field name={f.label}><Switch on={v === true} name={f.label} onChange={set} /></Field>;
      case 'date':
        return <Field name={f.label}><input className="d-box" type={f.kind === 'datetime' ? 'datetime-local' : 'date'} value={words} onChange={(e) => set(e.target.value)} />{!words && <button type="button" className="d-link rc-today" onClick={() => set(f.kind === 'datetime' ? `${isoDay(new Date())}T${new Date().toTimeString().slice(0, 5)}` : isoDay(new Date()))}>{f.kind === 'datetime' ? 'Now' : 'Today'}</button>}</Field>;
      case 'choice':
        return <Field name={f.label}><select className="d-box" value={words} onChange={(e) => set(e.target.value)}><option value="">None yet</option>{f.options!.map((o) => <option key={o} value={o}>{o}</option>)}</select></Field>;
      default:
        return <Field name={f.label}><input className="d-box" inputMode={f.input === 'number' ? 'decimal' : undefined} value={words} placeholder={f.kind === 'tags' || f.kind === 'list' ? 'With commas between' : undefined} onChange={(e) => set(e.target.value)} /></Field>;
    }
  };
  const title = def.form?.title?.trim() || `New in ${viewName(path)}`;
  return (
    <Slip wide={fields.length > 4 || asking} onClose={() => show(null)} name={title}>
      <form className="d-slip-in" onSubmit={(e) => void add(e)}>
        <h2>{title}</h2>
        {def.form?.note?.trim() && <p className="d-slip-say">{def.form.note.trim()}</p>}
        {failed ? <p className="d-late">This view can’t be opened. {failed}</p> : text === null ? <Wait lines={4} name="Opening the form" /> : asking ? (
          <>
            <div className="d-form">
              <Field name="Heading"><input className="d-box" value={def.form?.title ?? ''} placeholder={title} onChange={(e) => setForm({ title: e.target.value || undefined })} /></Field>
              <Field name="A line under it"><input className="d-box" value={def.form?.note ?? ''} placeholder="One for each bake" onChange={(e) => setForm({ note: e.target.value || undefined })} /></Field>
            </div>
            <table className="d-table">
              <thead><tr><th scope="col">Property</th><th scope="col">Ask for it</th><th scope="col">It must be filled in</th></tr></thead>
              <tbody>{def.columns.filter((c) => !isField(c)).map((c) => <tr key={c}><td>{propWords(c)}</td><td><Tick on={!hidden.has(c.toLowerCase())} name={`Ask for ${propWords(c)}`} onChange={(on) => setForm({ hidden: flip(hidden, c, !on) })} /></td><td><Tick on={must.has(c.toLowerCase())} disabled={hidden.has(c.toLowerCase())} name={`${propWords(c)} must be filled in`} onChange={(on) => setForm({ required: flip(must, c, on) })} /></td></tr>)}</tbody>
            </table>
          </>
        ) : (
          <>
            <Field name="Name"><input className="d-box" value={name} autoFocus onChange={(e) => setName(e.target.value)} /></Field>
            {fields.length > 0 && <div className="d-form">{fields.map((f) => <div key={f.key}>{box(f)}</div>)}</div>}
          </>
        )}
        {missing.length > 0 && !asking && <p className="d-late" role="alert">{missing.join(' ')}</p>}
        <div className="d-slip-acts">
          <Btn kind="quiet" disabled={text === null} onClick={() => setAsking(!asking)}>{asking ? 'Back to the form' : 'What it asks'}</Btn>
          <span className="d-gap" />
          <Btn kind="quiet" onClick={() => show(null)}>Cancel</Btn>
          {!asking && <button type="submit" className="d-btn" data-kind="main" disabled={!canEdit || text === null || !!failed}>Add it</button>}
        </div>
      </form>
    </Slip>
  );
}

/** Notes this one links to, picked one at a time. */
function Links({ field, label, folder, links, onChange }: { field: string; label: string; folder?: string; links: string[]; onChange(next: string[]): void }) {
  const notes = useNamed();
  const paths = resolveRelation(relationTargets(links), notes);
  const nameOf = (link: string) => notes.find((n) => n.path === resolveRelation(relationTargets([link]), notes)[0])?.title ?? relationTargets([link])[0] ?? link;
  const more = async () => {
    const of = folder ? (typeForFolder(folder, getNoteTypes())?.id ?? null) : null;
    const to = await pickNote({ words: `${label}: which note?`, field, of, folder: A.newNoteFolder(folder), notes, not: paths });
    if (to) onChange([...links, linkFor(to, [...notes, to])]);
  };
  return (
    <div className="d-field" role="group" aria-label={label}>
      <span>{label}</span>
      {links.map((l) => <span key={l} className="rc-link-of">{nameOf(l)}<Tool icon="close" size={13} name={`Take ${nameOf(l)} off`} onClick={() => onChange(links.filter((x) => x !== l))} /></span>)}
      <Btn onClick={() => void more()}>{links.length ? 'Link another' : 'Link a note'}</Btn>
    </div>
  );
}

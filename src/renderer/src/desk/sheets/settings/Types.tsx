// Settings, Notes and files: what a note can be. Each kind has a folder, the fields it starts with and a page of its own;
// kinds of the person's own are made and changed on a slip. Kept in the notes, so they travel with them.

import { useMemo, useState } from 'react';
import { addCustomType, COLOR_WORDS, countTypes, deleteCustomType, editCustomType, FIELD_KIND_WORDS, FIELD_KINDS, hideType, moveType, NOTE_TYPE, renameType, TYPE_COLORS, TYPE_ICONS, type FieldKind, type NoteType, type TypeField } from '../../../../../shared/note-types';
import { LAYOUT_WORDS, LAYOUTS, type ViewLayout } from '../../../../../shared/views';
import { confirm, form } from '../../../components/Dialogs';
import { Icon, type IconName } from '../../../components/Icon';
import type { MenuItem } from '../../../components/Menu';
import { changeTypes, openTypePage, typesProblem, useAllNoteTypes } from '../../../state/noteTypes';
import { showError, useApp, usePrefs } from '../../../state/store';
import { Btn, Field, Row, Rows, Slip, Tool } from '../../kit/parts';
import { plural } from '../../../../../shared/words';
import { Setting } from './parts';

type Draft = Pick<NoteType, 'name' | 'plural' | 'icon' | 'color' | 'folder' | 'fields' | 'template'> & { id: string | null; layout: ViewLayout };

const BLANK: Draft = { id: null, name: '', plural: '', icon: 'tag', color: 'teal', folder: '', layout: 'table', fields: [{ key: '', kind: 'text' }], template: '' };
const run = (change: Parameters<typeof changeTypes>[0]) => void changeTypes(change).catch(showError);

function TypeSlip({ draft, onDone }: { draft: Draft; onDone(): void }) {
  const [d, setD] = useState(draft);
  const put = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const field = (i: number, patch: Partial<TypeField>) => put({ fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const more = d.plural.trim() || (d.name.trim() ? `${d.name.trim()}s` : '');
  const save = () => {
    const input = { ...d, plural: d.plural.trim() || undefined, folder: d.folder.trim() || undefined, fields: d.fields.filter((f) => f.key.trim()).map((f) => ({ ...f, key: f.key.trim(), ...(f.kind === 'choice' ? { options: (f.options ?? []).filter(Boolean) } : {}) })) };
    void changeTypes((c, ctx) => (d.id ? editCustomType(c, ctx, d.id, input) : addCustomType(c, ctx, input).config)).then(onDone, showError);
  };
  return (
    <Slip wide onClose={onDone} name={d.id ? 'Change the type' : 'A new type'}>
      <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), save())}>
        <h2>{d.id ? `Change ${draft.name}` : 'A new type of note'}</h2>
        <div className="d-form">
          <Field name="Name"><input className="d-box" autoFocus value={d.name} placeholder="Recipe" onChange={(e) => put({ name: e.target.value })} /></Field>
          <Field name="More than one"><input className="d-box" value={d.plural} placeholder={more || 'Recipes'} onChange={(e) => put({ plural: e.target.value })} /></Field>
          <Field name="Kept in"><input className="d-box" value={d.folder} placeholder={more || 'A folder in your notes'} spellCheck={false} onChange={(e) => put({ folder: e.target.value })} /></Field>
          <Field name="Its page shows"><select className="d-box" value={d.layout} onChange={(e) => put({ layout: e.target.value as ViewLayout })}>{LAYOUTS.map((l) => <option key={l} value={l}>{LAYOUT_WORDS[l]}</option>)}</select></Field>
          <Field name="Colour"><select className="d-box" value={d.color} onChange={(e) => put({ color: e.target.value as Draft['color'] })}>{TYPE_COLORS.map((c) => <option key={c} value={c}>{COLOR_WORDS[c]}</option>)}</select></Field>
          <div className="d-field">
            <span>Drawing</span>
            <div className="set-icons" role="radiogroup" aria-label="Drawing">
              {TYPE_ICONS.map((i) => <button key={i} type="button" role="radio" aria-checked={d.icon === i} aria-label={i} onClick={() => put({ icon: i })}><Icon name={i as IconName} size={16} /></button>)}
            </div>
          </div>
          <div className="d-field" data-wide>
            <span>Fields</span>
            {d.fields.map((f, i) => (
              <div key={i} className="set-field">
                <input className="d-box" value={f.key} placeholder="For example, serves" aria-label="Field name" spellCheck={false} onChange={(e) => field(i, { key: e.target.value })} />
                <select className="d-box" value={f.kind} aria-label="What it holds" onChange={(e) => field(i, { kind: e.target.value as FieldKind })}>{FIELD_KINDS.map((k) => <option key={k} value={k}>{FIELD_KIND_WORDS[k]}</option>)}</select>
                <Tool icon="close" name="Take this field off" onClick={() => put({ fields: d.fields.filter((_, j) => j !== i) })} />
                {f.kind === 'choice' && <input className="d-box" value={(f.options ?? []).join(', ')} aria-label="The choices" placeholder="The choices, with commas: Lead, Quoted, Won" onChange={(e) => field(i, { options: e.target.value.split(',').map((o) => o.trimStart()) })} />}
              </div>
            ))}
            <Btn kind="quiet" onClick={() => put({ fields: [...d.fields, { key: '', kind: 'text' }] })}>Add a field</Btn>
          </div>
          <Field name="First words"><textarea className="d-box" value={d.template} placeholder={'## Ingredients\n\n## Method'} onChange={(e) => put({ template: e.target.value })} /></Field>
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onDone}>Cancel</Btn>
          <Btn kind="main" type="submit" disabled={!d.name.trim()}>{d.id ? 'Save' : 'Add it'}</Btn>
        </div>
      </form>
    </Slip>
  );
}

export function Types() {
  const types = useAllNoteTypes();
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const folder = usePrefs().templatesFolder;
  const counts = useMemo(() => countTypes(notes, types, folder), [notes, types, folder]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState(false);
  const problem = typesProblem();

  const rename = async (t: NoteType) => {
    const a = await form(`Rename ${t.name}`, { message: 'Its notes stay as they are.', fields: [{ id: 'name', label: 'One', value: t.name }, { id: 'plural', label: 'More than one', value: t.plural }], ok: 'Rename it' });
    if (a?.values.name.trim() && a.values.plural.trim()) run((c, ctx) => renameType(c, ctx, t.id, a.values.name, a.values.plural));
  };
  const remove = async (t: NoteType) => {
    const n = counts.get(t.id) ?? 0;
    if (await confirm(`Take away the type “${t.name}”?`, { ok: 'Take it away', danger: true, message: n ? `Its ${plural(n, 'note')} stay where they are, as plain notes.` : 'No notes are this type yet.' })) run((c, ctx) => deleteCustomType(c, ctx, t.id));
  };
  const menu = (t: NoteType, i: number) => (): MenuItem[] => [
    { label: `Open ${t.plural}`, icon: 'external', run: () => openTypePage(t.id) },
    ...(canEdit
      ? [
          { label: t.builtIn ? 'Rename…' : 'Change…', icon: 'pencil' as const, run: () => (t.builtIn ? void rename(t) : setDraft({ ...t, layout: t.view.layout, fields: t.fields.length ? t.fields : BLANK.fields })) },
          ...(t.id === NOTE_TYPE
            ? []
            : [
                { label: 'Move up', icon: 'chevronUp' as const, disabled: i <= 1, run: () => run((c, ctx) => moveType(c, ctx, t.id, -1)) },
                { label: 'Move down', icon: 'chevronDown' as const, disabled: i === types.length - 1, run: () => run((c, ctx) => moveType(c, ctx, t.id, 1)) },
                { label: t.hidden ? 'Show it again' : 'Hide it', icon: 'eye' as const, run: () => run((c, ctx) => hideType(c, ctx, t.id, !t.hidden)) },
              ]),
          ...(t.builtIn ? [] : [{ label: 'Take it away…', icon: 'trash' as const, danger: true, run: () => void remove(t) }]),
        ]
      : []),
  ];

  return (
    <>
      <Setting
        name="Your note types"
        say={problem ?? `What a note can be. ${plural(types.filter((t) => !t.hidden).length, 'type')}: ${types.filter((t) => !t.hidden).map((t) => t.plural.toLowerCase()).join(', ')}.`}
        below={
          open && (
            <Rows name="Your note types">
              {types.map((t, i) => (
                <Row
                  key={t.id}
                  name={t.name}
                  done={t.hidden}
                  facts={<><span>{t.id === NOTE_TYPE ? 'Where new notes go' : t.folder ? `In ${t.folder}` : 'Anywhere'}</span>{t.fields.length > 0 && <span>{t.fields.map((f) => f.key).join(', ')}</span>}{t.hidden && <span>Hidden</span>}</>}
                  aside={plural(counts.get(t.id) ?? 0, 'note')}
                  onOpen={() => openTypePage(t.id)}
                  menu={menu(t, i)}
                />
              ))}
            </Rows>
          )
        }
      >
        <Btn aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close the list' : 'See them'}</Btn>
      </Setting>
      <Setting name="Add a type of your own" say="A recipe, a supplier, a site visit: its own fields and folder.">
        <Btn disabled={!canEdit} onClick={() => setDraft(BLANK)}>Add a type</Btn>
      </Setting>
      {draft && <TypeSlip draft={draft} onDone={() => setDraft(null)} />}
    </>
  );
}

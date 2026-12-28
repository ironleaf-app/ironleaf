// SPDX-License-Identifier: AGPL-3.0-or-later
// A button in a note, made or changed (9.0): what it says, then what it does, one step after another, each a sentence whose
// words are chosen where they stand. Kept in the note as plain lines (src/shared/buttons.ts).

import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { MAX_STEPS, type ButtonAction, type ButtonSpec } from '../../../shared/buttons';
import { isMachineProp } from '../../../shared/frontmatter';
import { GALLERY } from '../../../shared/template-gallery';
import { Btn, Field, Slip, Tool } from '../desk/kit/parts';
import { useRead } from '../desk/sheets/settings/parts';
import { Pieces, SlotLists, slotsOf, Tokens, type Lists, type Piece, type Slot } from '../desk/sheets/settings/sentence';
import { COMMANDS } from '../state/commands';
import { getState } from '../state/store';

type Kind = ButtonAction['kind'];
type Step = Record<string, string> & { kind: Kind };
const DOES: Record<Kind, [string, ...Piece[]]> = {
  task: ['add a task', 'saying', { at: 'words', hint: 'Ring the plumber', needs: 'the words of the task', fill: true }, 'to', { at: 'to', hint: 'today’s note', from: 'notes' }],
  line: ['add a line', 'saying', { at: 'words', hint: '- {{date}} rang them', needs: 'the words of the line', fill: true }, 'to', { at: 'to', hint: 'the end of this note', from: 'notes' }],
  set: ['change a detail of this note', ',', { at: 'key', hint: 'status', needs: 'which detail', from: 'props' }, 'to', { at: 'value', hint: 'nothing', fill: true }],
  template: ['make a note', 'from the template', { at: 'name', hint: 'choose one', needs: 'a template', from: 'templates' }],
  open: ['open', { at: 'target', hint: 'a note', needs: 'what to open', from: 'notes' }],
  command: ['do something in Ironleaf', ',', { at: 'id', hint: 'Start a timer', needs: 'what to do', from: 'commands' }],
};
const KINDS = Object.keys(DOES) as Kind[];
const FILL = ['date', 'time', 'day', 'title', 'note'];

const said = (s: Step, slot: Slot) => (s[slot.at] ?? '').trim();
const lacks = (s: Step) => slotsOf(DOES[s.kind], s).find((slot) => slot.needs && !said(s, slot))?.needs;
const asStep = (a: ButtonAction): Step => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v ?? ''])) as Step;
const asAction = (s: Step): ButtonAction => {
  const at = (k: string) => (s[k] ?? '').trim();
  switch (s.kind) {
    case 'task': return { kind: 'task', words: at('words'), to: at('to') || null };
    case 'line': return { kind: 'line', words: at('words'), to: at('to') || null };
    case 'set': return { kind: 'set', key: at('key'), value: at('value') };
    case 'template': return { kind: 'template', name: at('name') };
    case 'open': return { kind: 'open', target: at('target') };
    case 'command': return { kind: 'command', id: COMMANDS.find((c) => c.name === at('id'))?.id ?? at('id') };
  }
};
/** A command is asked for by the name it goes by. */
const named = (s: Step): Step => (s.kind === 'command' ? { ...s, id: COMMANDS.find((c) => c.id === s.id)?.name ?? s.id } : s);

export function ButtonDialog({ path, button, done, onClose }: { path: string; button?: ButtonSpec; done(button: ButtonSpec | null): void; onClose(): void }) {
  const [label, setLabel] = useState(button?.label ?? '');
  const [steps, setSteps] = useState<Step[]>(() => (button?.steps.length ? button.steps.map((a) => named(asStep(a))) : [asStep({ kind: 'task', words: '', to: null })]));
  const [need, setNeed] = useState('');
  const [templates] = useRead(() => window.nv.templates.list());
  const list = useRef<HTMLOListElement>(null);
  const title = useId();
  const lists = useMemo((): Lists => {
    const { notes, byPath } = getState();
    const mine = Object.keys(byPath.get(path)?.props ?? {});
    const all = [...new Set([...mine, ...notes.flatMap((n) => Object.keys(n.props ?? {}))])].filter((k) => !isMachineProp(k));
    const own = templates?.templates.map((t): [string, string] => [t.name, t.name]) ?? [];
    return {
      notes: notes.map((n) => n.title),
      props: all.slice(0, 200),
      templates: [...own, ...GALLERY.filter((g) => !own.some(([n]) => n === g.name)).map((g): [string, string] => [g.name, g.name])],
      commands: COMMANDS.filter((c) => !c.aliasOf).map((c) => c.name.replace(/…$/, '')),
    };
  }, [path, templates]);
  const change = (i: number, next: Step) => (setNeed(''), setSteps((all) => all.map((s, n) => (n === i ? next : s))));
  const move = (i: number, by: number) => setSteps((all) => { const next = [...all]; next.splice(i + by, 0, ...next.splice(i, 1)); return next; });
  const add = () => {
    setSteps((all) => [...all, asStep({ kind: 'line', words: '', to: null })]);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(':scope > :last-child select')?.focus());
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    const missing = steps.map(lacks).findIndex(Boolean);
    if (missing >= 0) return setNeed(`${steps.length > 1 ? `Step ${missing + 1}` : 'It'} needs ${lacks(steps[missing])}.`);
    onClose();
    done({ label: label.trim(), steps: steps.map(asAction), unread: button?.unread ?? [] });
  };
  return (
    <Slip wide onClose={onClose} name={button ? 'Change the button' : 'A button'} className="bt-slip">
      <form onSubmit={save}>
        <h2>{button ? 'Change the button' : 'A button'}</h2>
        <Field name="What it says"><input type="text" className="d-box" value={label} maxLength={60} placeholder="Log a call" autoFocus onChange={(e) => setLabel(e.target.value)} /></Field>
        <div className="bt-does">
          <h3 id={title}>When it is pressed</h3>
          <ol ref={list} aria-labelledby={title} data-one={steps.length === 1 || undefined}>
            {steps.map((s, i) => (
              <li key={i}>
                <p className="set-says">
                  {i ? 'Then ' : ''}
                  <select className="set-slot" aria-label={`Step ${i + 1}`} value={s.kind} onChange={(e) => change(i, { ...s, kind: e.target.value as Kind })}>
                    {KINDS.map((k) => <option key={k} value={k}>{DOES[k][0]}</option>)}
                  </select>
                  <Pieces pieces={DOES[s.kind].slice(1)} of={s} lists={lists} said={(slot) => said(s, slot)} onSave={(at, v) => change(i, { ...s, [at]: v })} />.
                  <Tokens of={FILL} />
                </p>
                {steps.length > 1 && (
                  <span className="bt-moves">
                    <Tool icon="chevronUp" name={`Do step ${i + 1} sooner`} disabled={!i} onClick={() => move(i, -1)} />
                    <Tool icon="chevronDown" name={`Do step ${i + 1} later`} disabled={i === steps.length - 1} onClick={() => move(i, 1)} />
                    <Tool icon="close" name={`Take step ${i + 1} out`} onClick={() => setSteps((all) => all.filter((_, n) => n !== i))} />
                  </span>
                )}
              </li>
            ))}
          </ol>
          {steps.length < MAX_STEPS && <Btn kind="quiet" onClick={add}>Add another step</Btn>}
        </div>
        <SlotLists lists={{ notes: lists.notes, props: lists.props, commands: lists.commands }} />
        <div className="d-slip-acts">
          {button && <Btn kind="danger" onClick={() => (onClose(), done(null))}>Take it away</Btn>}
          {need && <span className="set-wrong" role="alert">{need}</span>}
          <span className="d-gap" />
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit">{button ? 'Save' : 'Put it in'}</Btn>
        </div>
      </form>
    </Slip>
  );
}

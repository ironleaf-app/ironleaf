// Rules: when this happens, do that. Each rule is one sentence whose words are changed where they stand; it runs on
// this PC as things happen (src/main/rules.ts), and everything it did is listed under them, with Undo.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ACTION_LABELS, cleanRules, DEFAULT_TASK_TARGET, EMPTY_RULES, RULE_ACTIONS, RULE_TRIGGERS, ruleWords, type Rule, type RuleActionKind, type RuleLogEntry, type RulesFile, type RuleTriggerKind } from '../../../../shared/rules';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { Btn, None, Part, Row, Rows, SheetPage, Switch, Tool, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { Box, useRead, when } from './settings/parts';

type Draft = { id: string; when: RuleTriggerKind; then: RuleActionKind; enabled?: boolean } & Record<string, unknown>;
interface Slot {
  at: string;
  hint: string;
  /** What to ask for while it is empty; without it, it may stay empty. */
  needs?: string;
  from?: 'folders' | 'notes' | 'templates' | 'channels';
  /** Words with things filled in as the rule runs. */
  fill?: boolean;
}

/** Each happening and each deed: how it reads, then the words between the things you choose. */
const WHEN: Record<RuleTriggerKind, [string, ...(string | Slot)[]]> = {
  'task-ticked': ['a task is ticked', 'tagged #', { at: 'tag', hint: 'invoice', needs: 'a tag to watch for' }],
  'note-made': ['a note is made', 'in', { at: 'folder', hint: 'Meetings', needs: 'a folder to watch', from: 'folders' }],
  'property-changed': ['a property changes', ',', { at: 'propKey', hint: 'status', needs: 'a property to watch' }, 'to', { at: 'propValue', hint: 'anything' }],
  'meeting-ended': ['a meeting is written up', 'in', { at: 'folder', hint: 'any folder', from: 'folders' }],
  'email-filed': ['an email is filed', 'in', { at: 'folder', hint: 'any folder', from: 'folders' }],
  'scan-filed': ['a scan is filed', 'in', { at: 'folder', hint: 'any folder', from: 'folders' }],
};
const THEN: Record<RuleActionKind, [string, ...(string | Slot)[]]> = {
  'append-line': ['add a line', 'to', { at: 'note', hint: 'Money log', needs: 'a note to write in', from: 'notes' }, 'saying', { at: 'line', hint: '- {{title}} ({{date}})', fill: true }],
  'apply-template': ['start it from the template', { at: 'template', hint: 'choose one', needs: 'a template', from: 'templates' }],
  'set-property': ['set its property', { at: 'setKey', hint: 'reviewed', needs: 'a property to set' }, 'to', { at: 'setValue', hint: 'nothing', fill: true }],
  'add-task': ['add a task', 'to', { at: 'taskTarget', hint: DEFAULT_TASK_TARGET.replace('.md', ''), from: 'notes' }, 'saying', { at: 'taskText', hint: 'Follow up on {{title}}', needs: 'the words of the task', fill: true }],
  'post-channel-recap': ['post a recap', 'in the channel', { at: 'channelId', hint: 'choose one', needs: 'a channel', from: 'channels' }, 'saying', { at: 'recapTemplate', hint: '{{title}}: {{summary}}', fill: true }],
};
const FILLED = { line: '- {{task}} ({{date}}, from {{note}})', setValue: '{{date}}', taskText: 'Follow up on {{title}}', recapTemplate: 'Recap from [[{{title}}]] ({{date}}): {{summary}}' };
const TOKENS = ['title', 'date', 'note', 'task', 'value', 'folder'];
const START: [string, Partial<Rule>][] = [
  ['When a task tagged #invoice is ticked, write it in the Money log.', { when: 'task-ticked', then: 'append-line', tag: 'invoice', note: 'Money log' }],
  ['When a meeting is written up, add a task to send its notes.', { when: 'meeting-ended', then: 'add-task', taskText: 'Send the notes from {{title}}' }],
  ['When a note’s status changes to Done, put the day on it.', { when: 'property-changed', then: 'set-property', propKey: 'status', propValue: 'Done', setKey: 'finished' }],
];

const slots = (d: Draft) => [...WHEN[d.when], ...THEN[d.then]].filter((p): p is Slot => typeof p !== 'string');
/** What is in a slot. A note is named without its ending. */
const said = (d: Draft, s: Slot) => String(d[s.at] ?? '').trim().replace(s.from === 'notes' ? /\.md$/i : '', '');
/** What the rule still needs, or nothing: then it is one the engine takes. */
const lacks = (d: Draft) => slots(d).find((s) => s.needs && !said(d, s))?.needs;
const asRule = (d: Draft): Rule | undefined => (lacks(d) ? undefined : cleanRules({ rules: [d] }).rules[0]);
/** What a rule did, then the rule: "Send the notes from Roast check-in", "When a note is made in Meetings…". */
const deed = (e: RuleLogEntry): [string, string] => {
  const [rule, ...did] = e.words.replaceAll('.md”', '”').split(': ');
  const words = did.join(': ').replace(/^“(?:- (?:\[.\] )?)?([^“”]*)”$/, '$1');
  return words ? [words.replace(/^\p{L}/u, (c) => c.toLocaleUpperCase('en-AU')), rule] : [rule, ''];
};
const asDraft = (r: Partial<Rule>): Draft => ({ ...FILLED, ...r, then: r.then === 'add-line' ? 'append-line' : r.then }) as Draft;

interface Lists { folders: string[]; notes: [string, string][]; templates: [string, string][]; channels: [string, string][] }

function Words({ slot, value, lists, onSave }: { slot: Slot; value: string; lists: Lists; onSave(next: string): void }) {
  const id = `set-${slot.from}`;
  if (slot.from === 'templates' || slot.from === 'channels') {
    const of = lists[slot.from];
    return (
      <select className="set-slot" aria-label={slot.needs} data-empty={value ? undefined : ''} value={value} onChange={(e) => onSave(e.target.value)}>
        {!value && <option value="">{slot.hint}</option>}
        {value && !of.some(([at]) => at === value) && <option value={value}>{A.titleOf(value)}</option>}
        {of.map(([at, name]) => <option key={at} value={at}>{name}</option>)}
      </select>
    );
  }
  return <Box className="set-slot" name={slot.needs ?? slot.hint} value={value} placeholder={slot.hint} list={slot.from && id} fill={slot.fill} onSave={onSave} />;
}

/** The rule as a sentence: every word with a line under it is yours to change. */
function Sentence({ draft, lists, onChange }: { draft: Draft; lists: Lists; onChange(next: Draft): void }) {
  const words = (pieces: (string | Slot)[]) => pieces.map((p, i) => (typeof p === 'string' ? <span key={i}>{p === ',' ? '' : ' '}{p}{p.endsWith('#') ? '' : ' '}</span> : <Words key={p.at} slot={p} value={said(draft, p)} lists={lists} onSave={(v) => onChange({ ...draft, [p.at]: v })} />));
  return (
    <p className="set-says">
      When{' '}
      <select className="set-slot" aria-label="When" value={draft.when} onChange={(e) => onChange({ ...draft, when: e.target.value as RuleTriggerKind })}>
        {RULE_TRIGGERS.map((t) => <option key={t} value={t}>{WHEN[t][0]}</option>)}
      </select>
      {words(WHEN[draft.when].slice(1))},{' '}
      <select className="set-slot" aria-label="Do" value={draft.then} onChange={(e) => onChange({ ...draft, then: e.target.value as RuleActionKind })}>
        {RULE_ACTIONS.map((a) => <option key={a} value={a} title={ACTION_LABELS[a]}>{THEN[a][0]}</option>)}
      </select>
      {words(THEN[draft.then].slice(1))}.
      <span className="set-tokens">
        Filled in as it runs:
        {TOKENS.map((t) => <button key={t} type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); document.execCommand('insertText', false, `{{${t}}}`); }}>{`{{${t}}}`}</button>)}
      </span>
    </p>
  );
}

/** A rule you have. A change that leaves something out waits here until it is whole; the rule works as it did till then. */
function Kept({ rule, lists, onSave, onRemove }: { rule: Rule; lists: Lists; onSave(next: Rule): void; onRemove(): void }) {
  const [draft, setDraft] = useState(() => asDraft(rule));
  // Another rule being saved reads them all again: what waits here stays unless this rule itself changed.
  useEffect(() => setDraft(asDraft(rule)), [JSON.stringify(rule)]);
  const need = lacks(draft);
  const on = rule.enabled !== false;
  return (
    <div className="set-rule" data-off={on ? undefined : ''}>
      <Sentence
        draft={draft}
        lists={lists}
        onChange={(next) => {
          setDraft(next);
          const whole = asRule(next);
          if (whole) onSave(whole);
        }}
      />
      <Tool icon="trash" name="Remove this rule" onClick={onRemove} />
      <Switch on={on} name={ruleWords(rule)} onChange={(v) => onSave({ ...rule, enabled: v ? undefined : false })} />
      {need && <p className="set-wrong" role="status">It needs {need}. Until then it works as it did.</p>}
    </div>
  );
}

function New({ start, lists, onAdd, onClose }: { start: Draft; lists: Lists; onAdd(rule: Rule): void; onClose(): void }) {
  const [draft, setDraft] = useState(start);
  const [need, setNeed] = useState('');
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.querySelector<HTMLElement>('select')?.focus(), []);
  const add = (e: FormEvent) => {
    e.preventDefault();
    const rule = asRule({ ...draft, id: `rule-${Date.now().toString(36)}` });
    if (rule) onAdd(rule);
    else setNeed(lacks(draft) ?? 'something more');
  };
  return (
    <form ref={form} className="set-rule" data-new="" onSubmit={add} onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && onClose()}>
      <Sentence draft={draft} lists={lists} onChange={(next) => { setDraft(next); setNeed(''); }} />
      <div className="set-ask-acts">
        <Btn kind="main" type="submit">Add rule</Btn>
        <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
        {need && <span className="set-wrong" role="alert">It needs {need}.</span>}
      </div>
    </form>
  );
}

export function RulesSheet({ tab, focused }: SheetProps) {
  const [file, setFile] = useState<RulesFile | null>(null);
  const [starting, setStarting] = useState<Draft | null>(null);
  const [all, setAll] = useState(false);
  const folders = useApp((s) => s.folders);
  const notes = useApp((s) => s.notes);
  const [templates] = useRead(() => window.nv.templates.list());
  const [channels] = useRead(() => window.nv.teamChannels.list());
  const read = () => void window.nv.waveB.rules().then(setFile, (err: unknown) => (setFile(EMPTY_RULES), showError(err)));
  // Rules run while you are elsewhere, so what they did is read again on coming back.
  useEffect(read, [focused]);
  const lists: Lists = { folders, notes: notes.map((n) => [n.path, n.title]), templates: templates?.templates.map((t) => [t.path, t.name]) ?? [], channels: channels?.map((c) => [c.id, c.name]) ?? [] };

  const now = useRef(file);
  now.current = file;
  const save = (patch: Partial<RulesFile>) => {
    if (!now.current) return;
    setFile((f) => f && { ...f, ...patch });
    void window.nv.waveB.rulesSave(patch).then(setFile, (err: unknown) => (showError(err), read()));
  };
  const sheet = useRef<HTMLDivElement>(null);
  // When what had the keyboard goes away, it goes on from the rule now in that place, or else from "New rule".
  const goOn = (at = -1) =>
    requestAnimationFrame(() => (sheet.current?.querySelectorAll('.set-rules > .set-rule')[at]?.querySelector('select') ?? sheet.current?.querySelector<HTMLElement>('.d-page-acts button'))?.focus());
  const undo = (e: RuleLogEntry) => void window.nv.waveB.rulesUndo(e.id!).then((r) => { if (r.rules) setFile(r.rules); toast(r.words); }, showError);
  const remove = (rule: Rule) => {
    const at = file!.rules.findIndex((r) => r.id === rule.id);
    save({ rules: file!.rules.toSpliced(at, 1) });
    goOn(at);
    toast('Rule removed.', { label: 'Undo', run: () => save({ rules: now.current!.rules.toSpliced(at, 0, rule) }) });
  };

  const log = file?.log.toReversed() ?? [];
  const working = file?.rules.filter((r) => r.enabled !== false).length ?? 0;
  const begin = () => setStarting(asDraft({ when: 'task-ticked', then: 'append-line' }));
  const close = () => {
    setStarting(null);
    goOn();
  };
  return (
    <SheetPage
      tab={tab}
      room="narrow"
      scroll={sheet}
      title="Rules"
      lede={
        !file ? 'Reading your rules.'
        : !file.rules.length ? 'When this happens, do that. A rule works on this PC, and all it does can be undone.'
        : !file.on ? <>Every rule is off. <button type="button" className="d-link" onClick={() => save({ on: true })}>Turn them on</button></>
        : !working ? (file.rules.length === 1 ? 'Your rule is switched off.' : 'All your rules are switched off.')
        : `${plural(working, 'rule')} working${log[0] ? `, the last time ${when(log[0].at)}` : ', none needed yet'}.`
      }
      acts={!starting && <Btn kind="main" onClick={begin}>New rule</Btn>}
      menu={() => [{ label: file?.on === false ? 'Turn the rules on' : 'Turn every rule off', run: () => save({ on: file?.on === false }) }]}
    >
      <datalist id="set-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
      <datalist id="set-notes">{lists.notes.slice(0, 400).map(([at, name]) => <option key={at} value={name} />)}</datalist>
      {starting && <New start={starting} lists={lists} onClose={close} onAdd={(rule) => { save({ rules: [...now.current!.rules, rule] }); close(); }} />}
      {!file && <Wait lines={4} name="Reading your rules" />}
      {file && !file.rules.length && !starting && (
        <Part name="To start from">
          <Rows name="Rules to start from">{START.map(([words, rule]) => <Row key={words} name={words} onOpen={() => setStarting(asDraft(rule))} />)}</Rows>
        </Part>
      )}
      {file && file.rules.length > 0 && <div className="set-rules" data-off={file.on ? undefined : ''}>{file.rules.map((r) => <Kept key={r.id} rule={r} lists={lists} onSave={(next) => save({ rules: file.rules.map((x) => (x.id === r.id ? next : x)) })} onRemove={() => remove(r)} />)}</div>}
      {log.length > 0 && (
        <Part name="What they did" count={log.length}>
          <Rows name="What the rules did">
            {(all ? log : log.slice(0, 10)).map((e) => (
              <Row key={e.id ?? e.at} name={deed(e)[0]} say={deed(e)[1]} aside={e.undoneAt ? 'Undone' : when(e.at)} onOpen={e.targetPath ? () => A.openPath(e.targetPath!) : undefined} acts={e.id && e.undo && !e.undoneAt && <Btn kind="quiet" onClick={() => undo(e)}>Undo</Btn>} />
            ))}
          </Rows>
          {!all && log.length > 10 && <Btn kind="quiet" onClick={() => setAll(true)}>Show all {log.length}</Btn>}
        </Part>
      )}
      {file && file.rules.length > 0 && !log.length && <None title="Nothing done yet">Each time a rule works it is written here, with Undo.</None>}
    </SheetPage>
  );
}

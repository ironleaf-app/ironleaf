// Rules: when this happens, do that. Each rule is one sentence whose words are changed where they stand, with how often it
// has worked under it. It runs on this PC as things happen (src/main/rules.ts), and everything it did is listed beside
// them, with Undo.

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { addDays, isoOf, midDay } from '../../../../shared/hub';
import { ACTION_LABELS, actionsFor, cleanRules, DEFAULT_TASK_TARGET, EMPTY_RULES, LOG_MAX, RULE_TRIGGERS, ruleWords, type Rule, type RuleActionKind, type RuleLogEntry, type RulesFile, type RuleTriggerKind } from '../../../../shared/rules';
import { dayIn, nextTime, timeWords, type Schedule } from '../../../../shared/rule-clock';
import { plural } from '../../../../shared/words';
import { isMachineProp } from '../../../../shared/frontmatter';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { EachDay, type Sum, Tally } from '../kit/figures';
import { Btn, Part, Row, Rows, SheetPage, Switch, Tool, Wait, Word } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { dayWords } from './meeting/say';
import { Pieces, SlotLists, slotsOf, Tokens, type Lists, type Piece, type Slot } from './settings/sentence';
import { useRead } from './settings/parts';

type Draft = { id: string; when: RuleTriggerKind; then: RuleActionKind; enabled?: boolean } & Record<string, unknown>;
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d): [string, string] => [d, `every ${d.replace(/^./, (c) => c.toUpperCase())}`]);
const EVERY: [string, string][] = [['day', 'every day'], ['weekday', 'every weekday'], ...WEEK, ['month', 'every month']];
const MONTH_DAYS = Array.from({ length: 31 }, (_, i): [string, string] => [String(i + 1), i === 30 ? 'on the last day' : `on the ${i + 1}${i > 9 && i < 13 ? 'th' : (['st', 'nd', 'rd'][i % 10] ?? 'th')}`]);
const BEFORE: [string, string][] = [['', 'on the day'], ...[1, 2, 3, 5].map((n): [string, string] => [String(n), `${plural(n, 'day')} before`]), ['7', 'a week before'], ['14', 'two weeks before'], ['30', '30 days before'], ['60', '60 days before'], ['90', '90 days before']];

/** Each happening and each deed: how it reads, then the words between the things you choose. */
const WHEN: Record<RuleTriggerKind, [string, ...Piece[]]> = {
  'task-ticked': ['a task is ticked', 'tagged #', { at: 'tag', hint: 'invoice', needs: 'a tag to watch for' }],
  'note-made': ['a note is made', 'in', { at: 'folder', hint: 'Meetings', needs: 'a folder to watch', from: 'folders' }],
  'property-changed': ['a property changes', ',', { at: 'propKey', hint: 'status', needs: 'a property to watch' }, 'to', { at: 'propValue', hint: 'anything' }],
  'meeting-ended': ['a meeting is written up', 'in', { at: 'folder', hint: 'any folder', from: 'folders' }],
  'email-filed': ['an email is filed', 'in', { at: 'folder', hint: 'any folder', from: 'folders' }],
  'scan-filed': ['a scan is filed', 'in', { at: 'folder', hint: 'any folder', from: 'folders' }],
  schedule: ['a time comes round', ',', { at: 'every', hint: 'every Friday', choose: EVERY }, { at: 'on', hint: 'on the 1st', choose: MONTH_DAYS, only: (d) => d.every === 'month' }, 'at', { at: 'at', hint: 'a time', time: true }],
  'date-arrives': ['a date arrives', 'in', { at: 'propKey', hint: 'due', needs: 'a property that holds a day', from: 'days' }, ',', { at: 'before', hint: 'on the day', choose: BEFORE, other: (n) => `${plural(Number(n) || 0, 'day')} before` }, 'at', { at: 'at', hint: 'a time', time: true }, ',', { at: 'yearly', hint: 'just that once', choose: [['', 'just that once'], ['yes', 'every year']] }],
};
const THEN: Record<RuleActionKind, [string, ...Piece[]]> = {
  'append-line': ['add a line', 'to', { at: 'note', hint: 'Money log', needs: 'a note to write in', from: 'notes' }, 'saying', { at: 'line', hint: '- {{title}} ({{date}})', fill: true }],
  'apply-template': ['start it from the template', { at: 'template', hint: 'choose one', needs: 'a template', from: 'templates' }],
  'set-property': ['set its property', { at: 'setKey', hint: 'reviewed', needs: 'a property to set' }, 'to', { at: 'setValue', hint: 'nothing', fill: true }],
  'add-task': ['add a task', 'to', { at: 'taskTarget', hint: DEFAULT_TASK_TARGET.replace('.md', ''), from: 'notes' }, 'saying', { at: 'taskText', hint: 'Follow up on {{title}}', needs: 'the words of the task', fill: true }],
  'make-note': ['make a note', 'called', { at: 'noteName', hint: 'Weekly review {{date}}', needs: 'a name for the note', fill: true }, 'in', { at: 'noteFolder', hint: 'no folder', from: 'folders' }, 'from', { at: 'template', hint: 'no template', from: 'templates' }],
  remind: ['remind you', 'saying', { at: 'says', hint: 'Do the timesheets', needs: 'what to say', fill: true }],
  'post-channel-recap': ['post a recap', 'in the channel', { at: 'channelId', hint: 'choose one', needs: 'a channel', from: 'channels' }, 'saying', { at: 'recapTemplate', hint: '{{title}}: {{summary}}', fill: true }],
};
const FILLED = { line: '- {{task}} ({{date}}, from {{note}})', setValue: '{{date}}', taskText: 'Follow up on {{title}}', recapTemplate: 'Recap from [[{{title}}]] ({{date}}): {{summary}}' };
const TOKENS = ['title', 'date', 'note', 'task', 'value', 'folder'];
const tokensFor = (when: RuleTriggerKind) => (when === 'schedule' ? ['date', 'day', 'month'] : when === 'date-arrives' ? ['title', 'date', 'note', 'folder'] : TOKENS);
/** What is filled in to begin with, for a happening on the clock. */
const CLOCKED: Partial<Record<RuleTriggerKind, Record<string, string>>> = { schedule: { every: 'friday', at: '16:00', on: '1', line: '- {{day}} {{date}}', taskText: '' }, 'date-arrives': { at: '09:00', says: '{{title}}', taskText: '{{title}}', line: '- {{title}} ({{date}})' } };
const START: [string, Partial<Rule>][] = [
  ['Every Friday at 4 pm, make a note to look back on the week.', { when: 'schedule', then: 'make-note', every: 'friday', at: '16:00', noteName: 'Week ending {{date}}' }],
  ['A week before the day in a note’s renewal, remind me.', { when: 'date-arrives', then: 'remind', propKey: 'renewal', before: 7, at: '09:00', says: '{{title}} is up for renewal on {{date}}' }],
  ['When a task tagged #invoice is ticked, write it in the Money log.', { when: 'task-ticked', then: 'append-line', tag: 'invoice', note: 'Money log' }],
  ['When a meeting is written up, add a task to send its notes.', { when: 'meeting-ended', then: 'add-task', taskText: 'Send the notes from {{title}}' }],
  ['When a note’s status changes to Done, put the day on it.', { when: 'property-changed', then: 'set-property', propKey: 'status', propValue: 'Done', setKey: 'finished' }],
  ['When a note is made in Meetings, start it from a template.', { when: 'note-made', then: 'apply-template', folder: 'Meetings' }],
  ['When an email is filed, add a task to answer it.', { when: 'email-filed', then: 'add-task', taskText: 'Answer {{title}}' }],
  ['When a scan is filed in Receipts, write it in the Money log.', { when: 'scan-filed', then: 'append-line', folder: 'Receipts', note: 'Money log', line: '- {{title}} ({{date}})' }],
];
/** How far back the small bars go. */
const DAYS = 14;
const clock = (at: number) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');

const slots = (d: Draft) => [...slotsOf(WHEN[d.when], d), ...slotsOf(THEN[d.then], d)];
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
const asDraft = (r: Partial<Rule>): Draft => ({ ...FILLED, ...r, then: r.then === 'add-line' ? 'append-line' : r.then, ...('yearly' in r && r.yearly ? { yearly: 'yes' } : {}) }) as unknown as Draft;
/** Another happening chosen: what it needs is filled in, and a deed it can't do makes way for one it can. */
const asWhen = (d: Draft, when: RuleTriggerKind): Draft => {
  const usual = CLOCKED[when];
  const untouched = (k: string) => !d[k] || d[k] === (FILLED as Record<string, string>)[k] || Object.values(CLOCKED).some((c) => c[k] === d[k]);
  const fresh = Object.fromEntries(Object.entries(usual ?? FILLED).filter(([k]) => untouched(k)));
  const next = { ...d, ...fresh, when } as Draft;
  // On the clock, being reminded is the plain thing to want, until something else has been put together.
  const fits = actionsFor(when).includes(d.then) && (!usual || !slotsOf(THEN[d.then], next).some((p) => p.needs && !said(next, p)));
  return { ...next, then: fits ? d.then : usual ? 'remind' : 'add-task' };
};

/** The rule as a sentence: every word with a line under it is yours to change. */
function Sentence({ draft, lists, onChange }: { draft: Draft; lists: Lists; onChange(next: Draft): void }) {
  const words = (pieces: readonly Piece[]) => <Pieces pieces={pieces.slice(1)} of={draft} lists={lists} said={(p) => said(draft, p)} onSave={(at, v) => onChange({ ...draft, [at]: v })} />;
  return (
    <p className="set-says">
      When{' '}
      <select className="set-slot" aria-label="When" value={draft.when} onChange={(e) => onChange(asWhen(draft, e.target.value as RuleTriggerKind))}>
        {RULE_TRIGGERS.map((t) => <option key={t} value={t}>{WHEN[t][0]}</option>)}
      </select>
      {words(WHEN[draft.when])},{' '}
      <select className="set-slot" aria-label="Do" value={draft.then} onChange={(e) => onChange({ ...draft, then: e.target.value as RuleActionKind })}>
        {actionsFor(draft.when).map((a) => <option key={a} value={a} title={ACTION_LABELS[a]}>{THEN[a][0]}</option>)}
      </select>
      {words(THEN[draft.then])}.
      <Tokens of={tokensFor(draft.when)} />
    </p>
  );
}

/** "Next on Friday at 4 pm." */
const nextWords = (s: Schedule, today: string) => {
  const at = nextTime(s, Date.now());
  return at ? `First on ${midDay(dayWords(isoOf(at), today))} at ${timeWords(s.at)}`.replace(/on (today|tomorrow)/, '$1') : 'Not needed yet';
};

/** How often a rule worked on each of the last days, this one last. */
const eachDay = (log: readonly RuleLogEntry[], today: string) => {
  const n = new Map<string, number>();
  for (const e of log) n.set(isoOf(e.at), (n.get(isoOf(e.at)) ?? 0) + 1);
  return Array.from({ length: DAYS }, (_, i) => addDays(today, i - DAYS + 1)).map((iso) => ({ iso, n: n.get(iso) ?? 0 }));
};

/** A rule you have. A change that leaves something out waits here until it is whole; the rule works as it did till then.
 *  Under it is how it has done, which shows just that beside it. */
function Kept({ rule, held, lists, did, cut, today, picked, onPick, onAllow, onSave, onRemove }: { rule: Rule; held: boolean; lists: Lists; did: readonly RuleLogEntry[]; cut: boolean; today: string; picked: boolean; onPick(): void; onAllow(): void; onSave(next: Rule): void; onRemove(): void }) {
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
      {held && on ? (
        <p className="set-did">It came with these notes, so it waits for you. <Word onClick={onAllow}>Let it work on this PC</Word></p>
      ) : did.length ? (
        <button type="button" className="set-did" aria-pressed={picked} title="Show just what this one did" onClick={onPick}>
          <EachDay of={eachDay(did, today)} name="Times it worked" height={20} />
          Worked {cut ? 'at least ' : ''}{plural(did.length, 'time')}, last {midDay(dayWords(isoOf(did[0].at), today))} at {clock(did[0].at)}
        </button>
      ) : (
        <p className="set-did">{rule.when === 'schedule' && on ? nextWords(rule, today) : rule.when === 'date-arrives' ? 'No day has come yet' : 'Not needed yet'}</p>
      )}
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
  const [only, setOnly] = useState('');
  const folders = useApp((s) => s.folders);
  const notes = useApp((s) => s.notes);
  const days = useMemo(() => [...new Set(notes.flatMap((n) => Object.entries(n.props ?? {}).filter(([k, v]) => dayIn(v) && !isMachineProp(k)).map(([k]) => k.toLowerCase())))].slice(0, 60), [notes]);
  const [templates] = useRead(() => window.nv.templates.list());
  const [channels] = useRead(() => window.nv.teamChannels.list());
  const read = () => void window.nv.waveB.rules().then(setFile, (err: unknown) => (setFile(EMPTY_RULES), showError(err)));
  // Rules run while you are elsewhere, so what they did is read again on coming back.
  useEffect(read, [focused]);
  const lists: Lists = { folders, notes: notes.map((n) => [n.path, n.title]), templates: templates?.templates.map((t) => [t.path, t.name]) ?? [], channels: channels?.map((c) => [c.id, c.name]) ?? [], days };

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

  const today = isoOf(new Date());
  const log = useMemo(() => file?.log.toReversed() ?? [], [file]);
  const of = (rule: Rule) => log.filter((e) => e.rule === rule.id);
  const waits = (r: Rule) => r.enabled !== false && !!file?.held?.includes(r.id);
  const on = file?.rules.filter((r) => r.enabled !== false && !waits(r)) ?? [];
  const held = file?.rules.filter(waits).length ?? 0;
  const off = (file?.rules.length ?? 0) - on.length - held;
  const week = (e: RuleLogEntry) => isoOf(e.at) > addDays(today, -7);
  const sums: Sum<string>[] = [
    { id: 'on', n: file?.on === false ? 0 : on.length, label: on.length === 1 ? 'rule working' : 'rules working' },
    ...(held ? [{ id: 'held', n: held, label: 'waiting for you' }] : []),
    ...(off ? [{ id: 'off', n: off, label: 'switched off' }] : []),
    { id: 'week', n: log.filter(week).length, label: 'done this week', draw: log.length > 0 && <EachDay of={eachDay(log, today)} name="Things done" /> },
    { id: 'undone', n: log.filter((e) => e.undoneAt).length, label: 'undone' },
  ];
  // A number pressed shows just those: the first two among the rules, the rest among what they did, and a rule its own.
  const at = file?.rules.some((r) => r.id === only) || sums.some((s) => s.id === only && s.n) ? only : '';
  const pick = (id: string) => (setOnly(at === id ? '' : id), setAll(false));
  const rules = file?.rules.filter((r) => (at === 'on' ? r.enabled !== false && !waits(r) : at === 'held' ? waits(r) : at === 'off' ? r.enabled === false : true)) ?? [];
  const mine = file?.rules.find((r) => r.id === at);
  const done = log.filter((e) => (mine ? e.rule === mine.id : at === 'week' ? week(e) : at === 'undone' ? !!e.undoneAt : true));
  const shown = all ? done : done.slice(0, 14);
  const byDay = [...new Set(shown.map((e) => isoOf(e.at)))];
  const begin = () => setStarting(asDraft({ when: 'task-ticked', then: 'append-line' }));
  const close = () => {
    setStarting(null);
    goOn();
  };
  return (
    <SheetPage
      tab={tab}
      room="wide"
      scroll={sheet}
      title="Rules"
      lede={
        !file ? 'Reading your rules.'
        : !file.rules.length ? 'When this happens, do that. A rule works on this PC, and all it does can be undone.'
        : !file.on ? <>Every rule is off. <Word onClick={() => save({ on: true })}>Turn them on</Word></>
        : !on.length && !held ? (file.rules.length === 1 ? 'Your rule is switched off.' : 'All your rules are switched off.')
        : 'When this happens, do that. Any word with a line under it is yours to change, and all a rule does can be undone.'
      }
      acts={!starting && <Btn kind="main" onClick={begin}>New rule</Btn>}
      menu={() => [{ label: file?.on === false ? 'Turn the rules on' : 'Turn every rule off', run: () => save({ on: file?.on === false }) }]}
    >
      <SlotLists lists={lists} />
      {!file && <Wait lines={4} name="Reading your rules" />}
      {file && file.rules.length > 0 && <Tally name="Your rules" value={at} onChange={pick} of={sums} />}
      {starting && <New key={JSON.stringify(starting)} start={starting} lists={lists} onClose={close} onAdd={(rule) => { save({ rules: [...now.current!.rules, rule] }); close(); }} />}
      {file && file.rules.length > 0 && (
        <div className="d-spread" data-lead>
          <div><Part name="Your rules" count={rules.length}>
            <div className="set-rules" data-off={file.on ? undefined : ''}>
              {rules.map((r) => <Kept key={r.id} rule={r} held={waits(r)} onAllow={() => void window.nv.waveB.rulesAllow(r.id).then(setFile, showError)} lists={lists} did={of(r)} cut={log.length >= LOG_MAX} today={today} picked={at === r.id} onPick={() => pick(r.id)} onSave={(next) => save({ rules: file.rules.map((x) => (x.id === r.id ? next : x)) })} onRemove={() => remove(r)} />)}
            </div>
          </Part></div>
          <div><Part name={mine ? 'What it did' : 'What they did'} count={done.length} acts={mine && <Btn kind="quiet" onClick={() => setOnly('')}>All of them</Btn>}>
            {!done.length && <p className="set-did">Each time a rule works it is written here, with Undo.</p>}
            {byDay.map((day) => (
              <section key={day} className="set-day">
                <h3>{dayWords(day, today)}</h3>
                <Rows name={`What the rules did, ${midDay(dayWords(day, today))}`}>
                  {shown.filter((e) => isoOf(e.at) === day).map((e) => (
                    <Row key={e.id ?? e.at} name={deed(e)[0]} say={!mine && deed(e)[1]} aside={e.undoneAt ? 'Undone' : clock(e.at)} done={!!e.undoneAt} onOpen={e.targetPath ? () => A.openPath(e.targetPath!, { where: 'beside' }) : undefined} acts={e.id && e.undo && !e.undoneAt && <Btn kind="quiet" onClick={() => undo(e)}>Undo</Btn>} />
                  ))}
                </Rows>
              </section>
            ))}
            {shown.length < done.length && <Btn kind="quiet" onClick={() => setAll(true)}>Show all {done.length}</Btn>}
          </Part></div>
        </div>
      )}
      {file && !file.rules.length && (
        <Part name="To start from">
          <div className="g-cards">
            {START.map(([words, rule]) => (
              <button key={words} type="button" className="g-card set-start" onClick={() => setStarting(asDraft(rule))}>
                <b>{words}</b>
                <span>Use this one</span>
              </button>
            ))}
          </div>
        </Part>
      )}
    </SheetPage>
  );
}

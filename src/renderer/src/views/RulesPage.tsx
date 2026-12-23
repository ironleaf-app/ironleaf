// SPDX-License-Identifier: AGPL-3.0-or-later
// Visual Multi-Trigger Automations Engine page (Phase 5B):
// Build, edit, toggle, and undo all 6 triggers and 5 actions cleanly with Ironleaf design tokens
// without ever hand-editing YAML.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ACTION_LABELS,
  DEFAULT_TASK_TARGET,
  EMPTY_RULES,
  RULE_ACTIONS,
  RULE_TRIGGERS,
  ruleWords,
  TRIGGER_LABELS,
  type Rule,
  type RuleActionKind,
  type RuleLogEntry,
  type RulesFile,
  type RuleTriggerKind,
} from '../../../shared/rules';
import { plural } from '../../../shared/words';
import { Icon, type IconName } from '../components/Icon';
import { isEnterKey } from '../lib/enterKey';
import { showError, toast } from '../state/store';
import type { TabState } from '../state/workspace';
import { ViewHeader } from './ViewHeader';

interface TeamChannelSummary {
  id: string;
  name: string;
}

interface RulesUndoBridge {
  rulesUndo?: (entryId: string) => Promise<{ ok: boolean; words: string; rules?: RulesFile }>;
}

interface DraftState {
  id: string | null;
  name: string;
  enabled: boolean;
  when: RuleTriggerKind;
  tag: string;
  folder: string;
  propKey: string;
  propValue: string;
  then: RuleActionKind;
  note: string;
  line: string;
  template: string;
  setKey: string;
  setValue: string;
  taskText: string;
  taskTarget: string;
  channelId: string;
  recapTemplate: string;
}

const TRIGGER_ICONS: Record<RuleTriggerKind, IconName> = {
  'task-ticked': 'task',
  'note-made': 'filePlus',
  'property-changed': 'properties',
  'meeting-ended': 'mic',
  'email-filed': 'mail',
  'scan-filed': 'doc',
};

const TRIGGER_HINTS: Record<RuleTriggerKind, string> = {
  'task-ticked': 'Runs when a task carrying a tag is ticked off.',
  'note-made': 'Runs when a new note is created inside a folder.',
  'property-changed': 'Runs when a frontmatter property changes to a matching value.',
  'meeting-ended': 'Runs when a meeting recording completes its write-up.',
  'email-filed': 'Runs when an Outlook or IMAP email is filed into a folder or client.',
  'scan-filed': 'Runs when a scanned page is filed into a folder.',
};

const TEMPLATE_TOKENS = ['{{title}}', '{{date}}', '{{note}}', '{{task}}', '{{value}}', '{{folder}}'] as const;

function emptyDraft(): DraftState {
  return {
    id: null,
    name: '',
    enabled: true,
    when: 'task-ticked',
    tag: '',
    folder: '',
    propKey: 'status',
    propValue: 'Done',
    then: 'append-line',
    note: '',
    line: '- {{task}} ({{date}}, from {{note}})',
    template: '',
    setKey: 'reviewed',
    setValue: '{{date}}',
    taskText: 'Follow up on {{title}}',
    taskTarget: DEFAULT_TASK_TARGET,
    channelId: '',
    recapTemplate: 'Recap from [[{{title}}]] ({{date}}): {{summary}}',
  };
}

function draftFromRule(r: Rule): DraftState {
  const base = emptyDraft();
  base.id = r.id;
  base.name = r.name ?? '';
  base.enabled = r.enabled !== false;
  base.when = r.when;

  if (r.when === 'task-ticked') base.tag = r.tag;
  else if (r.when === 'note-made') base.folder = r.folder;
  else if (r.when === 'property-changed') {
    base.propKey = r.propKey;
    base.propValue = r.propValue ?? '';
  } else if (r.when === 'meeting-ended' || r.when === 'email-filed' || r.when === 'scan-filed') {
    base.folder = r.folder ?? '';
  }

  base.then = r.then === 'add-line' ? 'append-line' : r.then;
  if (r.then === 'add-line' || r.then === 'append-line') {
    base.note = r.note;
    base.line = r.line;
  } else if (r.then === 'apply-template') {
    base.template = r.template;
  } else if (r.then === 'set-property') {
    base.setKey = r.setKey;
    base.setValue = r.setValue;
  } else if (r.then === 'add-task') {
    base.taskText = r.taskText;
    base.taskTarget = r.taskTarget ?? DEFAULT_TASK_TARGET;
  } else if (r.then === 'post-channel-recap') {
    base.channelId = r.channelId;
    base.recapTemplate = r.recapTemplate ?? base.recapTemplate;
  }

  return base;
}

function buildRuleFromDraft(d: DraftState): { rule: Rule | null; error: string | null } {
  const id = d.id || `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const name = d.name.trim();
  const base = { id, ...(d.enabled ? {} : { enabled: false }), ...(name ? { name } : {}) };

  let trigger:
    | { when: 'task-ticked'; tag: string }
    | { when: 'note-made'; folder: string }
    | { when: 'property-changed'; propKey: string; propValue?: string }
    | { when: 'meeting-ended'; folder?: string }
    | { when: 'email-filed'; folder?: string }
    | { when: 'scan-filed'; folder?: string };

  if (d.when === 'task-ticked') {
    const tag = d.tag.trim().replace(/^#/, '').toLowerCase();
    if (!tag) return { rule: null, error: 'Enter a tag to watch (for example: invoice).' };
    trigger = { when: 'task-ticked', tag };
  } else if (d.when === 'note-made') {
    const folder = d.folder.trim().replace(/^\/+|\/+$/g, '');
    if (!folder) return { rule: null, error: 'Enter the folder to watch (for example: Meetings).' };
    trigger = { when: 'note-made', folder };
  } else if (d.when === 'property-changed') {
    const propKey = d.propKey.trim();
    if (!propKey) return { rule: null, error: 'Enter the property name to watch (for example: status).' };
    const propValue = d.propValue.trim();
    trigger = propValue ? { when: 'property-changed', propKey, propValue } : { when: 'property-changed', propKey };
  } else {
    const folder = d.folder.trim().replace(/^\/+|\/+$/g, '');
    trigger = folder ? { when: d.when, folder } : { when: d.when };
  }

  let action:
    | { then: 'append-line'; note: string; line: string }
    | { then: 'apply-template'; template: string }
    | { then: 'set-property'; setKey: string; setValue: string }
    | { then: 'add-task'; taskText: string; taskTarget?: string }
    | { then: 'post-channel-recap'; channelId: string; recapTemplate?: string };

  if (d.then === 'append-line') {
    const note = d.note.trim().replace(/^\[\[|\]\]$/g, '');
    if (!note) return { rule: null, error: 'Enter the note to append a line to.' };
    action = { then: 'append-line', note, line: d.line.trim() || '- {{title}} ({{date}})' };
  } else if (d.then === 'apply-template') {
    const template = d.template.trim();
    if (!template) return { rule: null, error: 'Enter the template name to apply.' };
    action = { then: 'apply-template', template };
  } else if (d.then === 'set-property') {
    const setKey = d.setKey.trim();
    if (!setKey) return { rule: null, error: 'Enter the frontmatter property name to set.' };
    action = { then: 'set-property', setKey, setValue: d.setValue.trim() };
  } else if (d.then === 'add-task') {
    const taskText = d.taskText.trim();
    if (!taskText) return { rule: null, error: 'Enter the task text to add.' };
    const taskTarget = d.taskTarget.trim().replace(/^\[\[|\]\]$/g, '');
    action = taskTarget ? { then: 'add-task', taskText, taskTarget } : { then: 'add-task', taskText };
  } else {
    const channelId = d.channelId.trim().replace(/^#/, '');
    if (!channelId) return { rule: null, error: 'Choose or enter a Team Channel for the recap.' };
    const recapTemplate = d.recapTemplate.trim();
    action = recapTemplate ? { then: 'post-channel-recap', channelId, recapTemplate } : { then: 'post-channel-recap', channelId };
  }

  return { rule: { ...base, ...trigger, ...action }, error: null };
}

function formatRunTime(ms: number): string {
  return new Date(ms).toLocaleString('en-AU', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function RulesPage({ tab }: { tab?: TabState } = {}) {
  const [file, setFile] = useState<RulesFile>(EMPTY_RULES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<DraftState>(() => emptyDraft());
  const [builderOpen, setBuilderOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [channels, setChannels] = useState<TeamChannelSummary[]>([]);
  const [undoingId, setUndoingId] = useState<string | null>(null);

  const loadRules = useCallback(async () => {
    try {
      const data = await window.nv.waveB.rules();
      setFile(data);
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  useEffect(() => {
    const tc = (window as unknown as { nv?: { teamChannels?: { list(): Promise<TeamChannelSummary[]> } } }).nv?.teamChannels;
    if (!tc) return;
    void tc
      .list()
      .then((list) => {
        if (Array.isArray(list)) setChannels(list);
      })
      .catch(() => undefined);
  }, []);

  const persist = async (patch: Partial<RulesFile>, notice?: string) => {
    setSaving(true);
    try {
      const next = await window.nv.waveB.rulesSave(patch);
      setFile(next);
      if (notice) toast(notice);
    } catch (err) {
      showError(err);
    } finally {
      setSaving(false);
    }
  };

  const previewRule = useMemo(() => buildRuleFromDraft(draft).rule, [draft]);
  const activeCount = useMemo(() => file.rules.filter((r) => r.enabled !== false).length, [file.rules]);

  const startNew = () => {
    setDraft(emptyDraft());
    setFormError(null);
    setBuilderOpen(true);
  };

  const startEdit = (r: Rule) => {
    setDraft(draftFromRule(r));
    setFormError(null);
    setBuilderOpen(true);
  };

  const handleSaveDraft = async () => {
    const { rule, error } = buildRuleFromDraft(draft);
    if (!rule || error) {
      setFormError(error ?? 'Check the rule fields and try again.');
      return;
    }
    const exists = file.rules.some((x) => x.id === rule.id);
    const nextRules = exists ? file.rules.map((x) => (x.id === rule.id ? rule : x)) : [...file.rules, rule];
    await persist({ rules: nextRules }, exists ? 'Automation updated.' : 'Automation added.');
    setBuilderOpen(false);
    setFormError(null);
    setDraft(emptyDraft());
  };

  const toggleRuleEnabled = (r: Rule) => {
    const nextRules = file.rules.map((x) => (x.id === r.id ? { ...x, enabled: x.enabled === false ? undefined : false } : x));
    void persist({ rules: nextRules });
  };

  const removeRule = (id: string) => {
    void persist(
      { rules: file.rules.filter((x) => x.id !== id) },
      'Automation removed.',
    );
  };

  const handleUndoRun = async (entry: RuleLogEntry) => {
    if (!entry.id) return;
    const bridge = (window as unknown as { nv?: { waveB?: RulesUndoBridge } }).nv?.waveB;
    if (!bridge?.rulesUndo) {
      toast('Undo requires a newer app bridge.');
      return;
    }
    setUndoingId(entry.id);
    try {
      const res = await bridge.rulesUndo(entry.id);
      if (res.rules) setFile(res.rules);
      toast(res.words);
    } catch (err) {
      showError(err);
    } finally {
      setUndoingId(null);
    }
  };

  const appendToken = (token: string) => {
    setDraft((prev) => {
      if (prev.then === 'append-line') return { ...prev, line: `${prev.line}${prev.line ? ' ' : ''}${token}` };
      if (prev.then === 'set-property') return { ...prev, setValue: `${prev.setValue}${token}` };
      if (prev.then === 'add-task') return { ...prev, taskText: `${prev.taskText}${prev.taskText ? ' ' : ''}${token}` };
      if (prev.then === 'post-channel-recap') return { ...prev, recapTemplate: `${prev.recapTemplate}${prev.recapTemplate ? ' ' : ''}${token}` };
      return prev;
    });
  };

  return (
    <>
      {tab && <ViewHeader tab={tab} title="Automations" />}
      <div className="vscroll">
        <div className="p5-rules-page">
      <header className="p5-rules-head">
        <div className="p5-rules-head-copy">
          <h1 className="vtitle">Automations</h1>
          <p className="vsub">
            Local rules that run automatically on this PC when tasks, notes, properties, meetings, emails, or scans arrive. Every run is logged with Undo.
          </p>
        </div>

        <div className="p5-rules-head-actions">
          <label className="p5-rules-switch">
            <input
              type="checkbox"
              checked={file.on}
              disabled={saving}
              onChange={(e) => void persist({ on: e.target.checked }, e.target.checked ? 'Automations turned on.' : 'Automations paused.')}
            />
            <span>{file.on ? 'Active' : 'Paused'}</span>
          </label>
          <button type="button" className="btn pri" onClick={startNew}>
            <Icon name="plus" size={14} />
            <span>New automation</span>
          </button>
        </div>
      </header>

      <div className="p5-rules-stats">
        <span className="tag slate">{activeCount} active</span>
        <span className="tag slate">{plural(file.rules.length, 'total rule')}</span>
        <span className="tag slate">{plural(file.log.length, 'logged run')}</span>
      </div>

      {builderOpen && (
        <section
          className="card p5-rules-builder"
          aria-label={draft.id ? 'Edit automation' : 'Create automation'}
          onKeyDown={(e) => {
            if (isEnterKey(e) && (e.target as HTMLElement).tagName === 'INPUT') {
              e.preventDefault();
              void handleSaveDraft();
            }
          }}
        >
          <div className="p5-rules-builder-head">
            <h2 className="vsec">{draft.id ? 'Edit automation' : 'New automation'}</h2>
            <button type="button" className="iconbtn" aria-label="Close builder" onClick={() => setBuilderOpen(false)}>
              <Icon name="close" size={15} />
            </button>
          </div>

          <div className="p5-rules-grid">
            <div className="p5-rules-col">
              <span className="eyebrow">1. When this happens</span>
              <label className="p5-rules-field">
                <span className="lbl">Trigger</span>
                <select
                  className="select"
                  value={draft.when}
                  onChange={(e) => setDraft((d) => ({ ...d, when: e.target.value as RuleTriggerKind }))}
                >
                  {RULE_TRIGGERS.map((t) => (
                    <option key={t} value={t}>
                      {TRIGGER_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="p5-rules-hint">{TRIGGER_HINTS[draft.when]}</p>

              {draft.when === 'task-ticked' && (
                <label className="p5-rules-field">
                  <span className="lbl">Task tag</span>
                  <input
                    className="input"
                    value={draft.tag}
                    placeholder="invoice"
                    onChange={(e) => setDraft((d) => ({ ...d, tag: e.target.value }))}
                  />
                </label>
              )}

              {draft.when === 'note-made' && (
                <label className="p5-rules-field">
                  <span className="lbl">Folder</span>
                  <input
                    className="input"
                    value={draft.folder}
                    placeholder="Meetings"
                    onChange={(e) => setDraft((d) => ({ ...d, folder: e.target.value }))}
                  />
                </label>
              )}

              {draft.when === 'property-changed' && (
                <div className="p5-rules-pair">
                  <label className="p5-rules-field">
                    <span className="lbl">Property name</span>
                    <input
                      className="input"
                      value={draft.propKey}
                      placeholder="status"
                      onChange={(e) => setDraft((d) => ({ ...d, propKey: e.target.value }))}
                    />
                  </label>
                  <label className="p5-rules-field">
                    <span className="lbl">New value (optional)</span>
                    <input
                      className="input"
                      value={draft.propValue}
                      placeholder="Done"
                      onChange={(e) => setDraft((d) => ({ ...d, propValue: e.target.value }))}
                    />
                  </label>
                </div>
              )}

              {(draft.when === 'meeting-ended' || draft.when === 'email-filed' || draft.when === 'scan-filed') && (
                <label className="p5-rules-field">
                  <span className="lbl">
                    {draft.when === 'email-filed' ? 'Folder or client filter (optional)' : 'Folder filter (optional)'}
                  </span>
                  <input
                    className="input"
                    value={draft.folder}
                    placeholder={draft.when === 'meeting-ended' ? 'Meetings' : draft.when === 'email-filed' ? 'Clients/Acme' : 'Scans'}
                    onChange={(e) => setDraft((d) => ({ ...d, folder: e.target.value }))}
                  />
                </label>
              )}
            </div>

            <div className="p5-rules-col">
              <span className="eyebrow">2. Do this action</span>
              <label className="p5-rules-field">
                <span className="lbl">Action</span>
                <select
                  className="select"
                  value={draft.then}
                  onChange={(e) => setDraft((d) => ({ ...d, then: e.target.value as RuleActionKind }))}
                >
                  {RULE_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {ACTION_LABELS[a]}
                    </option>
                  ))}
                </select>
              </label>

              {draft.then === 'append-line' && (
                <>
                  <label className="p5-rules-field">
                    <span className="lbl">Target note</span>
                    <input
                      className="input"
                      value={draft.note}
                      placeholder="Money log"
                      onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                    />
                  </label>
                  <label className="p5-rules-field">
                    <span className="lbl">Line to append</span>
                    <input
                      className="input"
                      value={draft.line}
                      placeholder="- {{task}} ({{date}})"
                      onChange={(e) => setDraft((d) => ({ ...d, line: e.target.value }))}
                    />
                  </label>
                </>
              )}

              {draft.then === 'apply-template' && (
                <label className="p5-rules-field">
                  <span className="lbl">Template name or path</span>
                  <input
                    className="input"
                    value={draft.template}
                    placeholder="Meeting notes"
                    onChange={(e) => setDraft((d) => ({ ...d, template: e.target.value }))}
                  />
                </label>
              )}

              {draft.then === 'set-property' && (
                <div className="p5-rules-pair">
                  <label className="p5-rules-field">
                    <span className="lbl">Property</span>
                    <input
                      className="input"
                      value={draft.setKey}
                      placeholder="reviewed"
                      onChange={(e) => setDraft((d) => ({ ...d, setKey: e.target.value }))}
                    />
                  </label>
                  <label className="p5-rules-field">
                    <span className="lbl">Value</span>
                    <input
                      className="input"
                      value={draft.setValue}
                      placeholder="{{date}}"
                      onChange={(e) => setDraft((d) => ({ ...d, setValue: e.target.value }))}
                    />
                  </label>
                </div>
              )}

              {draft.then === 'add-task' && (
                <>
                  <label className="p5-rules-field">
                    <span className="lbl">Task text</span>
                    <input
                      className="input"
                      value={draft.taskText}
                      placeholder="Follow up on {{title}}"
                      onChange={(e) => setDraft((d) => ({ ...d, taskText: e.target.value }))}
                    />
                  </label>
                  <label className="p5-rules-field">
                    <span className="lbl">Target note</span>
                    <input
                      className="input"
                      value={draft.taskTarget}
                      placeholder={DEFAULT_TASK_TARGET}
                      onChange={(e) => setDraft((d) => ({ ...d, taskTarget: e.target.value }))}
                    />
                  </label>
                </>
              )}

              {draft.then === 'post-channel-recap' && (
                <>
                  <label className="p5-rules-field">
                    <span className="lbl">Team Channel</span>
                    {channels.length > 0 ? (
                      <select
                        className="select"
                        value={draft.channelId}
                        onChange={(e) => setDraft((d) => ({ ...d, channelId: e.target.value }))}
                      >
                        <option value="">Choose a channel…</option>
                        {channels.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            #{ch.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="input"
                        value={draft.channelId}
                        placeholder="general"
                        onChange={(e) => setDraft((d) => ({ ...d, channelId: e.target.value }))}
                      />
                    )}
                  </label>
                  <label className="p5-rules-field">
                    <span className="lbl">Recap message (optional)</span>
                    <input
                      className="input"
                      value={draft.recapTemplate}
                      placeholder="Recap from [[{{title}}]] ({{date}})"
                      onChange={(e) => setDraft((d) => ({ ...d, recapTemplate: e.target.value }))}
                    />
                  </label>
                </>
              )}

              {draft.then !== 'apply-template' && (
                <div className="p5-rules-vars">
                  <span className="p5-rules-vars-label">Insert placeholder:</span>
                  {TEMPLATE_TOKENS.map((tok) => (
                    <button key={tok} type="button" className="chip" onClick={() => appendToken(tok)}>
                      {tok}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {previewRule && (
            <div className="p5-rules-preview">
              <Icon name="bolt" size={14} />
              <span>{ruleWords(previewRule)}</span>
            </div>
          )}

          {formError && (
            <p className="p5-rules-error" role="alert">
              {formError}
            </p>
          )}

          <div className="p5-rules-builder-foot">
            <button type="button" className="btn" onClick={() => setBuilderOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn pri" disabled={saving} onClick={() => void handleSaveDraft()}>
              {draft.id ? 'Save changes' : 'Add automation'}
            </button>
          </div>
        </section>
      )}

      <section className="p5-rules-section" aria-label="Configured automations">
        <h2 className="vsec">Your automations</h2>
        {loading ? (
          <p className="p5-rules-empty">Loading automations…</p>
        ) : file.rules.length === 0 ? (
          <div className="card p5-rules-empty-card">
            <p>No automations yet. Create one to log ticked tasks, apply templates, set properties, file follow-up tasks, or post Team Channel recaps.</p>
            <button type="button" className="btn pri" onClick={startNew}>
              <Icon name="plus" size={14} />
              <span>Create your first automation</span>
            </button>
          </div>
        ) : (
          <ul className="p5-rules-list">
            {file.rules.map((r) => {
              const isOff = !file.on || r.enabled === false;
              return (
                <li key={r.id} className={`card p5-rule-card${isOff ? ' is-off' : ''}`}>
                  <div className="p5-rule-icon">
                    <Icon name={TRIGGER_ICONS[r.when]} size={16} />
                  </div>
                  <div className="p5-rule-copy">
                    <div className="p5-rule-badges">
                      <span className="tag slate">{TRIGGER_LABELS[r.when]}</span>
                      <span className="tag outline">{ACTION_LABELS[r.then === 'add-line' ? 'append-line' : r.then]}</span>
                    </div>
                    <p className="p5-rule-words">{ruleWords(r)}</p>
                  </div>
                  <div className="p5-rule-actions">
                    <button
                      type="button"
                      className="btn quiet small"
                      onClick={() => toggleRuleEnabled(r)}
                      title={r.enabled === false ? 'Turn on this automation' : 'Pause this automation'}
                    >
                      {r.enabled === false ? 'Turn on' : 'Pause'}
                    </button>
                    <button type="button" className="btn quiet small" onClick={() => startEdit(r)}>
                      Edit
                    </button>
                    <button type="button" className="btn quiet small danger-text" onClick={() => removeRule(r.id)}>
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="p5-rules-section" aria-label="Activity journal">
        <h2 className="vsec">Activity journal</h2>
        {file.log.length === 0 ? (
          <p className="p5-rules-empty">No automation runs recorded yet.</p>
        ) : (
          <ul className="card p5-rules-log">
            {file.log.toReversed().map((entry, idx) => (
              <li key={entry.id ?? `${entry.at}-${idx}`} className={`p5-rules-log-row${entry.undoneAt ? ' is-undone' : ''}`}>
                <time className="p5-rules-log-time">{formatRunTime(entry.at)}</time>
                <span className="p5-rules-log-words">
                  {entry.words}
                  {entry.undoneAt ? ' (Undone)' : ''}
                </span>
                {entry.id && entry.undo && !entry.undoneAt && (
                  <button
                    type="button"
                    className="btn quiet small"
                    disabled={undoingId === entry.id}
                    onClick={() => void handleUndoRun(entry)}
                  >
                    <Icon name="undo" size={13} />
                    <span>{undoingId === entry.id ? 'Undoing…' : 'Undo'}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
        </div>
      </div>
    </>
  );
}

// Rules on the main side (3.1 wave B, #4; expanded Phase 5B; src/shared/rules.ts says what they are).
// Kept in the vault (.neuralvault/rules.json, so they travel with the notes), run after matching triggers,
// never on their own writes, and every run is journalled with full Undo. One switch turns them all off.
// Local only, no AI step.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { VaultIndex } from './indexer';
import { changeProps } from '../shared/frontmatter';
import {
  appendRuleLine,
  changedProperties,
  cleanRules,
  DEFAULT_TASK_TARGET,
  fillRuleLine,
  LOG_MAX,
  newlyTicked,
  ruleWords,
  withArrivedWords,
  type MadeHow,
  type Rule,
  type RuleLogEntry,
  type RulesFile,
  type RuleTemplateVars,
  type RuleTriggerKind,
  type RuleUndoStep,
} from '../shared/rules';
import { textVersion } from '../shared/project-file';
import { isoOf } from '../shared/hub';

export interface ChannelRecapEvent {
  channelId: string;
  notePath: string;
  title: string;
  body: string;
  trigger: RuleTriggerKind;
}

export interface RulesHost {
  root(): string | null;
  index: VaultIndex;
  /** The guarded write every feature uses: refused (throws) when the note changed since `base` was read. */
  write(rel: string, text: string, base?: string | null): Promise<void>;
  /** Fresh read of the note on disk (undefined when it does not exist yet), so conflict retries never reuse stale index text. */
  readFresh?(rel: string): Promise<string | undefined>;
  /**
   * A line for a note the window has open (3.1 wave B2): the window adds it to the editor's own words, unsaved typing
   * and all, and saves through its guarded save. True when the window took it; false (closed, not open there, too
   * slow) means the line goes to the file instead.
   */
  appendInEditor?(rel: string, line: string): Promise<boolean>;
  /** Today's note (made the first time): its path. */
  openDaily(): Promise<string>;
  /** A note's words made from a template's (dates and title filled). */
  fromTemplate(template: string, title: string): string;
  templatesFolder(): string;
  /** Optional Team Channel recap poster for `post-channel-recap` actions. */
  postChannelRecap?(entry: ChannelRecapEvent): Promise<{ messageId?: string } | void>;
  /** Optional Undo hook for a previously posted Team Channel recap. */
  undoChannelRecap?(channelId: string, messageId?: string): Promise<boolean | void>;
  now?(): number;
}

interface ActionContext {
  rel: string;
  title: string;
  folder: string;
  vars: RuleTemplateVars;
  how?: MadeHow;
}

export interface UndoRunResult {
  ok: boolean;
  words: string;
  rules: RulesFile;
}

function folderOf(rel: string): string {
  const clean = rel.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(0, idx) : '';
}

function titleOf(rel: string): string {
  return (rel.replace(/\\/g, '/').split('/').pop() ?? rel).replace(/\.md$/i, '');
}

function matchesFolderFilter(rel: string, filter: string | undefined, extra?: string): boolean {
  const f = (filter ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!f) return true;
  const normRel = rel.replace(/\\/g, '/').replace(/^\/+/g, '').toLowerCase();
  if (normRel === f || normRel.startsWith(`${f}/`)) return true;
  if (extra) {
    const e = extra.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
    if (e === f || e.startsWith(`${f}/`) || e.includes(f)) return true;
  }
  return false;
}

export class RulesService {
  private cached: { file: string; rules: RulesFile } | null = null;
  /** The notes a rule is writing just now: their own write never sets a rule off. Per note (3.1 review: one flag for all
   *  once skipped a tick in another note saved meanwhile). */
  private writing = new Map<string, number>();
  /** Saves of the rules file, one at a time (two runs logging at once each kept only their own line). */
  private saving: Promise<unknown> = Promise.resolve();
  constructor(private host: RulesHost) {}

  private file(): string | null {
    const r = this.host.root();
    return r ? path.join(r, '.neuralvault', 'rules.json') : null;
  }

  private now(): number {
    return this.host.now?.() ?? Date.now();
  }

  async get(): Promise<RulesFile> {
    const f = this.file();
    if (!f) return cleanRules(null);
    if (this.cached?.file === f) return this.cached.rules;
    let raw: unknown = null;
    try {
      raw = JSON.parse(await fsp.readFile(f, 'utf8'));
    } catch {
      raw = null;
    }
    const rules = cleanRules(raw);
    this.cached = { file: f, rules };
    return rules;
  }

  async save(patch: Partial<RulesFile>): Promise<RulesFile> {
    return this.queued(() => this.saveNow(patch));
  }

  private queued<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.saving.catch(() => undefined).then(fn);
    this.saving = run;
    return run;
  }

  /** Written whole or not at all (a temp file renamed over it), so a crash mid-write never empties the rules. */
  private async saveNow(patch: Partial<RulesFile>): Promise<RulesFile> {
    const f = this.file();
    if (!f) throw new Error('Open your notes first.');
    const next = cleanRules({ ...(await this.get()), ...patch });
    await fsp.mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8');
    await fsp.rename(tmp, f);
    this.cached = { file: f, rules: next };
    return next;
  }

  /** A run noted in the journal: read and written in the queue, so two runs at once both stay. */
  private logRun(
    rule: Rule,
    words: string,
    meta?: { targetPath?: string; undo?: RuleUndoStep },
  ): Promise<RulesFile> {
    return this.queued(async () => {
      const r = await this.get();
      const at = this.now();
      const id = `run-${at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: RuleLogEntry = {
        id,
        at,
        rule: rule.id,
        words,
        trigger: rule.when,
        action: rule.then,
        ...(meta?.targetPath ? { targetPath: meta.targetPath } : {}),
        ...(meta?.undo ? { undo: meta.undo } : {}),
      };
      return this.saveNow({ log: [...r.log, entry].slice(-LOG_MAX) });
    });
  }

  private busyWith(rel: string): boolean {
    return (this.writing.get(rel.toLowerCase()) ?? 0) > 0;
  }

  /** A rule's own write: the note is marked as being written for as long as it takes. */
  private async ownWrite(rel: string, text: string, base: string | null): Promise<void> {
    const key = rel.toLowerCase();
    // Marked before the write's own afterWrite can look (it reads this before awaiting anything).
    this.writing.set(key, (this.writing.get(key) ?? 0) + 1);
    try {
      await this.host.write(rel, text, base);
    } finally {
      const n = (this.writing.get(key) ?? 1) - 1;
      if (n > 0) this.writing.set(key, n);
      else this.writing.delete(key);
    }
  }

  private async readCurrent(rel: string): Promise<string | undefined> {
    return this.host.readFresh ? this.host.readFresh(rel) : this.host.index.content(rel);
  }

  private resolve(name: string): string {
    const n = name.replace(/^\[\[|\]\]$/g, '').trim();
    return this.host.index.resolve(n) ?? (n.toLowerCase().endsWith('.md') ? n : `${n}.md`);
  }

  /**
   * One line added to the end of a note, safely (3.1 wave B2). Open in the window: the editor adds it to what is on
   * screen, so typing not yet saved is kept and nothing conflicts. Else the file: written against the fingerprint of
   * the words it was read from, so a save landing in between refuses the write instead of being overwritten; read
   * again and tried up to three times.
   */
  async appendLine(target: string, line: string): Promise<'editor' | 'file'> {
    const res = await this.appendLineTracked(target, line);
    return res.where;
  }

  private async appendLineTracked(
    target: string,
    line: string,
  ): Promise<{ where: 'editor' | 'file'; before: string | null; after: string }> {
    if (this.host.appendInEditor) {
      const prev = (await this.readCurrent(target)) ?? null;
      if (await this.host.appendInEditor(target, line).catch(() => false)) {
        return { where: 'editor', before: prev, after: appendRuleLine(prev ?? '', line) };
      }
    }
    for (let tries = 0; ; tries++) {
      const now = await this.readCurrent(target);
      const base = now === undefined ? null : textVersion(now);
      const next = appendRuleLine(now ?? '', line);
      try {
        await this.ownWrite(target, next, base);
        return { where: 'file', before: now ?? null, after: next };
      } catch (e) {
        if (tries >= 2) throw e;
      }
    }
  }

  /** Executes any of the 5 actions for a matched rule and journals the run with full Undo state. */
  private async executeAction(rule: Rule, ctx: ActionContext): Promise<boolean> {
    if (rule.enabled === false) return false;

    if (rule.then === 'add-line' || rule.then === 'append-line') {
      const target = this.resolve(rule.note);
      if (rule.when === 'task-ticked' && target === ctx.rel) return false;
      const line = fillRuleLine(rule.line, ctx.vars);
      const tracked = await this.appendLineTracked(target, line);
      await this.logRun(rule, `${ruleWords(rule)}: “${line}”`, {
        targetPath: target,
        undo: { kind: 'restore-note', path: target, before: tracked.before, after: tracked.after },
      });
      return true;
    }

    if (rule.then === 'apply-template') {
      const content = await this.readCurrent(ctx.rel);
      if (content === undefined) return false;
      if (rule.when === 'note-made' && ctx.how === 'made' && content.trim()) return false;
      const tf = (this.host.templatesFolder() || '').replace(/\/+$/, '');
      const tpl = this.resolve(rule.template.startsWith(tf) || !tf ? rule.template : `${tf}/${rule.template}`);
      const text = (await this.readCurrent(tpl)) ?? (await this.readCurrent(this.resolve(rule.template)));
      if (text === undefined) {
        await this.logRun(rule, `${ruleWords(rule)}: the template “${rule.template}” wasn’t found, so nothing changed.`);
        return false;
      }
      const filled = this.host.fromTemplate(text, ctx.title);
      const next = content.trim() ? withArrivedWords(filled, content) : filled;
      await this.ownWrite(ctx.rel, next, textVersion(content));
      await this.logRun(rule, `${ruleWords(rule)}: “${ctx.rel.replace(/\.md$/i, '')}”`, {
        targetPath: ctx.rel,
        undo: { kind: 'restore-note', path: ctx.rel, before: content, after: next },
      });
      return true;
    }

    if (rule.then === 'set-property') {
      const val = fillRuleLine(rule.setValue, ctx.vars);
      for (let tries = 0; ; tries++) {
        const current = await this.readCurrent(ctx.rel);
        if (current === undefined) return false;
        let next: string;
        try {
          next = changeProps(current, (doc) => {
            doc.set(rule.setKey, val);
          });
        } catch {
          await this.logRun(rule, `${ruleWords(rule)}: properties in “${ctx.title}” could not be read.`);
          return false;
        }
        if (next === current) return false;
        try {
          await this.ownWrite(ctx.rel, next, textVersion(current));
          await this.logRun(rule, `${ruleWords(rule)}: “${ctx.title}” (${rule.setKey} = ${val})`, {
            targetPath: ctx.rel,
            undo: { kind: 'restore-note', path: ctx.rel, before: current, after: next },
          });
          return true;
        } catch (e) {
          if (tries >= 2) throw e;
        }
      }
    }

    if (rule.then === 'add-task') {
      const target = this.resolve(rule.taskTarget || DEFAULT_TASK_TARGET);
      const rawTask = fillRuleLine(rule.taskText, ctx.vars).replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
      if (!rawTask) return false;
      const line = /^-\s+\[[^\]]\]\s+/.test(rawTask) ? rawTask : `- [ ] ${rawTask}`;
      const tracked = await this.appendLineTracked(target, line);
      await this.logRun(rule, `${ruleWords(rule)}: “${line}”`, {
        targetPath: target,
        undo: { kind: 'restore-note', path: target, before: tracked.before, after: tracked.after },
      });
      return true;
    }

    if (rule.then === 'post-channel-recap') {
      const body = rule.recapTemplate
        ? fillRuleLine(rule.recapTemplate, ctx.vars)
        : `Recap from [[${ctx.title}]] (${ctx.vars.date})${ctx.vars.summary && ctx.vars.summary !== ctx.title ? `: ${ctx.vars.summary}` : ''}`;
      if (!this.host.postChannelRecap) {
        await this.logRun(rule, `${ruleWords(rule)}: no Team Channel connection is configured yet.`, {
          targetPath: ctx.rel,
        });
        return false;
      }
      const res = await this.host.postChannelRecap({
        channelId: rule.channelId,
        notePath: ctx.rel,
        title: ctx.title,
        body,
        trigger: rule.when,
      });
      const messageId = res && typeof res === 'object' && typeof res.messageId === 'string' ? res.messageId : undefined;
      await this.logRun(rule, `${ruleWords(rule)}: posted to #${rule.channelId}`, {
        targetPath: ctx.rel,
        undo: { kind: 'channel-recap', channelId: rule.channelId, ...(messageId ? { messageId } : {}) },
      });
      return true;
    }

    return false;
  }

  /** After a note's words changed: evaluates `task-ticked` and `property-changed` triggers. */
  async afterWrite(rel: string, before: string | undefined, after: string): Promise<void> {
    if (this.busyWith(rel) || before === undefined || before === after) return;
    const r = await this.get();
    if (!r.on) return;

    const noteName = titleOf(rel);
    const folder = folderOf(rel);
    const date = isoOf(this.now());

    // 1. task-ticked trigger
    if (/\[[xX]\]/.test(after)) {
      const tickRules = r.rules.filter((x) => x.when === 'task-ticked' && x.enabled !== false);
      if (tickRules.length) {
        const ticked = newlyTicked(before, after);
        for (const t of ticked) {
          for (const rule of tickRules) {
            if (rule.when !== 'task-ticked') continue;
            if (!t.tags.some((x) => x === rule.tag || x.startsWith(`${rule.tag}/`))) continue;
            await this.executeAction(rule, {
              rel,
              title: noteName,
              folder,
              vars: { task: t.words, date, note: noteName, title: noteName, folder },
            });
          }
        }
      }
    }

    // 2. property-changed trigger
    const propRules = r.rules.filter((x) => x.when === 'property-changed' && x.enabled !== false);
    if (propRules.length) {
      const changes = changedProperties(before, after);
      for (const ch of changes) {
        for (const rule of propRules) {
          if (rule.when !== 'property-changed') continue;
          if (ch.key.toLowerCase() !== rule.propKey.toLowerCase()) continue;
          if (rule.propValue && (ch.to ?? '').toLowerCase() !== rule.propValue.toLowerCase()) continue;
          await this.executeAction(rule, {
            rel,
            title: noteName,
            folder,
            vars: {
              date,
              note: noteName,
              title: noteName,
              folder,
              value: ch.to ?? '',
              task: `${noteName}: ${ch.key} = ${ch.to ?? ''}`,
            },
          });
        }
      }
    }
  }

  /**
   * After a note was made: folder rules fire (`note-made`). `made` (an empty note from the window):
   * `apply-template` only runs while it is still empty. `arrived` (quick capture, phone, mail, bot):
   * `apply-template` preserves arrived words beneath it. Imports, sync arrivals and restores never call this.
   */
  async afterCreate(rel: string, how: MadeHow = 'made'): Promise<void> {
    if (this.busyWith(rel) || !/\.md$/i.test(rel)) return;
    const r = await this.get();
    if (!r.on) return;
    const tf = (this.host.templatesFolder() || '').replace(/\/+$/, '');
    if (tf && rel.startsWith(`${tf}/`)) return;
    const noteName = titleOf(rel);
    const folder = folderOf(rel);
    const date = isoOf(this.now());

    for (const rule of r.rules) {
      if (rule.when !== 'note-made' || rule.enabled === false) continue;
      if (!rel.toLowerCase().startsWith(`${rule.folder.toLowerCase()}/`)) continue;
      const ran = await this.executeAction(rule, {
        rel,
        title: noteName,
        folder,
        how,
        vars: { date, note: noteName, title: noteName, folder, task: noteName },
      });
      // Preserve legacy first-template-wins behaviour for note-made apply-template.
      if (ran && rule.then === 'apply-template') return;
    }
  }

  /** Fires `meeting-ended` rules when a meeting recording finishes its write-up. */
  async onMeetingEnded(rel: string, summary?: string): Promise<number> {
    if (this.busyWith(rel) || !/\.md$/i.test(rel)) return 0;
    const r = await this.get();
    if (!r.on) return 0;
    const noteName = titleOf(rel);
    const folder = folderOf(rel);
    const date = isoOf(this.now());
    let ranCount = 0;

    for (const rule of r.rules) {
      if (rule.when !== 'meeting-ended' || rule.enabled === false) continue;
      if (!matchesFolderFilter(rel, rule.folder)) continue;
      const ok = await this.executeAction(rule, {
        rel,
        title: noteName,
        folder,
        vars: { date, note: noteName, title: noteName, folder, summary: summary ?? noteName, task: summary ?? noteName },
      });
      if (ok) ranCount++;
    }
    return ranCount;
  }

  /** Fires `email-filed` rules when an Outlook/IMAP email is filed to a folder or client. */
  async onEmailFiled(rel: string, meta?: { folder?: string; client?: string; subject?: string; from?: string }): Promise<number> {
    if (this.busyWith(rel)) return 0;
    const r = await this.get();
    if (!r.on) return 0;
    const noteName = titleOf(rel);
    const folder = meta?.folder || folderOf(rel);
    const date = isoOf(this.now());
    const subject = meta?.subject || noteName;
    let ranCount = 0;

    for (const rule of r.rules) {
      if (rule.when !== 'email-filed' || rule.enabled === false) continue;
      const matchHint = [meta?.folder, meta?.client].filter(Boolean).join('/');
      if (!matchesFolderFilter(rel, rule.folder, matchHint)) continue;
      const ok = await this.executeAction(rule, {
        rel,
        title: noteName,
        folder,
        vars: {
          date,
          note: noteName,
          title: subject,
          folder,
          value: meta?.client ?? folder,
          summary: meta?.from ? `${subject} (from ${meta.from})` : subject,
          task: subject,
        },
      });
      if (ok) ranCount++;
    }
    return ranCount;
  }

  /** Fires `scan-filed` rules when a scanned page is filed into a folder. */
  async onScanFiled(rel: string, meta?: { folder?: string; title?: string }): Promise<number> {
    if (this.busyWith(rel)) return 0;
    const r = await this.get();
    if (!r.on) return 0;
    const noteName = titleOf(rel);
    const title = meta?.title || noteName;
    const folder = meta?.folder || folderOf(rel);
    const date = isoOf(this.now());
    let ranCount = 0;

    for (const rule of r.rules) {
      if (rule.when !== 'scan-filed' || rule.enabled === false) continue;
      if (!matchesFolderFilter(rel, rule.folder, meta?.folder)) continue;
      const ok = await this.executeAction(rule, {
        rel,
        title,
        folder,
        vars: { date, note: noteName, title, folder, summary: title, task: title },
      });
      if (ok) ranCount++;
    }
    return ranCount;
  }

  /** Undoes a journalled rule run safely, refusing to overwrite if the note changed afterwards. */
  async undoRun(entryId: string): Promise<UndoRunResult> {
    const id = String(entryId ?? '').trim();
    const current = await this.get();
    const idx = current.log.findIndex((l) => l.id === id);
    if (idx < 0) return { ok: false, words: 'That rule run was not found in the journal.', rules: current };
    const entry = current.log[idx]!;
    if (entry.undoneAt) return { ok: false, words: 'That rule run was already undone.', rules: current };
    if (!entry.undo) return { ok: false, words: 'This rule run has no recorded change to undo.', rules: current };

    if (entry.undo.kind === 'restore-note') {
      const target = entry.undo.path;
      const nowText = await this.readCurrent(target);
      if (nowText !== entry.undo.after) {
        return {
          ok: false,
          words: `“${titleOf(target)}” changed after the rule ran, so nothing was undone.`,
          rules: current,
        };
      }
      const restored = entry.undo.before ?? '';
      await this.ownWrite(target, restored, textVersion(nowText));
    } else if (entry.undo.kind === 'channel-recap') {
      if (this.host.undoChannelRecap) {
        await this.host.undoChannelRecap(entry.undo.channelId, entry.undo.messageId);
      }
    }

    const updated = await this.queued(async () => {
      const latest = await this.get();
      const nextLog = latest.log.map((l) => (l.id === id ? { ...l, undoneAt: this.now() } : l));
      return this.saveNow({ log: nextLog });
    });

    return { ok: true, words: 'Rule run undone.', rules: updated };
  }

  /** A button's task: added to the note named, else to today's note. */
  async addTask(words: string, to: string | null): Promise<string> {
    const w = words.replace(/[\r\n]+/g, ' ').trim().slice(0, 2000);
    if (!w) throw new Error('The button has no task words.');
    const target = to ? this.resolve(to) : await this.host.openDaily();
    const line = /^-\s+\[[^\]]\]\s+/.test(w) ? w : `- [ ] ${w}`;
    await this.appendLine(target, line);
    return target;
  }
}

export function registerRules(handle: (channel: string, fn: (...args: any[]) => unknown) => void, svc: () => RulesService): void {
  handle('rules:get', () => svc().get());
  handle('rules:save', (patch: unknown) => {
    const p = (patch && typeof patch === 'object' ? patch : {}) as Partial<RulesFile>;
    return svc().save({ ...(typeof p.on === 'boolean' ? { on: p.on } : {}), ...(Array.isArray(p.rules) ? { rules: p.rules } : {}), ...(Array.isArray(p.log) ? { log: p.log } : {}) });
  });
  handle('rules:add-task', (words: unknown, to: unknown) => svc().addTask(String(words ?? ''), typeof to === 'string' && to ? to : null));
  handle('rules:undo', (entryId: unknown) => svc().undoRun(String(entryId ?? '')));
}

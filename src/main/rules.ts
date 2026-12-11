// Rules on the main side (3.1 wave B, #4; src/shared/rules.ts says what they are). They are kept in the vault
// (.neuralvault/rules.json, so they travel with the notes), run after a note is written or made, never on their own
// writes, and every run is written to the activity log. One switch turns them all off. Local only, no AI step.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { VaultIndex } from './indexer';
import { appendRuleLine, cleanRules, fillRuleLine, LOG_MAX, newlyTicked, ruleWords, withArrivedWords, type MadeHow, type Rule, type RulesFile } from '../shared/rules';
import { textVersion } from '../shared/project-file';
import { isoOf } from '../shared/hub';

export interface RulesHost {
  root(): string | null;
  index: VaultIndex;
  /** The guarded write every feature uses: refused (throws) when the note changed since `base` was read. */
  write(rel: string, text: string, base?: string | null): Promise<void>;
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
  now?(): number;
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

  /** A run noted in the log: read and written in the queue, so two runs at once both stay. */
  private logRun(rule: Rule, words: string): Promise<RulesFile> {
    return this.queued(async () => {
      const r = await this.get();
      return this.saveNow({ log: [...r.log, { at: this.host.now?.() ?? Date.now(), rule: rule.id, words }].slice(-LOG_MAX) });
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
    if (this.host.appendInEditor && (await this.host.appendInEditor(target, line).catch(() => false))) return 'editor';
    for (let tries = 0; ; tries++) {
      const now = this.host.index.content(target);
      const base = now === undefined ? null : textVersion(now);
      try {
        await this.ownWrite(target, appendRuleLine(now ?? '', line), base);
        return 'file';
      } catch (e) {
        if (tries >= 2) throw e;
      }
    }
  }

  /** After a note's words changed: ticked tasks tagged for a rule add their line. */
  async afterWrite(rel: string, before: string | undefined, after: string): Promise<void> {
    if (this.busyWith(rel) || before === undefined || before === after || !/\[[xX]\]/.test(after)) return;
    const r = await this.get();
    if (!r.on) return;
    const rules = r.rules.filter((x): x is Extract<Rule, { when: 'task-ticked' }> => x.when === 'task-ticked');
    if (!rules.length) return;
    const ticked = newlyTicked(before, after);
    if (!ticked.length) return;
    for (const t of ticked) {
      for (const rule of rules) {
        if (!t.tags.some((x) => x === rule.tag || x.startsWith(`${rule.tag}/`))) continue;
        const target = this.resolve(rule.note);
        if (target === rel) continue;
        const noteName = rel.split('/').pop()!.replace(/\.md$/i, '');
        const line = fillRuleLine(rule.line, { task: t.words, date: isoOf(this.host.now?.() ?? Date.now()), note: noteName });
        await this.appendLine(target, line);
        await this.logRun(rule, `${ruleWords(rule)}: “${line}”`);
      }
    }
  }

  /**
   * After a note was made: a folder's rule applies its template. `made` (an empty note from the window): only while it
   * is still empty. `arrived` (quick capture, the phone, mail, an assistant or bot, 3.1 wave B2): the template goes on
   * with the words that came kept under it, only when the note was new just now. Imports, sync arrivals and restores
   * never call this.
   */
  async afterCreate(rel: string, how: MadeHow = 'made'): Promise<void> {
    if (this.busyWith(rel) || !/\.md$/i.test(rel)) return;
    const r = await this.get();
    if (!r.on) return;
    const tf = (this.host.templatesFolder() || '').replace(/\/+$/, '');
    if (tf && rel.startsWith(`${tf}/`)) return;
    for (const rule of r.rules) {
      if (rule.when !== 'note-made') continue;
      if (!rel.toLowerCase().startsWith(`${rule.folder.toLowerCase()}/`)) continue;
      const content = this.host.index.content(rel);
      if (content === undefined) continue;
      if (how === 'made' && content.trim()) continue;
      const tpl = this.resolve(rule.template.startsWith(tf) || !tf ? rule.template : `${tf}/${rule.template}`);
      const text = this.host.index.content(tpl) ?? this.host.index.content(this.resolve(rule.template));
      if (text === undefined) {
        await this.logRun(rule, `${ruleWords(rule)}: the template “${rule.template}” wasn’t found, so nothing changed.`);
        continue;
      }
      const filled = this.host.fromTemplate(text, rel.split('/').pop()!.replace(/\.md$/i, ''));
      const next = content.trim() ? withArrivedWords(filled, content) : filled;
      // Against the words it was read from: anything typed into it meanwhile refuses this, never lost.
      await this.ownWrite(rel, next, textVersion(content));
      await this.logRun(rule, `${ruleWords(rule)}: “${rel.replace(/\.md$/i, '')}”`);
      return;
    }
  }

  /** A button's task: added to the note named, else to today's note. */
  async addTask(words: string, to: string | null): Promise<string> {
    const w = words.replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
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
}

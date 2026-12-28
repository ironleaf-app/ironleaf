// Plugins, a first small door (8.9): the plugins folder in the vault's own settings folder (.neuralvault/plugins/),
// each plugin a folder with a manifest (plugin.json) and one script (plugin.js). The script runs here, in the main
// process, in a realm of its own (PluginSandbox below) with only the plugin API (docs/PLUGINS.md): list and read notes,
// write notes with Undo, a toast, one palette command, one Home card. No require, no import, no files, no network;
// Secrets and Private notes are refused before a script's code sees them. Off until the person switches each one on;
// each asked for when first loaded, with what it wants (and asked again when what is in its folder changes); a crash in
// a plugin never taking the app down (every call in guarded, logged, and answered in words). Kept in Ironleaf's own data (plugins.json:
// what is on and allowed), never in the notes.

import { AsyncResource } from 'node:async_hooks';
import { createHash, randomBytes } from 'node:crypto';
import { promises as fsp, readFileSync } from 'node:fs';
import path from 'node:path';
import { types } from 'node:util';
import vm from 'node:vm';
import { isProjectText } from '../shared/project-file';
import { isPrivatePath } from '../shared/private';
import { ID_DIR } from '../shared/vault-home';
import {
  MAX_PLUGIN_COMMANDS,
  PLUGIN_ID,
  PLUGIN_MANIFEST,
  PLUGIN_SCRIPT,
  PLUGIN_SETTINGS_FILE,
  PLUGINS_DIR,
  defaultPluginSettings,
  manifestCommands,
  parsePluginManifest,
  sanitizePluginCardBlock,
  sanitizePluginText,
  validatePluginSettingValue,
  validatePluginSettings,
  type PluginCardView,
  type PluginCommandView,
  type PluginManifest,
  type PluginPermission,
  type PluginSettingValue,
  type PluginToast,
  type PluginView,
} from '../shared/plugins';
import { EXAMPLE_PLUGIN_FOLDER, EXAMPLE_PLUGIN_MANIFEST, EXAMPLE_PLUGIN_SCRIPT } from './plugin-example';

/** What the plugin layer needs from Ironleaf (src/main/app.ts gives it; the tests give a fixture vault). */
export interface PluginHost {
  dataDir: string;
  /** The vault open now (its .neuralvault/plugins/ is read); null while none is. */
  vaultRoot(): string | null;
  /** Every note's path (Private notes filtered here as well). */
  listNotes(): Promise<string[]>;
  readNote(rel: string): Promise<string>;
  writeNote(rel: string, text: string): Promise<void>;
  existsNote(rel: string): Promise<boolean>;
  /** Throws (in the licence's words) when notes can't be changed. */
  canWrite(): Promise<void>;
  /** A removed plugin's folder, moved to the Bin (never deleted for good). */
  trashPath(abs: string): Promise<void>;
  /** The window told (plugins:changed, plugins:toast). */
  send(channel: string, payload: unknown): void;
  log(message: string): void;
  /** A script's synchronous run at most this long (default 5 s); every handler at most callTimeoutMs (default 15 s). */
  scriptTimeoutMs?: number;
  callTimeoutMs?: number;
}

interface Allowed {
  permissions: PluginPermission[];
  /** sha256 of the manifest and script as allowed: a changed plugin asks again. */
  hash: string;
  at: number;
}

interface RuntimeCommand {
  id: string;
  title: string;
  description?: string;
  run(): Promise<void>;
}

interface Runtime {
  manifest: PluginManifest;
  folder: string;
  hash: string;
  commands: Map<string, RuntimeCommand>;
  card?: { run(): Promise<Record<string, unknown>> };
}

const words = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 500);
const titleOf = (rel: string): string => (rel.split('/').pop() ?? rel).replace(/\.md$/i, '');

interface PluginNotesApi {
  listNotes(): Promise<string[]>;
  readNote(rel: unknown): Promise<string>;
  writeNote(rel: unknown, text: unknown): Promise<void>;
}

/** JSON from a sandbox, read here (so in Ironleaf's realm): an object, or an empty one. */
function parseObject(data: string): Record<string, unknown> {
  try {
    const v = JSON.parse(data) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function parseArray(data: string): unknown[] {
  try {
    const v = JSON.parse(data) as unknown;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// Plugins run with no async-local storage of the app's (who is writing, an agent's call): Node can write what is kept
// there onto every new promise, where a plugin's own promise could read it. Made when this file loads, outside any.
const PLUGIN_SCOPE = new AsyncResource('IronleafPlugin');

// A sandbox's first script, run in its realm before the plugin's: it makes module, exports, console and the api there,
// out of that realm's own objects, so nothing a plugin can touch belongs to Ironleaf's realm (whose Function would
// hand it all of Node). Its one way out is `bridge`, Ironleaf's function, kept in this closure and never handed on:
// words go out (method, call id, JSON) and words come back. It hands Ironleaf `control` for the way in, which takes and
// gives back only words and numbers. Strict, so no plugin function can read who called it.
const BOOTSTRAP = String.raw`(function (bridge) {
  'use strict';
  const G = globalThis;
  const Obj = Object;
  const Err = Error;
  const TypeErr = TypeError;
  const Str = String;
  const Sym = Symbol;
  const P = Promise;
  const stringify = JSON.stringify;
  const parse = JSON.parse;
  const isArray = Array.isArray;
  const define = Obj.defineProperty;
  const create = Obj.create;
  const uncurry = (f) => Function.prototype.call.bind(f);
  const then = uncurry(P.prototype.then);
  const trim = uncurry(Str.prototype.trim);
  const mapGet = uncurry(WeakMap.prototype.get);
  const mapSet = uncurry(WeakMap.prototype.set);
  const lock = (o, k, v) => define(o, k, { value: v, writable: false, enumerable: false, configurable: false });

  // Node formats a stack with Error.prepareStackTrace when the realm's Error has one, handing it frames that can be
  // Ironleaf's: never set.
  lock(Err, 'prepareStackTrace', undefined);
  lock(G, 'Error', Err);
  // Node's inspector calls a method found under one of the shared registry's symbols with its own functions: a
  // plugin's Symbol.for gives symbols of its own instead, the same one for the same key.
  const registry = create(null);
  const symbols = {
    for(key) {
      const k = Str(key);
      const had = registry[k];
      return had !== undefined ? had : (registry[k] = Sym(k));
    },
    keyFor(sym) {
      if (typeof sym !== 'symbol') throw new TypeErr(Str(sym) + ' is not a symbol');
      for (const k in registry) if (registry[k] === sym) return k;
      return undefined;
    },
  };
  lock(Sym, 'for', symbols.for);
  lock(Sym, 'keyFor', symbols.keyFor);

  // Out to Ironleaf. A throw from in there (its stack running out) is dropped here, never handed on.
  const send = (method, id, data) => {
    try {
      const r = bridge(method, id, data);
      return typeof r === 'string' ? r : '';
    } catch {
      return 'Ironleaf couldn’t be reached.';
    }
  };
  // Ironleaf's words, thrown as this realm's Error; told apart so they come back as said.
  const said = new WeakMap();
  const refused = (words) => {
    const e = new Err(words);
    mapSet(said, e, words);
    return e;
  };
  const describe = (e) => {
    try {
      const w = mapGet(said, e);
      return w !== undefined ? w : Str(e);
    } catch {
      return 'It stopped with something that isn’t words.';
    }
  };

  const pending = create(null);
  let seq = 0;
  const ask = (method, args) =>
    new P((resolve, reject) => {
      const id = ++seq;
      pending[id] = { resolve, reject };
      const r = send(method, id, stringify(args));
      if (r) {
        delete pending[id];
        reject(refused(r));
      }
    });
  const settle = (id, ok, data) => {
    const p = pending[id];
    if (p === undefined) return '';
    delete pending[id];
    if (!ok) p.reject(refused(Str(data)));
    else if (data === '') p.resolve(undefined);
    else {
      let v;
      try {
        v = parse(data);
      } catch {
        p.reject(refused('Ironleaf’s answer couldn’t be read.'));
        return '';
      }
      p.resolve(v);
    }
    return '';
  };

  const handlers = create(null);
  const commandHandlers = create(null);
  const say = (...a) => {
    let t = '';
    for (let i = 0; i < a.length; i++) t += (i ? ' ' : '') + Str(a[i]);
    send('log', 0, t);
  };
  const api = {
    listNotes: async () => ask('listNotes', []),
    readNote: async (rel) => ask('readNote', [typeof rel === 'string' ? rel : null]),
    writeNote: async (rel, text) => ask('writeNote', [typeof rel === 'string' ? rel : null, typeof text === 'string' ? text : Str(text ?? '')]),
    getSetting: (key) => {
      if (typeof key !== 'string') return undefined;
      const raw = send('getSetting', 0, key);
      if (!raw) return undefined;
      try {
        const parsed = parse(raw);
        return parsed && typeof parsed === 'object' ? parsed.value : undefined;
      } catch {
        return undefined;
      }
    },
    toast: (text) => {
      if (typeof text === 'string') send('toast', 0, text);
    },
    addCommand: (def, fn) => {
      const d = def && typeof def === 'object' ? def : {};
      const id = d.id;
      const title = typeof d.title === 'string' ? d.title : typeof d.name === 'string' ? d.name : null;
      const description = typeof d.description === 'string' ? d.description : null;
      const r = send('addCommand', 0, stringify({ id: typeof id === 'string' ? id : null, title, description, handler: typeof fn === 'function' }));
      if (r) throw refused(r);
      commandHandlers[trim(id)] = fn;
    },
    setCard: (fn) => {
      const r = send('setCard', 0, typeof fn === 'function' ? 'handler' : '');
      if (r) throw refused(r);
      handlers.card = fn;
    },
  };
  const mod = { exports: {} };
  G.module = mod;
  G.exports = mod.exports;
  G.console = { log: say, info: say, warn: say, error: say, debug: say };

  // A card, as words and declarative row fields only: title, optional subtitle, up to 6 lines, and up to 24 rows.
  const cardOf = (c) => {
    if (c === null || c === undefined) return { title: null, subtitle: null, lines: [], rows: null };
    const title = c.title;
    const subtitle = c.subtitle;
    const raw = c.lines;
    const lines = [];
    if (isArray(raw)) {
      const n = raw.length;
      for (let i = 0; i < n && lines.length < 6; i++) {
        const l = raw[i];
        if (typeof l === 'string' && trim(l)) define(lines, lines.length, { value: l, writable: true, enumerable: true, configurable: true });
      }
    }
    const rawRows = c.rows;
    let rows = null;
    if (isArray(rawRows)) {
      rows = [];
      const rn = rawRows.length;
      for (let i = 0; i < rn && rows.length < 24; i++) {
        const item = rawRows[i];
        if (item && typeof item === 'object') {
          const row = create(null);
          if (typeof item.label === 'string') row.label = item.label;
          if (typeof item.value === 'string') row.value = item.value;
          if (typeof item.path === 'string') row.path = item.path;
          if (typeof item.badge === 'string') row.badge = item.badge;
          define(rows, rows.length, { value: row, writable: true, enumerable: true, configurable: true });
        }
      }
    }
    return {
      title: typeof title === 'string' ? title : null,
      subtitle: typeof subtitle === 'string' ? subtitle : null,
      lines,
      rows,
    };
  };
  // activate(api), a command or a card, run here and awaited here: Ironleaf only hears done (with the card's words) or
  // failed (with why), so it never waits on anything of the plugin's.
  const ready = P.resolve();
  const run = (kind, id, arg) => {
    let fn;
    if (kind === 'activate') {
      const ex = mod.exports;
      fn = ex === null || ex === undefined ? undefined : ex.activate;
    } else if (kind === 'command') {
      fn = typeof arg === 'string' && arg ? commandHandlers[arg] : undefined;
    } else fn = handlers[kind];
    if (typeof fn !== 'function') return 'none';
    const failed = (e) => {
      send('fail', id, describe(e));
    };
    const done = (v) => {
      let data = '';
      if (kind === 'card') {
        try {
          data = stringify(cardOf(v));
        } catch (e) {
          failed(e);
          return;
        }
      }
      send('done', id, data);
    };
    then(then(ready, () => (kind === 'activate' ? fn(api) : fn())), done, failed);
    return 'ok';
  };

  return (what, a, b, c) => {
    try {
      if (what === 'run') return run(a, b, c);
      if (what === 'settle') return settle(a, b, c);
      if (what === 'describe') return describe(a);
      return '';
    } catch {
      return 'failed';
    }
  };
})`;

type SandboxControl = (what: string, a?: unknown, b?: unknown, c?: unknown) => unknown;

/** One plugin's script in a realm of its own (a vm context). Nothing of Ironleaf's realm goes in but the bridge, and
 *  nothing comes out but words: every value a plugin makes stays on its side, read only there (its errors put into
 *  words, its card into JSON), and Ironleaf never reads, calls or awaits anything of the plugin's. Code can't be made
 *  from words inside (no eval, no Function), so even that realm's own Function compiles nothing. */
class PluginSandbox {
  private readonly ctx: vm.Context;
  private readonly control: SandboxControl;
  private readonly runs = new Map<number, { resolve(data: string): void; reject(e: Error): void }>();
  private seq = 0;

  constructor(onMessage: (method: string, id: number, data: string) => string) {
    // A global with no prototype: the script's `this` and globalThis lead only to the context's own Object.
    this.ctx = vm.createContext(Object.create(null) as object, { codeGeneration: { strings: false, wasm: false } });
    const bridge = (method: unknown, id: unknown, data: unknown): string => {
      // Only words and numbers in, only words out, and never a throw (one would carry this realm's Error in).
      try {
        if (typeof method !== 'string' || typeof id !== 'number' || typeof data !== 'string') return 'Ironleaf couldn’t read that.';
        if (method === 'done' || method === 'fail') {
          const run = this.runs.get(id);
          if (run) {
            this.runs.delete(id);
            if (method === 'done') run.resolve(data);
            else run.reject(new Error(data));
          }
          return '';
        }
        const r = onMessage(method, id, data);
        return typeof r === 'string' ? r : '';
      } catch {
        return 'Ironleaf couldn’t do that.';
      }
    };
    // Its constructor that realm's Function, should it ever be reached.
    Object.setPrototypeOf(bridge, vm.runInContext('Function.prototype', this.ctx) as object);
    const make = vm.runInContext(BOOTSTRAP, this.ctx, { filename: 'ironleaf-plugin-sandbox.js' }) as (b: unknown) => unknown;
    const control = PLUGIN_SCOPE.runInAsyncScope(() => make(bridge));
    if (typeof control !== 'function') throw new Error('Its sandbox didn’t start.');
    this.control = control as SandboxControl;
  }

  /** Into the sandbox, with words and numbers: what comes back is used only when it is words. */
  private call(what: string, a?: unknown, b?: unknown, c?: unknown): unknown {
    try {
      return PLUGIN_SCOPE.runInAsyncScope(() => this.control(what, a, b, c));
    } catch {
      return 'failed';
    }
  }

  /** The script's first run, at most timeoutMs straight (throws in words). */
  runScript(text: string, filename: string, timeoutMs: number): void {
    let script: vm.Script;
    try {
      script = new vm.Script(text, { filename });
    } catch (e) {
      throw new Error(startWords(e));
    }
    let failed: string | null = null;
    try {
      PLUGIN_SCOPE.runInAsyncScope(() => {
        script.runInContext(this.ctx, { timeout: timeoutMs });
      });
    } catch (e) {
      // Node's own timeout is read here; anything the script threw is put into words on its side.
      if (typeof e === 'object' && e !== null && !types.isProxy(e) && e instanceof Error) failed = words(e);
      else {
        const said = this.call('describe', e);
        failed = typeof said === 'string' ? said : 'It stopped.';
      }
    }
    if (failed !== null) throw new Error(startWords(failed));
  }

  /** Runs activate(api), a command (by id) or the card in the sandbox; resolves with the card's JSON ('' for the others). */
  invoke(kind: 'activate' | 'command' | 'card', missing: string, arg?: string): Promise<string> {
    const id = ++this.seq;
    return new Promise<string>((resolve, reject) => {
      this.runs.set(id, { resolve, reject });
      const r = this.call('run', kind, id, arg);
      if (r !== 'ok') {
        this.runs.delete(id);
        reject(new Error(r === 'none' ? missing : 'It couldn’t be reached.'));
      }
    });
  }

  /** A note read or written for the script: its answer (JSON, '' for none) or why not. */
  settle(id: number, ok: boolean, data: string): void {
    this.call('settle', id, ok, data);
  }
}

export class PluginManager {
  private root: string | null = null;
  private state: Record<string, { on: boolean; allowed: Allowed | null }> = {};
  private runtime = new Map<string, Runtime>();
  private startErrors = new Map<string, string>();
  private undos = new Map<string, { pluginId: string; pluginName: string; path: string; before: string; after: string }>();
  private saving: Promise<void> = Promise.resolve();
  private vaultSettingsRoot: string | null = null;
  private vaultSettings: Record<string, Record<string, PluginSettingValue>> = {};

  constructor(private readonly host: PluginHost) {}

  private get stateFile(): string {
    return path.join(this.host.dataDir, 'plugins.json');
  }

  private say(m: string): void {
    try {
      this.host.log(m);
    } catch {
      // Logging never breaks a plugin's caller.
    }
  }

  private sendChanged(): void {
    try {
      this.host.send('plugins:changed', null);
    } catch {
      // The window reads it on its own next.
    }
  }

  private toast(t: PluginToast): void {
    try {
      this.host.send('plugins:toast', t);
    } catch {
      // The window missed it.
    }
  }

  /** Reads what is on and allowed from Ironleaf's data (a missing file is a fresh start). */
  load(): void {
    try {
      const v = JSON.parse(readFileSync(this.stateFile, 'utf8')) as { plugins?: Record<string, { on?: unknown; allowed?: unknown }> };
      const next: PluginManager['state'] = {};
      for (const [id, s] of Object.entries(v.plugins ?? {}).slice(0, 200)) {
        if (!PLUGIN_ID.test(id) || !s || typeof s !== 'object') continue;
        const a = (s as { allowed?: unknown }).allowed as { permissions?: unknown; hash?: unknown; at?: unknown } | null | undefined;
        const permissions = Array.isArray(a?.permissions) ? a!.permissions.filter((p): p is PluginPermission => p === 'read-notes' || p === 'write-notes') : [];
        next[id] = {
          on: (s as { on?: unknown }).on === true,
          allowed: a && typeof a === 'object' && typeof a.hash === 'string' && /^[0-9a-f]{64}$/.test(a.hash) ? { permissions, hash: a.hash, at: typeof a.at === 'number' ? a.at : 0 } : null,
        };
      }
      this.state = next;
    } catch {
      // None kept yet: everything off, nothing allowed.
    }
  }

  /** The plugins folder now (null while no vault is open). */
  dir(): string | null {
    const root = this.host.vaultRoot();
    return root ? path.join(root, ID_DIR, PLUGINS_DIR) : null;
  }

  /** Per-vault plugin settings file (.neuralvault/plugin-settings.json), or null when no vault is open. */
  private settingsFile(): string | null {
    const root = this.host.vaultRoot();
    return root ? path.join(root, ID_DIR, PLUGIN_SETTINGS_FILE) : null;
  }

  /** Loads per-vault plugin settings from .neuralvault/plugin-settings.json if not yet loaded for this vault. */
  private async ensureVaultSettings(): Promise<void> {
    const root = this.host.vaultRoot();
    if (root === this.vaultSettingsRoot) return;
    this.vaultSettingsRoot = root;
    this.vaultSettings = {};
    const file = this.settingsFile();
    if (!file) return;
    const raw = await this.readText(file);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      const next: Record<string, Record<string, PluginSettingValue>> = {};
      for (const [pluginId, vals] of Object.entries(parsed as Record<string, unknown>).slice(0, 200)) {
        if (!PLUGIN_ID.test(pluginId) || !vals || typeof vals !== 'object' || Array.isArray(vals)) continue;
        const clean: Record<string, PluginSettingValue> = {};
        for (const [k, v] of Object.entries(vals as Record<string, unknown>).slice(0, 64)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
          if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
            clean[k] = v;
          }
        }
        next[pluginId] = clean;
      }
      this.vaultSettings = next;
    } catch {
      // Malformed file: fall back cleanly to schema defaults.
    }
  }

  /** Atomically persists validated per-vault plugin settings into .neuralvault/plugin-settings.json. */
  private async writeVaultSettings(): Promise<void> {
    const file = this.settingsFile();
    if (!file) throw new Error('Open a vault first.');
    await this.host.canWrite();
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.vaultSettings, null, 2), 'utf8');
    await fsp.rename(tmp, file);
  }

  /** Finds a plugin's validated manifest from the active runtime or the plugins folder. */
  private async readManifestFor(id: string): Promise<PluginManifest | null> {
    const active = this.runtime.get(id);
    if (active) return active.manifest;
    const dir = this.dir();
    if (!dir) return null;
    const views = await this.scan();
    const v = views.find((x) => x.id === id && !x.error);
    if (!v) return null;
    const text = await this.readText(path.join(dir, v.folder, PLUGIN_MANIFEST));
    if (!text) return null;
    try {
      const parsed = parsePluginManifest(JSON.parse(text) as unknown);
      return parsed.ok ? parsed.manifest : null;
    } catch {
      return null;
    }
  }

  /** Reads a plugin's effective settings (validated persisted values merged over schema defaults). */
  async getSettings(pluginId: string): Promise<Record<string, PluginSettingValue>> {
    await this.ensureVaultSettings();
    const manifest = await this.readManifestFor(pluginId);
    if (!manifest) throw new Error('That plugin isn’t in the plugins folder.');
    const base = defaultPluginSettings(manifest.settings);
    const persisted = this.vaultSettings[pluginId];
    if (!persisted || !manifest.settings?.length) return base;
    for (const field of manifest.settings) {
      if (Object.prototype.hasOwnProperty.call(persisted, field.key)) {
        const checked = validatePluginSettingValue(field, persisted[field.key]);
        if (checked.ok) base[field.key] = checked.value;
      }
    }
    return base;
  }

  /** Validates and persists a plugin's typed settings per-vault in .neuralvault/plugin-settings.json. */
  async saveSettings(pluginId: string, values: unknown): Promise<Record<string, PluginSettingValue>> {
    await this.ensureVaultSettings();
    const manifest = await this.readManifestFor(pluginId);
    if (!manifest) throw new Error('That plugin isn’t in the plugins folder.');
    const checked = validatePluginSettings(manifest.settings, values, this.vaultSettings[pluginId]);
    if (!checked.ok) throw new Error(checked.error);
    this.vaultSettings[pluginId] = checked.values;
    await this.writeVaultSettings();
    this.sendChanged();
    return { ...checked.values };
  }

  /** Saving finished (the tests wait for it). */
  flush(): Promise<void> {
    return this.saving;
  }

  private save(): void {
    const file = this.stateFile;
    const data = { plugins: this.state };
    this.saving = this.saving
      .then(async () => {
        await fsp.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, JSON.stringify(data), 'utf8');
        await fsp.rename(tmp, file);
      })
      .catch((e: unknown) => this.say(`Plugins: could not save (${words(e)})`));
  }

  private withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
    let t: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, rej) => {
      t = setTimeout(() => rej(new Error(`${what} took too long (over ${Math.round(ms / 1000)} seconds).`)), ms);
      t.unref?.();
    });
    const watched = p.then(
      (v) => (clearTimeout(t), v),
      (e: unknown) => {
        clearTimeout(t);
        throw e;
      },
    );
    return Promise.race([watched, timeout]);
  }

  // ── Reading what is there ─────────────────────────────────────────────────────────────────────────────────────────

  private sha(manifestText: string, scriptText: string): string {
    return createHash('sha256').update(`${manifestText}\n${scriptText}`, 'utf8').digest('hex');
  }

  private async readText(p: string): Promise<string | null> {
    try {
      return await fsp.readFile(p, 'utf8');
    } catch {
      return null;
    }
  }

  /** Every plugin in the folder, with why it cannot run when it cannot. What went away stops running; a plugin whose
   *  folder changed since it was allowed goes off until it is allowed again. */
  async scan(): Promise<PluginView[]> {
    const dir = this.dir();
    const out: PluginView[] = [];
    const live = new Map<string, string>();
    let changed = false;
    if (dir) {
      let entries: string[] = [];
      try {
        entries = (await fsp.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort();
      } catch {
        // No folder yet: no plugins.
      }
      for (const folder of entries.slice(0, 200)) {
        const broken = (id: string, name: string, manifest: PluginManifest | null, error: string): PluginView => ({
          folder,
          id,
          name,
          version: manifest?.version ?? '',
          description: manifest?.description ?? '',
          permissions: manifest?.permissions ?? [],
          on: false,
          allowed: false,
          hasCommand: manifest ? manifestCommands(manifest).length > 0 : false,
          hasCard: !!manifest?.card,
          ...(manifest?.commands ? { commands: manifest.commands } : {}),
          ...(manifest?.settings ? { settingsSchema: manifest.settings } : {}),
          ...(manifest?.apiVersion ? { apiVersion: manifest.apiVersion } : {}),
          error,
        });
        const manifestText = await this.readText(path.join(dir, folder, PLUGIN_MANIFEST));
        if (manifestText === null) {
          out.push(broken(folder, folder, null, 'It needs its manifest (plugin.json).'));
          continue;
        }
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(manifestText);
        } catch {
          out.push(broken(folder, folder, null, 'Its manifest (plugin.json) is not JSON.'));
          continue;
        }
        const m = parsePluginManifest(parsed);
        if (!m.ok) {
          out.push(broken(folder, folder, null, m.error));
          continue;
        }
        const manifest = m.manifest;
        const scriptText = await this.readText(path.join(dir, folder, PLUGIN_SCRIPT));
        if (scriptText === null) {
          out.push(broken(manifest.id, manifest.name, manifest, 'It needs its script (plugin.js).'));
          continue;
        }
        if (live.has(manifest.id)) {
          out.push(broken(manifest.id, manifest.name, manifest, `Another plugin already uses the id “${manifest.id}”.`));
          continue;
        }
        const hash = this.sha(manifestText, scriptText);
        live.set(manifest.id, hash);
        const st = this.state[manifest.id] ?? { on: false, allowed: null };
        const allowed = !!st.allowed && st.allowed.hash === hash;
        let on = st.on === true;
        if (on && !allowed) {
          on = false;
          this.state[manifest.id] = { on, allowed: st.allowed };
          changed = true;
        }
        const started = this.startErrors.get(manifest.id);
        out.push({
          folder,
          id: manifest.id,
          name: manifest.name,
          version: manifest.version,
          description: manifest.description,
          permissions: manifest.permissions,
          on,
          allowed,
          hasCommand: manifestCommands(manifest).length > 0,
          hasCard: !!manifest.card,
          ...(manifest.commands ? { commands: manifest.commands } : {}),
          ...(manifest.settings ? { settingsSchema: manifest.settings } : {}),
          ...(manifest.apiVersion ? { apiVersion: manifest.apiVersion } : {}),
          ...(started ? { error: started } : {}),
        });
      }
    }
    for (const [id, r] of [...this.runtime]) {
      const v = out.find((x) => x.id === id && !x.error);
      if (!v || !v.on || !v.allowed || r.hash !== live.get(id)) this.runtime.delete(id);
    }
    if (changed) {
      this.save();
      this.sendChanged();
    }
    return out;
  }

  /** What Settings lists. */
  list(): Promise<PluginView[]> {
    return this.scan();
  }

  // ── The vault ─────────────────────────────────────────────────────────────────────────────────────────────────────

  /** The example plugin, written once: when the plugins folder is first made (never again, so removing it sticks).
   *  Never into a read-only vault (canWrite refused): the example waits until it can be. */
  async ensureExample(): Promise<void> {
    const dir = this.dir();
    if (!dir) return;
    try {
      await this.host.canWrite();
    } catch {
      return;
    }
    try {
      await fsp.stat(dir);
      return;
    } catch {
      // Not there: made with the example in it.
    }
    try {
      const folder = path.join(dir, EXAMPLE_PLUGIN_FOLDER);
      await fsp.mkdir(folder, { recursive: true });
      await fsp.writeFile(path.join(folder, PLUGIN_MANIFEST), EXAMPLE_PLUGIN_MANIFEST, 'utf8');
      await fsp.writeFile(path.join(folder, PLUGIN_SCRIPT), EXAMPLE_PLUGIN_SCRIPT, 'utf8');
    } catch (e) {
      this.say(`Plugins: the example could not be written (${words(e)})`);
    }
  }

  /** The example present the first time the person opens Plugins in any vault (8.9 round 3, 31 Oct 2026, the
   *  reviewer: "no plugin shows"): written into the vault's plugins folder then, even into a folder opened in place
   *  (opening Plugins is the person's own doing, not browsing), never into a read-only vault. Off until allowed. */
  async listWithExample(): Promise<PluginView[]> {
    await this.ensureExample();
    return this.scan();
  }

  /** The vault opened (or switched): the example in place (never into a foreign folder opened in place, and never
   *  while read-only), and what was on started again, each guarded. */
  async useVault(root: string | null, inPlace = false): Promise<void> {
    if (root !== this.root) {
      this.runtime.clear();
      this.startErrors.clear();
      this.vaultSettingsRoot = null;
      this.vaultSettings = {};
      this.root = root;
    }
    if (!root) return;
    await this.ensureVaultSettings();
    if (!inPlace) {
      await this.ensureExample();
    }
    for (const v of await this.scan()) {
      if (!v.on || !v.allowed || v.error) continue;
      try {
        await this.start(v.id);
      } catch (e) {
        this.startErrors.set(v.id, `It couldn’t start: ${words(e)}`);
        this.say(`Plugin ${v.name}: couldn’t start (${words(e)})`);
      }
    }
    this.sendChanged();
  }

  // ── On, allowed, removed ──────────────────────────────────────────────────────────────────────────────────────────

  /** Switches a plugin on or off. On starts its script (guarded); a plugin that is not allowed refuses (Settings asks
   *  first, then allows and switches on). */
  async setOn(id: string, on: boolean): Promise<PluginView[]> {
    const views = await this.scan();
    const v = views.find((x) => x.id === id);
    if (!v) throw new Error('That plugin isn’t in the plugins folder.');
    if (v.error) throw new Error(`${v.name}: ${v.error}`);
    if (on && !v.allowed) throw new Error(`Allow ${v.name} first.`);
    this.startErrors.delete(id);
    if (on) {
      try {
        await this.start(id);
      } catch (e) {
        this.startErrors.set(id, `It couldn’t start: ${words(e)}`);
        this.say(`Plugin ${v.name}: couldn’t start (${words(e)})`);
      }
    } else {
      this.runtime.delete(id);
    }
    this.state[id] = { on, allowed: this.state[id]?.allowed ?? null };
    this.save();
    this.sendChanged();
    return this.scan();
  }

  /** Allows a plugin for what is in its folder now (Settings asks the person first, with what it wants). */
  async allow(id: string): Promise<PluginView[]> {
    const dir = this.dir();
    if (!dir) throw new Error('Open a vault first.');
    const views = await this.scan();
    const v = views.find((x) => x.id === id);
    if (!v) throw new Error('That plugin isn’t in the plugins folder.');
    if (v.error) throw new Error(`${v.name}: ${v.error}`);
    const manifestText = (await this.readText(path.join(dir, v.folder, PLUGIN_MANIFEST))) ?? '';
    const scriptText = (await this.readText(path.join(dir, v.folder, PLUGIN_SCRIPT))) ?? '';
    this.state[id] = { on: this.state[id]?.on ?? false, allowed: { permissions: [...v.permissions], hash: this.sha(manifestText, scriptText), at: Date.now() } };
    this.save();
    this.sendChanged();
    return this.scan();
  }

  /** Removes a plugin: stopped, forgotten, its folder moved to the Bin. */
  async remove(id: string): Promise<PluginView[]> {
    const dir = this.dir();
    const views = await this.scan();
    const v = views.find((x) => x.id === id);
    this.runtime.delete(id);
    this.startErrors.delete(id);
    delete this.state[id];
    if (dir && v) {
      try {
        await this.host.trashPath(path.join(dir, v.folder));
      } catch (e) {
        throw new Error(`“${v.name}” couldn’t be moved to Recently deleted (${words(e)})`);
      }
    }
    for (const [undoId, u] of [...this.undos]) if (u.pluginId === id) this.undos.delete(undoId);
    this.save();
    this.sendChanged();
    return this.scan();
  }

  // ── Running ───────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Starts a scanned plugin's script in the sandbox (throws in words; the caller logs and shows them). */
  private async start(id: string): Promise<void> {
    const dir = this.dir();
    if (!dir) throw new Error('Open a vault first.');
    const v = (await this.scan()).find((x) => x.id === id);
    if (!v || v.error) throw new Error(v?.error ?? 'That plugin isn’t in the plugins folder.');
    const manifestText = (await this.readText(path.join(dir, v.folder, PLUGIN_MANIFEST))) ?? '';
    const scriptText = (await this.readText(path.join(dir, v.folder, PLUGIN_SCRIPT))) ?? '';
    const parsed = parsePluginManifest(JSON.parse(manifestText) as unknown);
    if (!parsed.ok) throw new Error(parsed.error);
    const manifest = parsed.manifest;
    const hash = this.sha(manifestText, scriptText);
    if (!this.state[id]?.allowed || this.state[id].allowed!.hash !== hash) throw new Error(`Allow ${manifest.name} first.`);
    this.runtime.delete(id);
    // import() would be answered by Node itself, with an error from Ironleaf's own realm: a script that could call it
    // never runs. Only "import", then spaces, then "(" or a comment can start one (a script can't make code from words),
    // so this rarely stops anything else.
    if (/\bimport\s*[(/<-]/.test(scriptText)) throw new Error('Its script can’t load other code (it uses import).');
    await this.ensureVaultSettings();
    const box: { commands: Map<string, RuntimeCommand>; card?: Runtime['card'] } = { commands: new Map() };
    const api = this.apiFor(manifest);
    const sandbox: PluginSandbox = new PluginSandbox((method, callId, data) => this.fromPlugin(manifest, api, box, sandbox, method, callId, data));
    sandbox.runScript(scriptText, `${id}/${PLUGIN_SCRIPT}`, this.host.scriptTimeoutMs ?? 5000);
    await this.withTimeout(sandbox.invoke('activate', 'Its script needs activate(api).'), this.host.callTimeoutMs ?? 15000, 'Starting');
    this.runtime.set(id, { manifest, folder: v.folder, hash, commands: box.commands, ...(box.card ? { card: box.card } : {}) });
  }

  /** What a plugin's script asked for through its sandbox's bridge, in words and JSON: answered with '' when done, or
   *  with what went wrong (the sandbox throws those words to the script). A note read or written is answered later. */
  private fromPlugin(
    manifest: PluginManifest,
    api: PluginNotesApi,
    box: { commands: Map<string, RuntimeCommand>; card?: Runtime['card'] },
    sandbox: PluginSandbox,
    method: string,
    callId: number,
    data: string,
  ): string {
    switch (method) {
      case 'log':
        this.say(`Plugin ${manifest.name}: ${data.slice(0, 500)}`);
        return '';
      case 'toast': {
        const t = data.trim().slice(0, 300);
        if (t) this.toast({ words: t });
        return '';
      }
      case 'getSetting': {
        const key = data.trim();
        const field = manifest.settings?.find((f) => f.key === key);
        if (!field) return '';
        const saved = this.vaultSettings[manifest.id]?.[key];
        const checked = saved !== undefined ? validatePluginSettingValue(field, saved) : null;
        const value = checked?.ok ? checked.value : field.default;
        return JSON.stringify({ value });
      }
      case 'addCommand': {
        const d = parseObject(data);
        const cid = typeof d.id === 'string' ? d.id.trim() : '';
        const ctitle = typeof d.title === 'string' ? d.title.trim().slice(0, 60) : '';
        const cdesc = typeof d.description === 'string' ? d.description.trim().slice(0, 160) : '';
        if (!PLUGIN_ID.test(cid) || !ctitle) return 'A command is { id, title }.';
        if (d.handler !== true) return 'A command needs its handler.';
        if (!box.commands.has(cid) && box.commands.size >= MAX_PLUGIN_COMMANDS) {
          return `A plugin can add at most ${MAX_PLUGIN_COMMANDS} commands.`;
        }
        const manifestDesc = manifest.commands?.find((c) => c.id === cid)?.description;
        const description = cdesc || manifestDesc;
        box.commands.set(cid, {
          id: cid,
          title: ctitle,
          ...(description ? { description } : {}),
          run: async () => {
            await sandbox.invoke('command', 'That command isn’t on now.', cid);
          },
        });
        return '';
      }
      case 'setCard':
        if (data !== 'handler') return 'A card needs its handler.';
        box.card = { run: async () => parseObject(await sandbox.invoke('card', 'That card isn’t on now.')) };
        return '';
      case 'listNotes':
      case 'readNote':
      case 'writeNote': {
        const args = parseArray(data);
        void Promise.resolve()
          .then((): Promise<unknown> => (method === 'listNotes' ? api.listNotes() : method === 'readNote' ? api.readNote(args[0]) : api.writeNote(args[0], args[1])))
          .then(
            (v) => sandbox.settle(callId, true, v === undefined ? '' : JSON.stringify(v)),
            (e: unknown) => sandbox.settle(callId, false, words(e)),
          );
        return '';
      }
      default:
        return 'Plugins can’t do that.';
    }
  }

  /** The notes half of the plugin API (docs/PLUGINS.md), run here for the sandbox's api. Every method guards and
   *  answers in words. */
  private apiFor(manifest: PluginManifest): PluginNotesApi {
    const need = (p: PluginPermission): void => {
      if (!manifest.permissions.includes(p)) throw new Error(`${manifest.name} needs your permission to ${p === 'read-notes' ? 'read notes' : 'change notes'}.`);
    };
    const cleanRel = (raw: unknown): string => {
      const rel = typeof raw === 'string' ? raw.trim().replace(/\\/g, '/').replace(/^\.\//, '') : '';
      if (!rel) throw new Error('Give the note’s path.');
      if (rel.length > 500 || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel) || rel.split('/').includes('..')) throw new Error('Give a note’s path inside the vault, such as "Meetings/Site walk.md".');
      if (isPrivatePath(rel)) throw new Error('Private notes are never open to plugins.');
      if (/(^|\/)\.neuralvault(\/|$)/i.test(rel)) throw new Error('That is Ironleaf’s own folder.');
      if (!/\.md$/i.test(rel)) throw new Error('Plugins read notes (.md).');
      return rel;
    };
    return {
      listNotes: async (): Promise<string[]> => {
        need('read-notes');
        return (await this.host.listNotes()).filter((p) => !isPrivatePath(p));
      },
      readNote: async (rel: unknown): Promise<string> => {
        need('read-notes');
        return this.host.readNote(cleanRel(rel));
      },
      writeNote: async (rel: unknown, text: unknown): Promise<void> => {
        need('write-notes');
        await this.host.canWrite();
        const r = cleanRel(rel);
        if (!(await this.host.existsNote(r))) throw new Error(`There is no note “${r}”.`);
        const before = await this.host.readNote(r);
        const content = typeof text === 'string' ? text : String(text ?? '');
        if (isProjectText(before) || isProjectText(content)) throw new Error('That is a project’s file: change it on the project’s page in Ironleaf, so the change is kept in its history.');
        await this.host.writeNote(r, content);
        const undo = `pu_${randomBytes(9).toString('base64url')}`;
        this.undos.set(undo, { pluginId: manifest.id, pluginName: manifest.name, path: r, before, after: content });
        while (this.undos.size > 50) this.undos.delete(this.undos.keys().next().value as string);
        this.toast({ words: `${manifest.name} changed ${titleOf(r)}.`, undo });
      },
    };
  }

  /** A plugin's palette command run (guarded: a crash is logged and answered in words, never thrown out). */
  async runCommand(pluginId: string, commandId: string): Promise<{ ok: boolean; words: string }> {
    const r = this.runtime.get(pluginId);
    const cmd = r?.commands.get(commandId);
    if (!r || !cmd) return { ok: false, words: 'That command isn’t on now.' };
    try {
      await this.withTimeout(Promise.resolve().then(() => cmd.run()), this.host.callTimeoutMs ?? 15000, 'That command');
      return { ok: true, words: '' };
    } catch (e) {
      this.say(`Plugin ${r.manifest.name}: couldn’t run its command (${words(e)})`);
      return { ok: false, words: `${r.manifest.name} couldn’t run.` };
    }
  }

  /** Every switched-on plugin's Home/Today card now (a crashed card arrives failed, so Home says so). */
  async cards(): Promise<PluginCardView[]> {
    const out: PluginCardView[] = [];
    for (const [id, r] of [...this.runtime]) {
      if (!r.card) continue;
      const fallbackTitle = r.manifest.card?.title ?? r.manifest.name;
      try {
        const c = await this.withTimeout(Promise.resolve().then(() => r.card!.run()), this.host.callTimeoutMs ?? 15000, 'That card');
        const rawLines = Array.isArray(c?.lines)
          ? [...(c.lines as unknown[])].map((l) => sanitizePluginText(l, 200)).filter(Boolean).slice(0, 6)
          : [];
        if (Array.isArray(c?.rows)) {
          const block = sanitizePluginCardBlock(c, fallbackTitle);
          const lines = rawLines.length > 0
            ? rawLines
            : block.rows.slice(0, 6).map((row) => (row.value ? `${row.label}: ${row.value}` : row.label));
          out.push({
            pluginId: id,
            pluginName: r.manifest.name,
            cardId: r.manifest.card?.id ?? 'card',
            title: block.title,
            ...(block.subtitle ? { subtitle: block.subtitle } : {}),
            lines,
            rows: block.rows,
            failed: false,
          });
        } else {
          const cleanTitle = sanitizePluginText(c?.title, 60) || fallbackTitle;
          const cleanSubtitle = sanitizePluginText(c?.subtitle, 160);
          out.push({
            pluginId: id,
            pluginName: r.manifest.name,
            cardId: r.manifest.card?.id ?? 'card',
            title: cleanTitle,
            ...(cleanSubtitle ? { subtitle: cleanSubtitle } : {}),
            lines: rawLines,
            failed: false,
          });
        }
      } catch (e) {
        this.say(`Plugin ${r.manifest.name}: couldn’t draw its card (${words(e)})`);
        out.push({ pluginId: id, pluginName: r.manifest.name, cardId: r.manifest.card?.id ?? 'card', title: fallbackTitle, lines: [], failed: true });
      }
    }
    return out;
  }

  /** Every switched-on plugin's palette commands now. */
  commands(): PluginCommandView[] {
    const out: PluginCommandView[] = [];
    for (const [id, r] of this.runtime) {
      for (const cmd of r.commands.values()) {
        out.push({
          pluginId: id,
          pluginName: r.manifest.name,
          commandId: cmd.id,
          title: cmd.title,
          ...(cmd.description ? { description: cmd.description } : {}),
        });
      }
    }
    return out;
  }

  /** A plugin's write taken back (from its toast's Undo): only while the note still reads as the plugin left it. */
  async undo(id: unknown): Promise<string> {
    const u = typeof id === 'string' ? this.undos.get(id) : undefined;
    if (!u) return 'There is nothing to undo.';
    this.undos.delete(id as string);
    const now = await this.host.readNote(u.path).catch(() => null);
    if (now === null) return 'That note is gone, so there is nothing to undo.';
    if (now !== u.after) return 'That note changed since, so Undo left it alone.';
    await this.host.writeNote(u.path, u.before);
    return `Undid ${u.pluginName}’s change to ${titleOf(u.path)}.`;
  }
}

/** A script that would not start, in words (a timeout says what took too long). */
function startWords(e: unknown): string {
  const m = words(e);
  return /timed out/i.test(m) ? 'Its script took too long to start.' : m;
}

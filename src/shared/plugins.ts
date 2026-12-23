// Plugins, a first small door (8.9, 31 Oct 2026) and Plugin API v2: a plugins folder in the vault's own settings
// folder (.neuralvault/plugins/); a plugin is a folder with a manifest (plugin.json: its id, name, what it wants,
// commands, settings schema) and one script (plugin.js) that can add palette commands, read typed per-vault settings,
// and return plain or structured declarative Home/Today cards through a small documented API (read notes, write notes
// with Undo, show a toast). Off until the person switches each one on; each asked for when first loaded, with what it
// wants; never reaching Secrets or Private notes; a crash in a plugin never taking the app down (guarded, logged in
// src/main/plugins.ts). This file is pure: names, manifest parsing, settings schema validation, and card sanitization.

import { isPrivatePath } from './private';

/** The plugins folder's name inside the vault's settings folder (.neuralvault/plugins/). */
export const PLUGINS_DIR = 'plugins';
export const PLUGIN_MANIFEST = 'plugin.json';
export const PLUGIN_SCRIPT = 'plugin.js';
/** Per-vault plugin settings file inside .neuralvault/. */
export const PLUGIN_SETTINGS_FILE = 'plugin-settings.json';

export const MAX_PLUGIN_COMMANDS = 10;
export const MAX_PLUGIN_SETTINGS = 32;
export const MAX_PLUGIN_CARD_ROWS = 24;

/** What a plugin can want: reading notes, changing notes. Secrets and Private notes are never on offer. */
export type PluginPermission = 'read-notes' | 'write-notes';
export const PLUGIN_PERMISSIONS: PluginPermission[] = ['read-notes', 'write-notes'];

/** A plugin, command or card id: lowercase, numbers and dashes, 2 to 64. */
export const PLUGIN_ID = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/** A typed setting key: alphanumeric plus dot, dash, underscore, 1 to 64 chars. */
export const PLUGIN_SETTING_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface PluginManifestCommand {
  id: string;
  title: string;
}

/** Plugin API v2 command declaration (up to 10 per plugin). */
export interface PluginCommandManifest {
  id: string;
  name: string;
  description?: string;
}

export type PluginSettingKind = 'text' | 'toggle' | 'number' | 'select';
export type PluginSettingValue = string | boolean | number;

/** Plugin API v2 typed setting field schema. */
export interface PluginSettingField {
  key: string;
  label: string;
  kind: PluginSettingKind;
  default: PluginSettingValue;
  options?: string[];
  hint?: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  permissions: PluginPermission[];
  apiVersion?: 1 | 2;
  /** Plugin API v1 single command (kept fully compatible). */
  command?: PluginManifestCommand;
  /** Plugin API v2 multiple commands (up to 10). */
  commands?: PluginCommandManifest[];
  card?: PluginManifestCommand;
  /** Plugin API v2 typed settings schema. */
  settings?: PluginSettingField[];
}

/** A sanitized declarative row inside a Plugin API v2 Home/Today card block. */
export interface PluginCardRow {
  label: string;
  value?: string;
  /** Strictly validated vault-relative .md note path (never traversal, URL, or Private note). */
  path?: string;
  badge?: string;
}

/** A sanitized declarative card block returned by a Plugin API v2 card handler. */
export interface PluginCardBlock {
  title: string;
  subtitle?: string;
  rows: PluginCardRow[];
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Parses one setting field from a plugin manifest. */
function parseSettingField(raw: unknown, index: number): PluginSettingField {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Its manifest’s setting #${index + 1} must be an object.`);
  }
  const o = raw as Record<string, unknown>;
  const key = str(o.key, 64);
  if (!PLUGIN_SETTING_KEY.test(key) || FORBIDDEN_KEYS.has(key)) {
    throw new Error(`Its manifest’s setting #${index + 1} needs a valid key (letters, numbers, dashes or underscores).`);
  }
  const label = str(o.label, 80);
  if (!label) {
    throw new Error(`Its manifest’s setting “${key}” needs a label.`);
  }
  const kind = o.kind;
  if (kind !== 'text' && kind !== 'toggle' && kind !== 'number' && kind !== 'select') {
    throw new Error(`Its manifest’s setting “${key}” has an unknown kind (use text, toggle, number or select).`);
  }
  const hint = str(o.hint, 200);
  let options: string[] | undefined;
  if (kind === 'select') {
    if (!Array.isArray(o.options)) {
      throw new Error(`Its manifest’s select setting “${key}” needs an options list.`);
    }
    const cleanOpts: string[] = [];
    for (const item of o.options.slice(0, 40)) {
      const opt = str(item, 80);
      if (opt && !cleanOpts.includes(opt)) cleanOpts.push(opt);
    }
    if (cleanOpts.length === 0) {
      throw new Error(`Its manifest’s select setting “${key}” needs at least one option.`);
    }
    options = cleanOpts;
  }
  const def = o.default;
  if (kind === 'text') {
    if (typeof def !== 'string') throw new Error(`Its manifest’s text setting “${key}” needs a string default.`);
  } else if (kind === 'toggle') {
    if (typeof def !== 'boolean') throw new Error(`Its manifest’s toggle setting “${key}” needs a boolean default.`);
  } else if (kind === 'number') {
    if (typeof def !== 'number' || !Number.isFinite(def)) {
      throw new Error(`Its manifest’s number setting “${key}” needs a finite numeric default.`);
    }
  } else if (kind === 'select') {
    if (typeof def !== 'string' || !options!.includes(def)) {
      throw new Error(`Its manifest’s select setting “${key}” default must match one of its options.`);
    }
  }
  return {
    key,
    label,
    kind,
    default: kind === 'text' ? (def as string).slice(0, 1000) : (def as PluginSettingValue),
    ...(options ? { options } : {}),
    ...(hint ? { hint } : {}),
  };
}

/** A manifest read (plugin.json's whole text parsed before it arrives here). */
export function parsePluginManifest(raw: unknown): { ok: true; manifest: PluginManifest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Its manifest (plugin.json) could not be read.' };
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 64);
  if (!PLUGIN_ID.test(id)) return { ok: false, error: 'Its manifest needs an id: lowercase, numbers and dashes (such as "word-count").' };
  const name = str(r.name, 60);
  if (!name) return { ok: false, error: 'Its manifest needs a name.' };
  const version = str(r.version, 24) || '1.0.0';
  const description = str(r.description, 200);
  if (!description) return { ok: false, error: 'Its manifest needs a one-line description.' };
  if (r.permissions !== undefined && !Array.isArray(r.permissions)) return { ok: false, error: 'Its manifest’s permissions are a list (such as ["read-notes"]).' };
  const permissions: PluginPermission[] = [];
  for (const p of (Array.isArray(r.permissions) ? r.permissions : []).slice(0, 8)) {
    if (typeof p !== 'string' || !(PLUGIN_PERMISSIONS as string[]).includes(p)) return { ok: false, error: `Its manifest wants “${String(p).slice(0, 40)}”, which plugins cannot have (read-notes and write-notes are all there is).` };
    if (!permissions.includes(p as PluginPermission)) permissions.push(p as PluginPermission);
  }
  let apiVersion: 1 | 2 | undefined;
  if (r.apiVersion !== undefined) {
    if (r.apiVersion !== 1 && r.apiVersion !== 2) {
      return { ok: false, error: 'Its manifest’s apiVersion must be 1 or 2.' };
    }
    apiVersion = r.apiVersion;
  }
  const part = (v: unknown, what: string): PluginManifestCommand | undefined => {
    if (v === undefined) return undefined;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`Its manifest’s ${what} is { id, title }.`);
    const o = v as Record<string, unknown>;
    const pid = str(o.id, 64);
    const title = str(o.title, 60);
    if (!PLUGIN_ID.test(pid) || !title) throw new Error(`Its manifest’s ${what} needs an id and a title.`);
    return { id: pid, title };
  };
  try {
    const command = part(r.command, 'command');
    const card = part(r.card, 'card');

    // Plugin API v2: multiple commands (up to 10)
    let commands: PluginCommandManifest[] | undefined;
    if (r.commands !== undefined) {
      if (!Array.isArray(r.commands)) {
        throw new Error('Its manifest’s commands must be a list of { id, name }.');
      }
      if (r.commands.length > MAX_PLUGIN_COMMANDS) {
        throw new Error(`Its manifest can declare at most ${MAX_PLUGIN_COMMANDS} commands.`);
      }
      const seenCmd = new Set<string>();
      if (command) seenCmd.add(command.id);
      commands = [];
      for (const item of r.commands) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new Error('Each item in commands must be { id, name }.');
        }
        const o = item as Record<string, unknown>;
        const cid = str(o.id, 64);
        const cname = str(o.name ?? o.title, 60);
        const cdesc = str(o.description, 160);
        if (!PLUGIN_ID.test(cid) || !cname) {
          throw new Error('Each command in commands needs a valid id and name.');
        }
        if (seenCmd.has(cid)) {
          throw new Error(`Duplicate command id “${cid}” in manifest.`);
        }
        seenCmd.add(cid);
        commands.push({ id: cid, name: cname, ...(cdesc ? { description: cdesc } : {}) });
      }
    }

    // Plugin API v2: typed settings schema
    let settings: PluginSettingField[] | undefined;
    if (r.settings !== undefined) {
      if (!Array.isArray(r.settings)) {
        throw new Error('Its manifest’s settings must be a list of setting fields.');
      }
      if (r.settings.length > MAX_PLUGIN_SETTINGS) {
        throw new Error(`Its manifest can declare at most ${MAX_PLUGIN_SETTINGS} settings.`);
      }
      const seenKeys = new Set<string>();
      settings = [];
      for (let i = 0; i < r.settings.length; i++) {
        const field = parseSettingField(r.settings[i], i);
        if (seenKeys.has(field.key)) {
          throw new Error(`Duplicate setting key “${field.key}” in manifest.`);
        }
        seenKeys.add(field.key);
        settings.push(field);
      }
    }

    return {
      ok: true,
      manifest: {
        id,
        name,
        version,
        description,
        permissions,
        ...(apiVersion !== undefined ? { apiVersion } : {}),
        ...(command ? { command } : {}),
        ...(commands ? { commands } : {}),
        ...(card ? { card } : {}),
        ...(settings ? { settings } : {}),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Returns all commands declared in a manifest (v1 single `command` + v2 `commands`). */
export function manifestCommands(manifest: PluginManifest): PluginCommandManifest[] {
  const out: PluginCommandManifest[] = [];
  const seen = new Set<string>();
  if (manifest.command) {
    seen.add(manifest.command.id);
    out.push({ id: manifest.command.id, name: manifest.command.title });
  }
  for (const c of manifest.commands ?? []) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      out.push(c);
    }
  }
  return out;
}

/** Default settings map derived from a plugin's settings schema. */
export function defaultPluginSettings(schema: readonly PluginSettingField[] | undefined): Record<string, PluginSettingValue> {
  const out: Record<string, PluginSettingValue> = {};
  for (const f of schema ?? []) {
    out[f.key] = f.default;
  }
  return out;
}

/** Validates a single setting value against its declared schema field. */
export function validatePluginSettingValue(
  field: PluginSettingField,
  value: unknown,
): { ok: true; value: PluginSettingValue } | { ok: false; error: string } {
  if (field.kind === 'text') {
    if (typeof value !== 'string') return { ok: false, error: `Setting “${field.key}” must be text.` };
    return { ok: true, value: value.slice(0, 2000) };
  }
  if (field.kind === 'toggle') {
    if (typeof value !== 'boolean') return { ok: false, error: `Setting “${field.key}” must be true or false.` };
    return { ok: true, value };
  }
  if (field.kind === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, error: `Setting “${field.key}” must be a finite number.` };
    }
    return { ok: true, value };
  }
  if (field.kind === 'select') {
    if (typeof value !== 'string' || !(field.options ?? []).includes(value)) {
      return { ok: false, error: `Setting “${field.key}” must be one of its allowed options.` };
    }
    return { ok: true, value };
  }
  return { ok: false, error: `Unknown setting kind for “${field.key}”.` };
}

/** Validates an input settings patch/map against a plugin's schema and merges with defaults/existing values. */
export function validatePluginSettings(
  schema: readonly PluginSettingField[] | undefined,
  input: unknown,
  existing?: Record<string, PluginSettingValue>,
): { ok: true; values: Record<string, PluginSettingValue> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Plugin settings must be an object.' };
  }
  const fields = schema ?? [];
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const next: Record<string, PluginSettingValue> = defaultPluginSettings(fields);

  // Carry over valid existing values first
  if (existing && typeof existing === 'object') {
    for (const f of fields) {
      if (Object.prototype.hasOwnProperty.call(existing, f.key)) {
        const checked = validatePluginSettingValue(f, existing[f.key]);
        if (checked.ok) next[f.key] = checked.value;
      }
    }
  }

  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) {
      return { ok: false, error: `Setting key “${k}” is not allowed.` };
    }
    const field = byKey.get(k);
    if (!field) {
      return { ok: false, error: `Unknown setting “${k}”.` };
    }
    const checked = validatePluginSettingValue(field, v);
    if (!checked.ok) return checked;
    next[k] = checked.value;
  }

  return { ok: true, values: next };
}

/** Strips HTML/script/style tags, dangerous schemes, and control characters to return safe plain text. */
export function sanitizePluginText(raw: unknown, max = 200): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    // Drop script and style blocks including inner payload
    .replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*$/gi, '')
    // Drop all remaining HTML tags and unclosed tag fragments
    .replace(/<[^>]*>/g, '')
    .replace(/<[^>]*$/g, '')
    // Strip dangerous URI schemes if embedded in plain text
    .replace(/\b(?:javascript|vbscript|data)\s*:/gi, '')
    // Strip ASCII control characters
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, max);
}

/** Validates and normalizes a vault-relative .md note path for declarative card rows (never traversal or private). */
export function sanitizeCardNotePath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const rel = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!rel || rel.length > 500) return undefined;
  if (/[\x00-\x1f\x7f<>"'`]/.test(rel)) return undefined;
  if (rel.startsWith('/') || rel.startsWith('~') || /^[a-zA-Z]:/.test(rel)) return undefined;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rel)) return undefined;
  if (/%2e|%2f|%5c/i.test(rel)) return undefined;
  const segments = rel.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) return undefined;
  if (isPrivatePath(rel)) return undefined;
  if (/(^|\/)\.neuralvault(\/|$)/i.test(rel)) return undefined;
  if (!/\.md$/i.test(rel)) return undefined;
  return rel;
}

/** Strictly sanitizes a declarative Plugin API v2 card block (plain text + safe vault-relative note paths only). */
export function sanitizePluginCardBlock(raw: unknown, fallbackTitle: string): PluginCardBlock {
  const safeFallback = sanitizePluginText(fallbackTitle, 60) || 'Plugin card';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { title: safeFallback, rows: [] };
  }
  const obj = raw as Record<string, unknown>;
  const title = sanitizePluginText(obj.title, 60) || safeFallback;
  const subtitle = sanitizePluginText(obj.subtitle, 160);
  const rows: PluginCardRow[] = [];
  if (Array.isArray(obj.rows)) {
    for (const item of obj.rows) {
      if (rows.length >= MAX_PLUGIN_CARD_ROWS) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const r = item as Record<string, unknown>;
      const label = sanitizePluginText(r.label, 120);
      if (!label) continue;
      const value = sanitizePluginText(r.value, 120);
      const badge = sanitizePluginText(r.badge, 40);
      const notePath = sanitizeCardNotePath(r.path);
      rows.push({
        label,
        ...(value ? { value } : {}),
        ...(notePath ? { path: notePath } : {}),
        ...(badge ? { badge } : {}),
      });
    }
  }
  return {
    title,
    ...(subtitle ? { subtitle } : {}),
    rows,
  };
}

/** What the person reads when a plugin is asked for: what each permission means, in one line. */
export function pluginPermissionWords(p: PluginPermission): string {
  return p === 'read-notes' ? 'Read your notes (never Private notes or Secrets)' : 'Change your notes (every change with Undo)';
}

/** A plugin as Settings lists it. */
export interface PluginView {
  /** Its folder's name in the plugins folder. */
  folder: string;
  id: string;
  name: string;
  version: string;
  description: string;
  permissions: PluginPermission[];
  /** Switched on in Settings. */
  on: boolean;
  /** Allowed by the person for what is in its folder now (a changed plugin asks again). */
  allowed: boolean;
  /** What it adds once on (from its manifest). */
  hasCommand: boolean;
  hasCard: boolean;
  /** Plugin API v2 declared commands & settings schema (when present). */
  commands?: PluginCommandManifest[];
  settingsSchema?: PluginSettingField[];
  apiVersion?: 1 | 2;
  /** Why it cannot run (a broken manifest, a missing script, another plugin with its id). */
  error?: string;
}

/** A plugin's Home/Today card: classic plain lines and/or v2 structured declarative rows. */
export interface PluginCardView {
  pluginId: string;
  pluginName: string;
  cardId: string;
  title: string;
  subtitle?: string;
  lines: string[];
  rows?: PluginCardRow[];
  /** Its card handler crashed: Home says the card could not load. */
  failed: boolean;
}

/** A plugin's palette command. */
export interface PluginCommandView {
  pluginId: string;
  pluginName: string;
  commandId: string;
  title: string;
  description?: string;
}

/** Something a plugin wants said: a toast, with Undo while it is a write just made. */
export interface PluginToast {
  words: string;
  undo?: string;
}

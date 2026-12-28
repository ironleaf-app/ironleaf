// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular Main IPC registrar for:
//   - 1-Click Zero-Loss Workspace Migrators (`migrate-apps:pick-source`, `migrate-apps:preview`, `migrate-apps:run`)
//   - Curated 1-Click Offline Plugin Gallery (`gallery:list`, `gallery:install`, `gallery:uninstall`)

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import {
  PLUGIN_MANIFEST,
  PLUGIN_SCRIPT,
  parsePluginManifest,
  type PluginView,
} from '../../shared/plugins';
import {
  PLUGIN_GALLERY,
  findGalleryPlugin,
  type GalleryPluginStatus,
} from '../../shared/plugin-gallery';
import type { MigratorKind } from '../../shared/migrate-apps';
import { previewAppMigration, runAppMigration } from '../migrate-apps';
import type { PluginManager } from '../plugins';
import { writeFileAtomic } from '../save-guard';

export type MigrateGalleryIpcHandle = (channel: string, fn: (...args: unknown[]) => unknown) => void;

export interface MigrateGalleryIpcDeps {
  vaultRoot: () => string | null;
  plugins: PluginManager;
  canEdit?: () => boolean;
  /** Opens the OS file/folder dialog for the chosen migrator source. */
  pickSource?: (kind: MigratorKind, mode: 'file' | 'folder') => Promise<string | null>;
  /** Optional notification hook after files land in the vault (e.g. trigger index refresh). */
  onVaultChanged?: (paths: string[]) => void;
}

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function parseMigratorKind(raw: unknown): MigratorKind {
  if (raw === 'notion' || raw === 'onenote' || raw === 'markdown-vault') return raw;
  throw new Error('Choose Notion, OneNote, or Markdown vault.');
}

function requireEditable(canEdit?: () => boolean): void {
  if (canEdit && !canEdit()) {
    throw new Error('This vault is currently read-only.');
  }
}

/** Lists all curated gallery plugins merged with their current installed/enabled state in the active vault. */
export async function listGalleryPlugins(plugins: PluginManager): Promise<GalleryPluginStatus[]> {
  const installedList = await plugins.list().catch(() => [] as PluginView[]);
  const byId = new Map(installedList.map((p) => [p.id, p]));
  return PLUGIN_GALLERY.map((entry) => {
    const live = byId.get(entry.id);
    return {
      id: entry.id,
      name: entry.name,
      version: entry.version,
      category: entry.category,
      summary: entry.summary,
      highlights: entry.highlights,
      author: entry.author,
      offline: entry.offline,
      permissions: entry.manifest.permissions,
      installed: Boolean(live && !live.error),
      enabled: Boolean(live && live.on && !live.error),
      ...(live?.version ? { installedVersion: live.version } : {}),
    };
  });
}

/**
 * Installs a curated first-party plugin into `.neuralvault/plugins/<id>/` using Ironleaf's
 * Plugin API v2 files (`plugin.json` + `plugin.js`), reloads via `PluginManager`, and
 * optionally enables it immediately for 1-click setup.
 */
export async function installGalleryPlugin(
  plugins: PluginManager,
  id: string,
  opts: { canEdit?: () => boolean; autoEnable?: boolean } = {},
): Promise<{ ok: true; plugin: GalleryPluginStatus; plugins: PluginView[] }> {
  requireEditable(opts.canEdit);
  const entry = findGalleryPlugin(id);
  if (!entry) throw new Error('That plugin is not in the curated gallery.');

  const dir = plugins.dir();
  if (!dir) throw new Error('Open a vault first.');

  // Validate manifest against Plugin API v2 parser before writing to disk.
  const checked = parsePluginManifest(entry.manifest);
  if (!checked.ok) throw new Error(`Plugin manifest is invalid: ${checked.error}`);

  const pluginFolder = path.join(dir, entry.id);
  const resolvedBase = path.resolve(dir);
  const resolvedFolder = path.resolve(pluginFolder);
  if (!resolvedFolder.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid plugin install folder.');
  }

  await fsp.mkdir(resolvedFolder, { recursive: true });
  await writeFileAtomic(
    path.join(resolvedFolder, PLUGIN_MANIFEST),
    `${JSON.stringify(entry.manifest, null, 2)}\n`,
  );
  await writeFileAtomic(path.join(resolvedFolder, PLUGIN_SCRIPT), entry.script);

  let views = await plugins.scan();
  if (opts.autoEnable !== false) {
    await plugins.allow(entry.id);
    views = await plugins.setOn(entry.id, true);
  }

  const statuses = await listGalleryPlugins(plugins);
  const status = statuses.find((s) => s.id === entry.id)!;
  return { ok: true, plugin: status, plugins: views };
}

/** Uninstalls a curated plugin cleanly via `PluginManager.remove(id)` (stops runtime & moves folder to Bin). */
export async function uninstallGalleryPlugin(
  plugins: PluginManager,
  id: string,
  opts: { canEdit?: () => boolean } = {},
): Promise<{ ok: true; plugins: PluginView[] }> {
  requireEditable(opts.canEdit);
  if (!findGalleryPlugin(id)) throw new Error('That plugin is not in the curated gallery.');
  const views = await plugins.remove(id);
  return { ok: true, plugins: views };
}

export function registerMigrateGalleryIpc(
  handle: MigrateGalleryIpcHandle,
  deps: MigrateGalleryIpcDeps,
): void {
  const requireRoot = (): string => {
    const root = deps.vaultRoot();
    if (!root) throw new Error('Open a vault first.');
    return root;
  };

  handle('migrate-apps:pick-source', async (kindRaw: unknown, modeRaw: unknown) => {
    const kind = parseMigratorKind(kindRaw);
    const mode = modeRaw === 'file' ? 'file' : 'folder';
    if (!deps.pickSource) return null;
    return deps.pickSource(kind, mode);
  });

  handle('migrate-apps:preview', async (raw: unknown) => {
    const root = requireRoot();
    const o = asObj(raw);
    const kind = parseMigratorKind(o.kind);
    const sourcePath = typeof o.sourcePath === 'string' ? o.sourcePath.trim() : '';
    const targetFolder = typeof o.targetFolder === 'string' ? o.targetFolder.trim() : undefined;
    return previewAppMigration({ kind, sourcePath, vaultRoot: root, targetFolder });
  });

  handle('migrate-apps:run', async (raw: unknown) => {
    requireEditable(deps.canEdit);
    const root = requireRoot();
    const o = asObj(raw);
    const kind = parseMigratorKind(o.kind);
    const sourcePath = typeof o.sourcePath === 'string' ? o.sourcePath.trim() : '';
    const targetFolder = typeof o.targetFolder === 'string' ? o.targetFolder.trim() : undefined;
    const result = await runAppMigration({ kind, sourcePath, vaultRoot: root, targetFolder });
    if (result.importedPaths.length > 0) {
      deps.onVaultChanged?.(result.importedPaths);
    }
    return result;
  });

  handle('gallery:list', async () => listGalleryPlugins(deps.plugins));

  handle('gallery:install', async (idRaw: unknown) => {
    const id = typeof idRaw === 'string' ? idRaw.trim() : '';
    return installGalleryPlugin(deps.plugins, id, { canEdit: deps.canEdit, autoEnable: true });
  });

  handle('gallery:uninstall', async (idRaw: unknown) => {
    const id = typeof idRaw === 'string' ? idRaw.trim() : '';
    return uninstallGalleryPlugin(deps.plugins, id, { canEdit: deps.canEdit });
  });
}

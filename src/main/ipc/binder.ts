// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads and writes `<folder>/.section.json`: a section's colour, place and order of pages, and whether a folder is a
// notebook. Never outside the notes' own folder.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import {
  normalizeSectionFolder,
  parseSectionMeta,
  sectionMetaPathFor,
  serializeSectionMeta,
  type BinderSectionMeta,
} from '../../shared/binder';
import { writeFileAtomic } from '../save-guard';

export type BinderIpcHandle = (channel: string, fn: (...args: unknown[]) => unknown) => void;

export interface BinderIpcDeps {
  vaultRoot: () => string | null;
  canEdit?: () => boolean;
}

function insideRoot(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Resolves `<vaultRoot>/<sectionFolder>/.section.json` safely, rejecting traversal or private folders. */
export function resolveSectionMetaAbs(vaultRoot: string, sectionFolder: string): string {
  const relMeta = sectionMetaPathFor(sectionFolder);
  const absRoot = path.resolve(vaultRoot);
  const abs = path.resolve(absRoot, relMeta);
  if (!insideRoot(absRoot, abs)) {
    throw new Error('Section metadata path escapes the vault.');
  }
  return abs;
}

async function assertRealParentInside(vaultRoot: string, absTarget: string): Promise<void> {
  const realRoot = await fsp.realpath(vaultRoot);
  let cursor = path.dirname(absTarget);
  for (;;) {
    const real = await fsp.realpath(cursor).catch((err: NodeJS.ErrnoException) => {
      if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return null;
      throw err;
    });
    if (real !== null) {
      if (real !== realRoot && !insideRoot(realRoot, real)) {
        throw new Error('Section folder points outside the vault.');
      }
      return;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) return;
    cursor = parent;
  }
}

/** Reads `<sectionFolder>/.section.json`, returning null if missing or unreadable. */
export async function readSectionMetaFile(
  vaultRoot: string,
  sectionFolder: string,
): Promise<BinderSectionMeta | null> {
  const abs = resolveSectionMetaAbs(vaultRoot, sectionFolder);
  try {
    // Every folder is asked when Ironleaf opens and few have one: whether it is really inside is only looked up for those.
    const raw = await fsp.readFile(abs, 'utf8');
    await assertRealParentInside(vaultRoot, abs);
    return parseSectionMeta(raw);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw err;
  }
}

/** Merges and atomically writes `<sectionFolder>/.section.json` (works on empty sections too). */
export async function writeSectionMetaFile(
  vaultRoot: string,
  sectionFolder: string,
  patch: Partial<BinderSectionMeta>,
): Promise<BinderSectionMeta> {
  const abs = resolveSectionMetaAbs(vaultRoot, sectionFolder);
  await assertRealParentInside(vaultRoot, abs);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await assertRealParentInside(vaultRoot, abs);

  const existing = (await readSectionMetaFile(vaultRoot, sectionFolder).catch(() => null)) ?? { version: 1 as const };
  const merged: Partial<BinderSectionMeta> = {
    version: 1,
    ...(existing.color ? { color: existing.color } : {}),
    ...(existing.order ? { order: existing.order } : {}),
    ...(existing.sectionOrder !== undefined ? { sectionOrder: existing.sectionOrder } : {}),
    ...(existing.notebook !== undefined ? { notebook: existing.notebook } : {}),
    ...patch,
  };
  const serialized = serializeSectionMeta(merged);
  await writeFileAtomic(abs, serialized);
  return parseSectionMeta(serialized) ?? { version: 1 };
}

/** Reads `.section.json` for a batch of section folders, skipping folders without metadata. */
export async function listSectionMetaFiles(
  vaultRoot: string,
  sectionFolders: readonly string[],
): Promise<Record<string, BinderSectionMeta>> {
  const unique = new Set<string>();
  for (const raw of sectionFolders) {
    try {
      unique.add(normalizeSectionFolder(raw));
    } catch {
      // Skip invalid or private folders quietly.
    }
  }
  const out: Record<string, BinderSectionMeta> = {};
  await Promise.all(
    [...unique].map(async (folder) => {
      const meta = await readSectionMetaFile(vaultRoot, folder).catch(() => null);
      if (meta) out[folder] = meta;
    }),
  );
  return out;
}

export function registerBinderIpc(handle: BinderIpcHandle, deps: BinderIpcDeps): void {
  const requireRoot = (): string => {
    const root = deps.vaultRoot();
    if (!root) throw new Error('Open a notes folder first.');
    return root;
  };

  handle('binder:readSectionMeta', async (sectionFolder: unknown) => {
    const root = requireRoot();
    const folder = typeof sectionFolder === 'string' ? sectionFolder : '';
    return readSectionMetaFile(root, folder);
  });

  handle('binder:listSectionMeta', async (sectionFolders: unknown) => {
    const root = requireRoot();
    const list = Array.isArray(sectionFolders)
      ? sectionFolders.filter((f): f is string => typeof f === 'string')
      : [];
    return listSectionMetaFiles(root, list);
  });

  handle('binder:writeSectionMeta', async (sectionFolder: unknown, patch: unknown) => {
    if (deps.canEdit && !deps.canEdit()) {
      throw new Error('This space is read-only on this PC.');
    }
    const root = requireRoot();
    const folder = typeof sectionFolder === 'string' ? sectionFolder : '';
    const nextPatch =
      patch && typeof patch === 'object' && !Array.isArray(patch)
        ? (patch as Partial<BinderSectionMeta>)
        : {};
    return writeSectionMetaFile(root, folder, nextPatch);
  });
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Main-process 1-click zero-loss workspace migrators:
//   1. Notion (.zip double-zipped exports OR extracted folder): UUID stripping, CSV database -> Markdown
//      with frontmatter & linked subpages, percent-encoded relative link/image rewriting, SHA-256 deduplication.
//   2. OneNote (.mht / .mhtml / .html OR exported notebook/section folder): MHTML MIME decoding,
//      base64/quoted-printable image extraction into Attachments/, HTML -> Markdown, Binder `.section.json` tabs.
//   3. Markdown vault folder: preserves folders, wikilinks, attachments, and deduplicates cleanly on re-run.

import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { BINDER_COLORS, type BinderColorToken } from '../shared/binder';
import {
  dedupeTargetPath,
  encodeMarkdownRelPath,
  notionCsvToMarkdown,
  oneNoteHtmlToMarkdown,
  parseMhtmlArchive,
  posixRelativePath,
  rewriteNotionLinks,
  safeDecodeUri,
  sanitizeSegment,
  stripNotionId,
  stripNotionPath,
  type MigrateDryRunReport,
  type MigrateImportResult,
  type MigratePreviewSection,
  type MigratorKind,
} from '../shared/migrate-apps';
import { isPrivatePath } from '../shared/private';
import { writeSectionMetaFile } from './ipc/binder';
import { writeFileAtomic } from './save-guard';

const MAX_FILES = 20_000;
const MAX_SINGLE_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_DEPTH = 3;

interface SourceEntry {
  /** Normalized POSIX path inside the source archive or folder. */
  rel: string;
  readBytes: () => Promise<Uint8Array>;
}

interface PlannedWrite {
  /** Vault-relative destination path (inside targetFolder). */
  relPath: string;
  kind: 'note' | 'database' | 'attachment';
  content: string | Uint8Array;
}

interface MigrationPlan {
  report: MigrateDryRunReport;
  writes: PlannedWrite[];
  sections: { folder: string; color: BinderColorToken; order: string[]; sectionOrder: number }[];
}

function sha256Of(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function insideRoot(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isIgnoredEntry(rel: string): boolean {
  const parts = rel.split('/');
  return parts.some((p) => !p || p === '__MACOSX' || p === '.DS_Store' || p === 'Thumbs.db' || p === '.git' || p === '.neuralvault');
}

function normalizeTargetFolder(raw: string | undefined, fallback: string): string {
  const base = (raw ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const chosen = base || fallback;
  const segs = chosen
    .split('/')
    .map((s) => sanitizeSegment(s, ''))
    .filter((s) => s && !s.startsWith('.'));
  const rel = segs.join('/') || fallback;
  if (isPrivatePath(rel)) throw new Error('Imports cannot target Private folders.');
  return rel;
}

function assertSafeArchiveEntry(rawName: string): string | null {
  const norm = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('\0') || /^[a-zA-Z]:/.test(norm)) return null;
  const parts = norm.split('/').filter(Boolean);
  if (parts.some((p) => p === '.' || p === '..')) return null;
  const joined = parts.join('/');
  return isIgnoredEntry(joined) ? null : joined;
}

async function readFolderEntries(folderAbs: string, baseRel = '', out: SourceEntry[] = []): Promise<SourceEntry[]> {
  const dirents = await fsp.readdir(folderAbs, { withFileTypes: true });
  dirents.sort((a, b) => a.name.localeCompare(b.name));
  for (const d of dirents) {
    if (out.length >= MAX_FILES) break;
    const rel = baseRel ? `${baseRel}/${d.name}` : d.name;
    if (isIgnoredEntry(rel)) continue;
    const abs = path.join(folderAbs, d.name);
    if (d.isSymbolicLink()) continue;
    if (d.isDirectory()) {
      await readFolderEntries(abs, rel, out);
    } else if (d.isFile()) {
      out.push({
        rel,
        readBytes: async () => new Uint8Array(await fsp.readFile(abs)),
      });
    }
  }
  return out;
}

/** Loads a Notion `.zip` export, transparently unwrapping nested Notion inner `.zip` archives. */
async function readZipEntries(
  zipBytes: Uint8Array,
  prefix = '',
  depth = 0,
  out: SourceEntry[] = [],
  warnings: string[] = [],
): Promise<SourceEntry[]> {
  if (depth > MAX_ZIP_DEPTH) {
    warnings.push('Skipped deeply nested archive beyond depth 3.');
    return out;
  }
  const zip = await JSZip.loadAsync(zipBytes);
  const names = Object.keys(zip.files).sort();
  for (const name of names) {
    if (out.length >= MAX_FILES) {
      warnings.push(`Reached file limit (${MAX_FILES} files); remaining entries skipped.`);
      break;
    }
    const entry = zip.files[name];
    if (entry.dir) continue;
    const safeRel = assertSafeArchiveEntry(name);
    if (!safeRel) continue;

    // Notion double-zips exports: outer zip contains inner Export-*.zip (or Part-1.zip, Part-2.zip).
    if (/\.zip$/i.test(safeRel) && depth < MAX_ZIP_DEPTH) {
      try {
        const innerBytes = await entry.async('uint8array');
        if (innerBytes.byteLength <= MAX_SINGLE_BYTES * 4) {
          await readZipEntries(innerBytes, prefix, depth + 1, out, warnings);
          continue;
        }
      } catch {
        warnings.push(`Could not open nested archive ${path.basename(safeRel)}; imported as file.`);
      }
    }

    const combinedRel = prefix ? `${prefix}/${safeRel}` : safeRel;
    out.push({
      rel: combinedRel,
      readBytes: async () => entry.async('uint8array'),
    });
  }
  return out;
}

/** Strips a single shared top-level wrapper folder (e.g. `Export-abc123/`) when all entries live inside it. */
function stripCommonTopFolder(entries: SourceEntry[]): SourceEntry[] {
  if (entries.length === 0) return entries;
  const firstSlash = entries[0].rel.indexOf('/');
  if (firstSlash <= 0) return entries;
  const top = entries[0].rel.slice(0, firstSlash);
  if (entries.every((e) => e.rel.startsWith(`${top}/`))) {
    return entries.map((e) => ({ ...e, rel: e.rel.slice(top.length + 1) }));
  }
  return entries;
}

async function resolveVaultDedupe(
  vaultRoot: string,
  writes: PlannedWrite[],
): Promise<{ finalWrites: PlannedWrite[]; duplicateSkipped: number; renamedCollisions: number }> {
  const absRoot = path.resolve(vaultRoot);
  const usedInVault = new Set<string>();
  const finalWrites: PlannedWrite[] = [];
  let duplicateSkipped = 0;
  let renamedCollisions = 0;

  for (const w of writes) {
    const absTarget = path.resolve(absRoot, w.relPath);
    if (!insideRoot(absRoot, absTarget)) continue;

    const existing = await fsp.readFile(absTarget).catch(() => null);
    if (existing !== null) {
      const incomingHash = sha256Of(w.content);
      const existingHash = sha256Of(existing);
      if (incomingHash === existingHash) {
        duplicateSkipped++;
        usedInVault.add(w.relPath.toLowerCase());
        continue;
      }
      // File exists with different contents: find a clean (2) path that does not clobber user edits.
      usedInVault.add(w.relPath.toLowerCase());
      let candidate = w.relPath;
      let matchedExisting = false;
      for (;;) {
        const next = dedupeTargetPath(candidate, usedInVault);
        const absNext = path.resolve(absRoot, next.path);
        const existingNext = await fsp.readFile(absNext).catch(() => null);
        if (existingNext === null) {
          candidate = next.path;
          break;
        }
        if (sha256Of(existingNext) === incomingHash) {
          duplicateSkipped++;
          matchedExisting = true;
          break;
        }
        candidate = next.path;
      }
      if (matchedExisting) continue;
      renamedCollisions++;
      finalWrites.push({ ...w, relPath: candidate });
    } else {
      usedInVault.add(w.relPath.toLowerCase());
      finalWrites.push(w);
    }
  }

  return { finalWrites, duplicateSkipped, renamedCollisions };
}

// ── 1. Notion Workspace Migrator ─────────────────────────────────────────────────────────────────────────────────

async function planNotionMigration(
  sourcePath: string,
  vaultRoot: string,
  targetFolderInput?: string,
): Promise<MigrationPlan> {
  const stat = await fsp.stat(sourcePath);
  const warnings: string[] = [];
  let entries: SourceEntry[];
  let sourceName: string;

  if (stat.isFile() && /\.zip$/i.test(sourcePath)) {
    sourceName = path.basename(sourcePath);
    const bytes = new Uint8Array(await fsp.readFile(sourcePath));
    entries = await readZipEntries(bytes, '', 0, [], warnings);
  } else if (stat.isDirectory()) {
    sourceName = path.basename(sourcePath);
    entries = await readFolderEntries(sourcePath);
  } else {
    throw new Error('Choose a Notion .zip export or an extracted Notion folder.');
  }

  entries = stripCommonTopFolder(entries);
  const defaultFolder = sanitizeSegment(stripNotionId(sourceName.replace(/\.zip$/i, '')), 'Notion import') || 'Notion import';
  const targetFolder = normalizeTargetFolder(targetFolderInput, defaultFolder);

  // Deduplicate Notion's paired CSV exports (`Tasks <id>.csv` + `Tasks <id>_all.csv` -> keep `_all.csv`).
  const allCsvStems = new Set<string>();
  for (const e of entries) {
    if (/_all\.csv$/i.test(e.rel)) {
      allCsvStems.add(e.rel.replace(/_all\.csv$/i, '.csv').toLowerCase());
    }
  }
  entries = entries.filter((e) => !(/\.csv$/i.test(e.rel) && !/_all\.csv$/i.test(e.rel) && allCsvStems.has(e.rel.toLowerCase())));

  const usedPaths = new Set<string>();
  const origToClean = new Map<string, string>(); // normalized original rel (lowercase) -> clean rel inside targetFolder
  const decodedOrigToClean = new Map<string, string>();
  const strippedToClean = new Map<string, string>();
  const subpageMapByDir = new Map<string, Map<string, string>>(); // parentDirLower -> (titleLower -> cleanRel)

  interface MappedEntry {
    entry: SourceEntry;
    kind: 'note' | 'database' | 'attachment';
    cleanRel: string; // relative to targetFolder
    fullRel: string; // vault-relative
    origDir: string;
  }

  const mapped: MappedEntry[] = [];
  let renamedCollisions = 0;

  // Pass 1: assign clean, UUID-stripped, collision-safe destination paths.
  for (const entry of entries) {
    const isMd = /\.(?:md|markdown)$/i.test(entry.rel);
    const isCsv = /\.csv$/i.test(entry.rel);
    const kind: MappedEntry['kind'] = isMd ? 'note' : isCsv ? 'database' : 'attachment';

    const cleanedRaw = stripNotionPath(entry.rel);
    const desiredRel = isCsv ? cleanedRaw.replace(/\.csv$/i, '.md') : cleanedRaw;
    const deduped = dedupeTargetPath(desiredRel, usedPaths);
    if (deduped.renamed) renamedCollisions++;

    const cleanRel = deduped.path;
    const fullRel = `${targetFolder}/${cleanRel}`;
    const origDir = path.posix.dirname(entry.rel) === '.' ? '' : path.posix.dirname(entry.rel);

    mapped.push({ entry, kind, cleanRel, fullRel, origDir });

    origToClean.set(entry.rel.toLowerCase(), cleanRel);
    decodedOrigToClean.set(safeDecodeUri(entry.rel).toLowerCase(), cleanRel);
    strippedToClean.set(cleanedRaw.toLowerCase(), cleanRel);
    if (isCsv) {
      const noAll = entry.rel.replace(/_all\.csv$/i, '.csv').toLowerCase();
      origToClean.set(noAll, cleanRel);
    }

    if (isMd) {
      const cleanDir = path.posix.dirname(cleanRel) === '.' ? '' : path.posix.dirname(cleanRel);
      const stem = path.posix.basename(cleanRel).replace(/\.(?:md|markdown)$/i, '').toLowerCase();
      const dirKey = cleanDir.toLowerCase();
      let bucket = subpageMapByDir.get(dirKey);
      if (!bucket) {
        bucket = new Map<string, string>();
        subpageMapByDir.set(dirKey, bucket);
      }
      if (!bucket.has(stem)) bucket.set(stem, cleanRel);
    }
  }

  const resolveLinkTarget = (rawTarget: string, currentOrigDir: string, currentCleanDir: string): string | null => {
    const decoded = safeDecodeUri(rawTarget).replace(/\\/g, '/');
    const joinedOrig = path.posix.normalize(currentOrigDir ? `${currentOrigDir}/${decoded}` : decoded).replace(/^\/+/, '');
    const match =
      origToClean.get(joinedOrig.toLowerCase()) ??
      decodedOrigToClean.get(joinedOrig.toLowerCase()) ??
      origToClean.get(decoded.toLowerCase()) ??
      decodedOrigToClean.get(decoded.toLowerCase()) ??
      strippedToClean.get(stripNotionPath(joinedOrig).toLowerCase()) ??
      strippedToClean.get(stripNotionPath(decoded).toLowerCase());
    if (!match) return null;
    return posixRelativePath(currentCleanDir, match);
  };

  // Pass 2: convert CSV databases, rewrite Markdown links/images, collect attachment bytes.
  const plannedWrites: PlannedWrite[] = [];
  let noteCount = 0;
  let databaseCount = 0;
  let attachmentCount = 0;
  let rewrittenLinks = 0;
  const folderCounts = new Map<string, number>();

  for (const item of mapped) {
    const bytes = await item.entry.readBytes();
    if (bytes.byteLength > MAX_SINGLE_BYTES) {
      warnings.push(`Skipped oversized file ${item.cleanRel}.`);
      continue;
    }

    const cleanDir = path.posix.dirname(item.cleanRel) === '.' ? '' : path.posix.dirname(item.cleanRel);
    if (item.kind === 'database') {
      const csvText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const dbTitle = path.posix.basename(item.cleanRel, '.md');
      // Notion places row subpages inside a sibling folder named identically to the CSV database.
      const subDir = cleanDir ? `${cleanDir}/${dbTitle}` : dbTitle;
      const subpageLinks = subpageMapByDir.get(subDir.toLowerCase());
      const converted = notionCsvToMarkdown({
        title: dbTitle,
        csvText,
        subpageLinks,
        noteDir: cleanDir,
      });
      rewrittenLinks += converted.linkedSubpages;
      databaseCount++;
      plannedWrites.push({ relPath: item.fullRel, kind: 'database', content: converted.markdown });
      const sec = cleanDir ? `${targetFolder}/${cleanDir}` : targetFolder;
      folderCounts.set(sec, (folderCounts.get(sec) ?? 0) + 1);
    } else if (item.kind === 'note') {
      const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const rewritten = rewriteNotionLinks(rawText, item.origDir, (target, dir) =>
        resolveLinkTarget(target, dir, cleanDir),
      );
      rewrittenLinks += rewritten.rewrittenCount;
      noteCount++;
      plannedWrites.push({ relPath: item.fullRel, kind: 'note', content: rewritten.text });
      const sec = cleanDir ? `${targetFolder}/${cleanDir}` : targetFolder;
      folderCounts.set(sec, (folderCounts.get(sec) ?? 0) + 1);
    } else {
      attachmentCount++;
      plannedWrites.push({ relPath: item.fullRel, kind: 'attachment', content: bytes });
    }
  }

  const dedupedVault = await resolveVaultDedupe(vaultRoot, plannedWrites);
  const sectionsPreview: MigratePreviewSection[] = [...folderCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, pageCount], idx) => ({
      folder,
      color: BINDER_COLORS[idx % BINDER_COLORS.length],
      pageCount,
    }));

  const report: MigrateDryRunReport = {
    kind: 'notion',
    sourcePath,
    sourceName,
    targetFolder,
    noteCount,
    databaseCount,
    sectionCount: sectionsPreview.length,
    attachmentCount,
    rewrittenLinks,
    duplicateSkipped: dedupedVault.duplicateSkipped,
    renamedCollisions: renamedCollisions + dedupedVault.renamedCollisions,
    warnings,
    samplePaths: dedupedVault.finalWrites.filter((w) => w.kind !== 'attachment').slice(0, 12).map((w) => w.relPath),
    sections: sectionsPreview,
  };

  return { report, writes: dedupedVault.finalWrites, sections: [] };
}

// ── 2. OneNote Notebook Migrator ─────────────────────────────────────────────────────────────────────────────────

async function planOneNoteMigration(
  sourcePath: string,
  vaultRoot: string,
  targetFolderInput?: string,
): Promise<MigrationPlan> {
  const stat = await fsp.stat(sourcePath);
  const warnings: string[] = [];
  const sourceName = path.basename(sourcePath);
  const defaultFolder = sanitizeSegment(sourceName.replace(/\.(?:mht|mhtml|html|htm)$/i, ''), 'OneNote notebook') || 'OneNote notebook';
  const targetFolder = normalizeTargetFolder(targetFolderInput, defaultFolder);

  let entries: SourceEntry[] = [];
  if (stat.isFile()) {
    entries = [
      {
        rel: sourceName,
        readBytes: async () => new Uint8Array(await fsp.readFile(sourcePath)),
      },
    ];
  } else if (stat.isDirectory()) {
    entries = await readFolderEntries(sourcePath);
  } else {
    throw new Error('Choose a OneNote .mht, .mhtml, .html file, or an exported notebook folder.');
  }

  const usedPaths = new Set<string>();
  const plannedWrites: PlannedWrite[] = [];
  const sectionPages = new Map<string, string[]>(); // vault-relative section folder -> ordered note filenames
  let noteCount = 0;
  let attachmentCount = 0;
  let rewrittenLinks = 0;
  let renamedCollisions = 0;

  // Map companion assets (e.g. `Page_files/image001.png`) so HTML pages can rewrite them into `Attachments/`.
  const companionAssets = new Map<string, SourceEntry>();
  for (const e of entries) {
    if (!/\.(?:mht|mhtml|html|htm|md|markdown)$/i.test(e.rel)) {
      companionAssets.set(e.rel.toLowerCase(), e);
      companionAssets.set(path.posix.basename(e.rel).toLowerCase(), e);
    }
  }
  const copiedCompanions = new Set<string>();

  for (const entry of entries) {
    const ext = path.posix.extname(entry.rel).toLowerCase();
    const origDir = path.posix.dirname(entry.rel) === '.' ? '' : path.posix.dirname(entry.rel);
    const cleanDirSegments = origDir
      .split('/')
      .filter(Boolean)
      .map((s) => sanitizeSegment(s, 'Section'));
    // If migrating a single file at root, place it under `<targetFolder>/General` so Binder shows a section tab cleanly.
    const sectionRel = cleanDirSegments.length > 0 ? `${targetFolder}/${cleanDirSegments.join('/')}` : `${targetFolder}/General`;
    const attachmentsDir = `${sectionRel}/Attachments`;

    if (ext === '.mht' || ext === '.mhtml') {
      const rawBytes = await entry.readBytes();
      const rawText = new TextDecoder('utf-8', { fatal: false }).decode(rawBytes);
      const parsed = parseMhtmlArchive(rawText);
      if (!parsed.htmlPart?.text) {
        warnings.push(`Skipped ${entry.rel}: no HTML body found in archive.`);
        continue;
      }

      // Extract embedded MHTML attachments into `<sectionRel>/Attachments/`.
      const partResourceMap = new Map<string, string>();
      for (const att of parsed.attachments) {
        if (!att.bytes || att.bytes.byteLength > MAX_SINGLE_BYTES) continue;
        const desiredAtt = `${attachmentsDir}/${att.filename}`;
        const dedupedAtt = dedupeTargetPath(desiredAtt, usedPaths);
        if (dedupedAtt.renamed) renamedCollisions++;
        plannedWrites.push({ relPath: dedupedAtt.path, kind: 'attachment', content: att.bytes });
        attachmentCount++;

        const relFromSection = posixRelativePath(sectionRel, dedupedAtt.path);
        if (att.contentId) {
          partResourceMap.set(`cid:${att.contentId.toLowerCase()}`, relFromSection);
          partResourceMap.set(att.contentId.toLowerCase(), relFromSection);
        }
        if (att.contentLocation) {
          partResourceMap.set(att.contentLocation.toLowerCase(), relFromSection);
          const base = safeDecodeUri(att.contentLocation.split(/[\\/]/).pop() ?? '').toLowerCase();
          if (base) partResourceMap.set(base, relFromSection);
        }
        partResourceMap.set(att.filename.toLowerCase(), relFromSection);
      }

      const fallbackTitle = sanitizeSegment(path.posix.basename(entry.rel, ext), 'Imported page');
      const converted = oneNoteHtmlToMarkdown(parsed.htmlPart.text, {
        defaultTitle: fallbackTitle,
        resolveResource: (src) => {
          const low = src.trim().toLowerCase();
          const base = safeDecodeUri(src.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '').toLowerCase();
          return partResourceMap.get(low) ?? partResourceMap.get(low.replace(/^cid:/, '')) ?? partResourceMap.get(base) ?? null;
        },
      });

      let finalMd = converted.markdown;
      for (let i = 0; i < converted.inlineDataImages.length; i++) {
        const img = converted.inlineDataImages[i];
        const desiredImg = `${attachmentsDir}/${sanitizeSegment(converted.title, 'page')}-img-${i + 1}${img.ext}`;
        const dedupedImg = dedupeTargetPath(desiredImg, usedPaths);
        plannedWrites.push({ relPath: dedupedImg.path, kind: 'attachment', content: img.bytes });
        attachmentCount++;
        const relFromSection = posixRelativePath(sectionRel, dedupedImg.path);
        finalMd = finalMd.split(img.placeholder).join(encodeMarkdownRelPath(relFromSection));
      }

      const desiredNote = `${sectionRel}/${sanitizeSegment(converted.title || fallbackTitle, 'Imported page')}.md`;
      const dedupedNote = dedupeTargetPath(desiredNote, usedPaths);
      if (dedupedNote.renamed) renamedCollisions++;

      plannedWrites.push({ relPath: dedupedNote.path, kind: 'note', content: finalMd });
      noteCount++;
      rewrittenLinks += converted.imagesRewritten;
      const list = sectionPages.get(sectionRel) ?? [];
      list.push(path.posix.basename(dedupedNote.path));
      sectionPages.set(sectionRel, list);
    } else if (ext === '.html' || ext === '.htm') {
      const rawText = new TextDecoder('utf-8', { fatal: false }).decode(await entry.readBytes());
      const fallbackTitle = sanitizeSegment(path.posix.basename(entry.rel, ext), 'Imported page');
      const pendingCompanions: { src: string; entry: SourceEntry; relFromSection: string }[] = [];

      const converted = oneNoteHtmlToMarkdown(rawText, {
        defaultTitle: fallbackTitle,
        resolveResource: (src) => {
          const decoded = safeDecodeUri(src).replace(/\\/g, '/');
          const joined = path.posix.normalize(origDir ? `${origDir}/${decoded}` : decoded).replace(/^\/+/, '');
          const base = path.posix.basename(joined).toLowerCase();
          const match = companionAssets.get(joined.toLowerCase()) ?? companionAssets.get(base);
          if (!match) return null;
          const desiredAtt = `${attachmentsDir}/${sanitizeSegment(path.posix.basename(match.rel), 'attachment')}`;
          const dedupedAtt = dedupeTargetPath(desiredAtt, usedPaths);
          const relFromSection = posixRelativePath(sectionRel, dedupedAtt.path);
          pendingCompanions.push({ src: dedupedAtt.path, entry: match, relFromSection });
          copiedCompanions.add(match.rel.toLowerCase());
          return relFromSection;
        },
      });

      for (const comp of pendingCompanions) {
        const bytes = await comp.entry.readBytes();
        if (bytes.byteLength <= MAX_SINGLE_BYTES) {
          plannedWrites.push({ relPath: comp.src, kind: 'attachment', content: bytes });
          attachmentCount++;
        }
      }

      let finalMd = converted.markdown;
      for (let i = 0; i < converted.inlineDataImages.length; i++) {
        const img = converted.inlineDataImages[i];
        const desiredImg = `${attachmentsDir}/${sanitizeSegment(converted.title, 'page')}-img-${i + 1}${img.ext}`;
        const dedupedImg = dedupeTargetPath(desiredImg, usedPaths);
        plannedWrites.push({ relPath: dedupedImg.path, kind: 'attachment', content: img.bytes });
        attachmentCount++;
        const relFromSection = posixRelativePath(sectionRel, dedupedImg.path);
        finalMd = finalMd.split(img.placeholder).join(encodeMarkdownRelPath(relFromSection));
      }

      const desiredNote = `${sectionRel}/${sanitizeSegment(converted.title || fallbackTitle, 'Imported page')}.md`;
      const dedupedNote = dedupeTargetPath(desiredNote, usedPaths);
      if (dedupedNote.renamed) renamedCollisions++;

      plannedWrites.push({ relPath: dedupedNote.path, kind: 'note', content: finalMd });
      noteCount++;
      rewrittenLinks += converted.imagesRewritten;
      const list = sectionPages.get(sectionRel) ?? [];
      list.push(path.posix.basename(dedupedNote.path));
      sectionPages.set(sectionRel, list);
    } else if (ext === '.md' || ext === '.markdown') {
      const rawText = new TextDecoder('utf-8', { fatal: false }).decode(await entry.readBytes());
      const desiredNote = `${sectionRel}/${sanitizeSegment(path.posix.basename(entry.rel), 'Imported page')}`;
      const dedupedNote = dedupeTargetPath(desiredNote, usedPaths);
      if (dedupedNote.renamed) renamedCollisions++;
      plannedWrites.push({ relPath: dedupedNote.path, kind: 'note', content: rawText });
      noteCount++;
      const list = sectionPages.get(sectionRel) ?? [];
      list.push(path.posix.basename(dedupedNote.path));
      sectionPages.set(sectionRel, list);
    }
  }

  // Copy any standalone attachments inside exported OneNote folders that were not already embedded.
  for (const entry of entries) {
    const ext = path.posix.extname(entry.rel).toLowerCase();
    if (/\.(?:mht|mhtml|html|htm|md|markdown)$/i.test(ext)) continue;
    if (copiedCompanions.has(entry.rel.toLowerCase())) continue;
    const origDir = path.posix.dirname(entry.rel) === '.' ? '' : path.posix.dirname(entry.rel);
    const cleanDirSegments = origDir.split('/').filter(Boolean).map((s) => sanitizeSegment(s, 'Section'));
    const destDir = cleanDirSegments.length > 0 ? `${targetFolder}/${cleanDirSegments.join('/')}` : `${targetFolder}/Attachments`;
    const desired = `${destDir}/${sanitizeSegment(path.posix.basename(entry.rel), 'file')}`;
    const deduped = dedupeTargetPath(desired, usedPaths);
    const bytes = await entry.readBytes();
    if (bytes.byteLength <= MAX_SINGLE_BYTES) {
      plannedWrites.push({ relPath: deduped.path, kind: 'attachment', content: bytes });
      attachmentCount++;
    }
  }

  const dedupedVault = await resolveVaultDedupe(vaultRoot, plannedWrites);
  const sections: MigrationPlan['sections'] = [...sectionPages.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, order], idx) => ({
      folder,
      color: BINDER_COLORS[idx % BINDER_COLORS.length],
      order,
      sectionOrder: idx + 1,
    }));

  const report: MigrateDryRunReport = {
    kind: 'onenote',
    sourcePath,
    sourceName,
    targetFolder,
    noteCount,
    databaseCount: 0,
    sectionCount: sections.length,
    attachmentCount,
    rewrittenLinks,
    duplicateSkipped: dedupedVault.duplicateSkipped,
    renamedCollisions: renamedCollisions + dedupedVault.renamedCollisions,
    warnings,
    samplePaths: dedupedVault.finalWrites.filter((w) => w.kind === 'note').slice(0, 12).map((w) => w.relPath),
    sections: sections.map((s) => ({ folder: s.folder, color: s.color, pageCount: s.order.length })),
  };

  return { report, writes: dedupedVault.finalWrites, sections };
}

// ── 3. Markdown Vault Migrator ───────────────────────────────────────────────────────────────────────────────────

async function planMarkdownVaultMigration(
  sourcePath: string,
  vaultRoot: string,
  targetFolderInput?: string,
): Promise<MigrationPlan> {
  const stat = await fsp.stat(sourcePath);
  if (!stat.isDirectory()) {
    throw new Error('Choose a Markdown vault folder to import.');
  }
  const sourceName = path.basename(sourcePath);
  const targetFolder = normalizeTargetFolder(targetFolderInput, sanitizeSegment(sourceName, 'Markdown vault'));
  const entries = await readFolderEntries(sourcePath);
  const warnings: string[] = [];
  const usedPaths = new Set<string>();
  const plannedWrites: PlannedWrite[] = [];
  const folderCounts = new Map<string, number>();

  let noteCount = 0;
  let attachmentCount = 0;
  let renamedCollisions = 0;

  for (const entry of entries) {
    // Skip hidden config folders from external apps cleanly.
    if (entry.rel.split('/').some((seg) => seg.startsWith('.'))) continue;
    const isMd = /\.(?:md|markdown|mdown|mkd)$/i.test(entry.rel);
    const bytes = await entry.readBytes();
    if (bytes.byteLength > MAX_SINGLE_BYTES) {
      warnings.push(`Skipped oversized file ${entry.rel}.`);
      continue;
    }

    const cleanParts = entry.rel.split('/').map((s) => sanitizeSegment(s, 'Untitled'));
    const desired = `${targetFolder}/${cleanParts.join('/')}`;
    const deduped = dedupeTargetPath(desired, usedPaths);
    if (deduped.renamed) renamedCollisions++;

    if (isMd) {
      noteCount++;
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      plannedWrites.push({ relPath: deduped.path, kind: 'note', content: text });
      const dir = path.posix.dirname(deduped.path);
      folderCounts.set(dir, (folderCounts.get(dir) ?? 0) + 1);
    } else {
      attachmentCount++;
      plannedWrites.push({ relPath: deduped.path, kind: 'attachment', content: bytes });
    }
  }

  const dedupedVault = await resolveVaultDedupe(vaultRoot, plannedWrites);
  const sectionsPreview: MigratePreviewSection[] = [...folderCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, pageCount], idx) => ({
      folder,
      color: BINDER_COLORS[idx % BINDER_COLORS.length],
      pageCount,
    }));

  const report: MigrateDryRunReport = {
    kind: 'markdown-vault',
    sourcePath,
    sourceName,
    targetFolder,
    noteCount,
    databaseCount: 0,
    sectionCount: sectionsPreview.length,
    attachmentCount,
    rewrittenLinks: 0,
    duplicateSkipped: dedupedVault.duplicateSkipped,
    renamedCollisions: renamedCollisions + dedupedVault.renamedCollisions,
    warnings,
    samplePaths: dedupedVault.finalWrites.filter((w) => w.kind === 'note').slice(0, 12).map((w) => w.relPath),
    sections: sectionsPreview,
  };

  return { report, writes: dedupedVault.finalWrites, sections: [] };
}

// ── Public Entry Points ──────────────────────────────────────────────────────────────────────────────────────────

async function buildPlan(opts: {
  kind: MigratorKind;
  sourcePath: string;
  vaultRoot: string;
  targetFolder?: string;
}): Promise<MigrationPlan> {
  if (!opts.sourcePath || typeof opts.sourcePath !== 'string') {
    throw new Error('Choose a file or folder to migrate.');
  }
  if (opts.kind === 'notion') return planNotionMigration(opts.sourcePath, opts.vaultRoot, opts.targetFolder);
  if (opts.kind === 'onenote') return planOneNoteMigration(opts.sourcePath, opts.vaultRoot, opts.targetFolder);
  if (opts.kind === 'markdown-vault') return planMarkdownVaultMigration(opts.sourcePath, opts.vaultRoot, opts.targetFolder);
  throw new Error('Unknown migration source.');
}

/** Runs a fast dry-run analysis without writing any files to the vault. */
export async function previewAppMigration(opts: {
  kind: MigratorKind;
  sourcePath: string;
  vaultRoot: string;
  targetFolder?: string;
}): Promise<MigrateDryRunReport> {
  const plan = await buildPlan(opts);
  return plan.report;
}

/** Executes the full 1-click zero-loss migration atomically into the vault. */
export async function runAppMigration(opts: {
  kind: MigratorKind;
  sourcePath: string;
  vaultRoot: string;
  targetFolder?: string;
}): Promise<MigrateImportResult> {
  const started = Date.now();
  const absRoot = path.resolve(opts.vaultRoot);
  const plan = await buildPlan(opts);
  const importedPaths: string[] = [];
  const createdAttachments: string[] = [];
  const createdSections: string[] = [];

  for (const w of plan.writes) {
    const absDest = path.resolve(absRoot, w.relPath);
    if (!insideRoot(absRoot, absDest)) continue;
    await fsp.mkdir(path.dirname(absDest), { recursive: true });
    await writeFileAtomic(absDest, w.content);
    if (w.kind === 'attachment') createdAttachments.push(w.relPath);
    else importedPaths.push(w.relPath);
  }

  for (const sec of plan.sections) {
    await writeSectionMetaFile(absRoot, sec.folder, {
      color: sec.color,
      order: sec.order,
      sectionOrder: sec.sectionOrder,
    });
    createdSections.push(sec.folder);
  }

  return {
    ...plan.report,
    importedPaths,
    createdAttachments,
    createdSections,
    elapsedMs: Date.now() - started,
  };
}

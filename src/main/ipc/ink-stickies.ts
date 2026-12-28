// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular main-process IPC registrar for PDF vector ink sidecars, Floating Sticky Notes,
// and cross-platform Copy-Text-From-Image OCR (`ink:*`, `stickies:*`, `ocr:copyImageText`).

import { promises as fsp } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  buildMarkedUpPdf,
  cleanInkSourcePath,
  emptyInkDocument,
  inkSidecarPathFor,
  markedUpPdfPathFor,
  sanitizeInkDocument,
  type InkDocument,
} from '../../shared/ink-annotations';
import { isOcrImage, OCR_LIMITS } from '../../shared/ocr';
import { cleanStickyId, stickyPopoutPath, type StickyPopoutPlace } from '../../shared/popout';
import { isPrivatePath } from '../../shared/private';
import {
  isStickyColor,
  isStickyPath,
  parseStickyMarkdown,
  serializeStickyMarkdown,
  STICKIES_DIR,
  stickyPathForSlug,
  stickySlugFromText,
  type StickyColor,
  type StickyNote,
} from '../../shared/stickies';
import type { OcrEngine } from '../ocr';
import type { IpcHandle } from './omni';

export interface InkStickiesIpcDeps {
  /** Absolute path of the currently open vault root, or null if none is open. */
  vaultRoot: () => string | null;
  /** Cross-platform OCR engine (e.g. FallbackOcrEngine / TesseractOcrEngine / WindowsOcrEngine). */
  ocrEngine?: OcrEngine | null;
  /** Optional OCR language tag ('' for automatic). */
  ocrLang?: () => string;
  /** Optional edit permission check (defaults to writable). */
  canEdit?: () => boolean;
  /** Optional callback after a sticky or exported PDF file changes on disk. */
  onVaultChanged?: (relPath: string) => void;
  /** Optional vision AI converter turning a page's rendered ink PNG into clean Markdown. */
  visionInkToMarkdown?: (pngBytes: Uint8Array, pageNumber: number) => Promise<string | null>;
  /** Optional pop-out controller opening a floating always-on-top desktop sticky note window. */
  openStickyWindow?: (place: StickyPopoutPlace) => void;
  /** Optional always-on-top setter for a sender pop-out window. */
  setStickyAlwaysOnTop?: (sender: unknown, pinned: boolean) => boolean;
  /** Optional always-on-top toggle for a sender pop-out window. */
  toggleStickyAlwaysOnTop?: (sender: unknown) => boolean;
  /** Optional sender-aware IPC handle registrar (`handle(ch, fn, { sender: true })`). */
  handleWithSender?: (channel: string, fn: (event: { sender: unknown }, ...args: unknown[]) => unknown) => void;
  /** Optional callback bringing a sticky note forward inside the main Ironleaf window. */
  openInMainWindow?: (relPath: string) => void;
}

export interface ExportMarkedUpPdfResult {
  ok: true;
  path: string;
  mode: 'incremental' | 'standalone';
  pagesAnnotated: number;
  strokeCount: number;
}

export interface InkToMarkdownResult {
  ok: true;
  path: string;
  page: number;
  markdown: string;
  lines: string[];
  source: 'vision' | 'ocr' | 'summary';
}

export interface CopyImageTextResult {
  path: string;
  text: string;
  lines: string[];
  lang?: string;
}

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function requireRoot(deps: InkStickiesIpcDeps): string {
  const root = deps.vaultRoot();
  if (!root) throw new Error('Open a vault first.');
  return path.resolve(root);
}

function requireEditable(deps: InkStickiesIpcDeps): void {
  if (deps.canEdit && !deps.canEdit()) {
    throw new Error('This vault is currently read-only.');
  }
}

/** Validates a vault-relative path and resolves it safely inside `root`, rejecting traversal or private paths. */
function resolveSafeVaultRel(root: string, raw: unknown): { rel: string; abs: string } {
  if (typeof raw !== 'string') throw new Error('A vault file path is required.');
  const clean = raw.replace(/\\/g, '/').trim();
  if (!clean || clean.length > 600 || clean.includes('\0')) throw new Error('Invalid file path.');
  if (clean.startsWith('/') || /^[a-z]:/i.test(clean)) throw new Error('Path must be relative to the vault.');
  const segments = clean.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    throw new Error('Path cannot contain traversal segments.');
  }
  const rel = segments.join('/');
  if (isPrivatePath(rel)) throw new Error('Private notes cannot be accessed through this path.');

  const resolvedRoot = path.resolve(root);
  const abs = path.resolve(resolvedRoot, rel);
  if (abs !== resolvedRoot && !abs.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Path resolves outside the vault.');
  }
  return { rel, abs };
}

/** Verifies existing symlinks do not escape the vault root. */
async function verifyNoSymlinkEscape(root: string, absTarget: string): Promise<void> {
  const realRoot = await fsp.realpath(root).catch(() => path.resolve(root));
  let probe = absTarget;
  for (;;) {
    try {
      const realProbe = await fsp.realpath(probe);
      if (realProbe !== realRoot && !realProbe.startsWith(realRoot + path.sep)) {
        throw new Error('Path resolves outside the vault.');
      }
      return;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      const parent = path.dirname(probe);
      if (parent === probe) return;
      probe = parent;
    }
  }
}

async function writeFileAtomic(absPath: string, content: string): Promise<void> {
  await fsp.mkdir(path.dirname(absPath), { recursive: true });
  const tmp = `${absPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.part`;
  await fsp.writeFile(tmp, content, 'utf8');
  try {
    await fsp.rename(tmp, absPath);
  } catch (err) {
    await fsp.unlink(tmp).catch(() => {});
    throw err;
  }
}

async function writeBytesAtomic(absPath: string, bytes: Uint8Array): Promise<void> {
  await fsp.mkdir(path.dirname(absPath), { recursive: true });
  const tmp = `${absPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.part`;
  await fsp.writeFile(tmp, bytes);
  try {
    await fsp.rename(tmp, absPath);
  } catch (err) {
    await fsp.unlink(tmp).catch(() => {});
    throw err;
  }
}

async function listStickiesOnDisk(root: string): Promise<StickyNote[]> {
  const dirAbs = path.resolve(root, STICKIES_DIR);
  let entries: { name: string; isFile(): boolean }[];
  try {
    entries = await fsp.readdir(dirAbs, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
    throw err;
  }

  const out: StickyNote[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.md$/i.test(entry.name)) continue;
    const rel = `${STICKIES_DIR}/${entry.name}`;
    if (!isStickyPath(rel)) continue;
    const abs = path.resolve(dirAbs, entry.name);
    try {
      const [raw, stat] = await Promise.all([fsp.readFile(abs, 'utf8'), fsp.stat(abs)]);
      out.push(parseStickyMarkdown(rel, raw, stat.mtimeMs));
    } catch {
      // Skip unreadable file rather than breaking the whole board.
    }
  }

  out.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated || a.slug.localeCompare(b.slug));
  return out;
}

async function nextUniqueStickyPath(root: string, text: string): Promise<{ rel: string; abs: string }> {
  const baseSlug = stickySlugFromText(text, 'sticky');
  for (let n = 1; n <= 999; n++) {
    const slug = n === 1 ? baseSlug : `${baseSlug}-${n}`;
    const rel = stickyPathForSlug(slug);
    const { abs } = resolveSafeVaultRel(root, rel);
    try {
      await fsp.access(abs);
    } catch {
      return { rel, abs };
    }
  }
  const fallbackRel = stickyPathForSlug(`sticky-${Date.now()}`);
  return resolveSafeVaultRel(root, fallbackRel);
}

export function registerInkStickiesIpc(handle: IpcHandle, deps: InkStickiesIpcDeps): void {
  // ── Vector Ink Annotations ───────────────────────────────────────────────────────────────────────────────────────

  handle('ink:read', async (sourcePath: unknown): Promise<InkDocument> => {
    const root = requireRoot(deps);
    const cleanSource = cleanInkSourcePath(String(sourcePath ?? ''));
    const sidecarRel = inkSidecarPathFor(cleanSource);
    const { abs } = resolveSafeVaultRel(root, sidecarRel);
    await verifyNoSymlinkEscape(root, abs);
    try {
      const raw = await fsp.readFile(abs, 'utf8');
      return sanitizeInkDocument(JSON.parse(raw), cleanSource);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return emptyInkDocument(cleanSource);
      return emptyInkDocument(cleanSource);
    }
  });

  handle('ink:save', async (sourcePath: unknown, doc: unknown): Promise<InkDocument> => {
    requireEditable(deps);
    const root = requireRoot(deps);
    const cleanSource = cleanInkSourcePath(String(sourcePath ?? ''));
    const sidecarRel = inkSidecarPathFor(cleanSource);
    const { abs } = resolveSafeVaultRel(root, sidecarRel);
    await verifyNoSymlinkEscape(root, abs);
    const cleanDoc = sanitizeInkDocument(doc, cleanSource);
    await writeFileAtomic(abs, JSON.stringify(cleanDoc, null, 2) + '\n');
    return cleanDoc;
  });

  handle('ink:exportPdf', async (sourcePath: unknown, maybeDoc?: unknown): Promise<ExportMarkedUpPdfResult> => {
    requireEditable(deps);
    const root = requireRoot(deps);
    const cleanSource = cleanInkSourcePath(String(sourcePath ?? ''));
    const srcTarget = resolveSafeVaultRel(root, cleanSource);
    await verifyNoSymlinkEscape(root, srcTarget.abs);

    let cleanDoc: InkDocument;
    if (maybeDoc && typeof maybeDoc === 'object') {
      cleanDoc = sanitizeInkDocument(maybeDoc, cleanSource);
    } else {
      const sidecarRel = inkSidecarPathFor(cleanSource);
      const sideTarget = resolveSafeVaultRel(root, sidecarRel);
      await verifyNoSymlinkEscape(root, sideTarget.abs);
      try {
        const raw = await fsp.readFile(sideTarget.abs, 'utf8');
        cleanDoc = sanitizeInkDocument(JSON.parse(raw), cleanSource);
      } catch {
        cleanDoc = emptyInkDocument(cleanSource);
      }
    }

    const srcBytes = await fsp
      .readFile(srcTarget.abs)
      .then((buf) => new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength))
      .catch(() => new Uint8Array(0));

    const built = buildMarkedUpPdf(srcBytes, cleanDoc);
    const outRel = markedUpPdfPathFor(cleanSource);
    const outTarget = resolveSafeVaultRel(root, outRel);
    await verifyNoSymlinkEscape(root, outTarget.abs);
    await writeBytesAtomic(outTarget.abs, built.bytes);
    deps.onVaultChanged?.(outRel);

    return {
      ok: true,
      path: outRel,
      mode: built.mode,
      pagesAnnotated: built.pagesAnnotated,
      strokeCount: built.strokeCount,
    };
  });

  handle('ink:toMarkdown', async (sourcePath: unknown, pageNumber: unknown, imagePngBase64?: unknown): Promise<InkToMarkdownResult> => {
    const root = requireRoot(deps);
    const cleanSource = cleanInkSourcePath(String(sourcePath ?? ''));
    const { abs } = resolveSafeVaultRel(root, cleanSource);
    await verifyNoSymlinkEscape(root, abs);
    const pageNum = Math.max(1, Math.min(2000, Math.floor(Number(pageNumber) || 1)));

    let pngBytes: Uint8Array | null = null;
    if (typeof imagePngBase64 === 'string' && imagePngBase64.trim()) {
      const stripped = imagePngBase64.trim().replace(/^data:image\/png;base64,/i, '');
      const buf = Buffer.from(stripped, 'base64');
      if (buf.byteLength > 0 && buf.byteLength <= 10 * 1024 * 1024) {
        pngBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }
    }

    if (pngBytes && deps.visionInkToMarkdown) {
      const visionMd = await deps.visionInkToMarkdown(pngBytes, pageNum).catch(() => null);
      if (visionMd && visionMd.trim()) {
        const lines = visionMd
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        return { ok: true, path: cleanSource, page: pageNum, markdown: visionMd.trim(), lines, source: 'vision' };
      }
    }

    if (pngBytes && deps.ocrEngine) {
      const tmpFile = path.join(tmpdir(), `nv-ink-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`);
      try {
        await fsp.writeFile(tmpFile, pngBytes, { mode: 0o600 });
        const lang = deps.ocrLang?.() ?? '';
        const read = await deps.ocrEngine.readImage(tmpFile, lang);
        const lines = read.lines.map((l) => l.text.replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (lines.length) {
          const markdown = `## Page ${pageNum} ink notes\n\n${lines.map((l) => `- ${l}`).join('\n')}`;
          return { ok: true, path: cleanSource, page: pageNum, markdown, lines, source: 'ocr' };
        }
      } catch {
        // Fall through to clean summary below.
      } finally {
        await fsp.unlink(tmpFile).catch(() => {});
      }
    }

    const fallbackMd = `## Page ${pageNum} ink notes\n\n- Ink annotations captured from [[${cleanSource}#page=${pageNum}]]`;
    return {
      ok: true,
      path: cleanSource,
      page: pageNum,
      markdown: fallbackMd,
      lines: [`Ink annotations captured from ${cleanSource} page ${pageNum}`],
      source: 'summary',
    };
  });

  // ── Floating Sticky Notes ────────────────────────────────────────────────────────────────────────────────────────

  handle('stickies:list', async (): Promise<StickyNote[]> => {
    const root = requireRoot(deps);
    return listStickiesOnDisk(root);
  });

  handle('stickies:create', async (raw: unknown): Promise<StickyNote> => {
    requireEditable(deps);
    const root = requireRoot(deps);
    const o = asObj(raw);
    const text = typeof o.text === 'string' ? o.text.slice(0, 20_000) : '';
    const color: StickyColor = isStickyColor(o.color) ? o.color : 'amber';
    const pinned = o.pinned !== false;
    const now = Date.now();
    const { rel, abs } = await nextUniqueStickyPath(root, text);
    await verifyNoSymlinkEscape(root, abs);
    const md = serializeStickyMarkdown({ text, color, pinned, updated: now });
    await writeFileAtomic(abs, md);
    deps.onVaultChanged?.(rel);
    return parseStickyMarkdown(rel, md, now);
  });

  handle('stickies:save', async (relPath: unknown, rawPatch: unknown): Promise<StickyNote> => {
    requireEditable(deps);
    const root = requireRoot(deps);
    const { rel, abs } = resolveSafeVaultRel(root, relPath);
    if (!isStickyPath(rel)) throw new Error('Sticky notes must live inside Inbox/Stickies.');
    await verifyNoSymlinkEscape(root, abs);

    let existing: StickyNote | null = null;
    try {
      const prev = await fsp.readFile(abs, 'utf8');
      existing = parseStickyMarkdown(rel, prev, Date.now());
    } catch {
      existing = null;
    }

    const patch = asObj(rawPatch);
    const text = typeof patch.text === 'string' ? patch.text.slice(0, 20_000) : (existing?.text ?? '');
    const color: StickyColor = isStickyColor(patch.color) ? patch.color : (existing?.color ?? 'amber');
    const pinned = typeof patch.pinned === 'boolean' ? patch.pinned : (existing?.pinned ?? true);
    const now = Date.now();
    const md = serializeStickyMarkdown({ text, color, pinned, updated: now });
    await writeFileAtomic(abs, md);
    deps.onVaultChanged?.(rel);
    return parseStickyMarkdown(rel, md, now);
  });

  handle('stickies:delete', async (relPath: unknown): Promise<{ ok: true; deleted: boolean; path: string }> => {
    requireEditable(deps);
    const root = requireRoot(deps);
    const { rel, abs } = resolveSafeVaultRel(root, relPath);
    if (!isStickyPath(rel)) throw new Error('Sticky notes must live inside Inbox/Stickies.');
    await verifyNoSymlinkEscape(root, abs);
    try {
      await fsp.unlink(abs);
      deps.onVaultChanged?.(rel);
      return { ok: true, deleted: true, path: rel };
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return { ok: true, deleted: false, path: rel };
      }
      throw err;
    }
  });

  handle(
    'stickies:pin-window',
    async (raw: unknown): Promise<{ ok: true; id: string; path: string; color?: StickyColor; alwaysOnTop: boolean }> => {
      const o = typeof raw === 'string' ? { id: raw } : asObj(raw);
      const id = cleanStickyId(o.id ?? o.path);
      if (!id) throw new Error('Invalid sticky note identifier.');
      const rel = stickyPopoutPath(id);
      let color: StickyColor | undefined = isStickyColor(o.color) ? o.color : undefined;
      const alwaysOnTop = o.alwaysOnTop !== false;

      const root = deps.vaultRoot();
      if (!color && root) {
        try {
          const target = resolveSafeVaultRel(path.resolve(root), rel);
          await verifyNoSymlinkEscape(path.resolve(root), target.abs);
          const rawMd = await fsp.readFile(target.abs, 'utf8');
          color = parseStickyMarkdown(rel, rawMd).color;
        } catch {
          // Leave default colour if file is not yet on disk.
        }
      }

      const place: StickyPopoutPlace = { kind: 'sticky', id, ...(color ? { color } : {}), alwaysOnTop };
      deps.openStickyWindow?.(place);
      return { ok: true, id, path: rel, ...(color ? { color } : {}), alwaysOnTop };
    },
  );

  const onToggleTop = (sender: unknown, pinned?: unknown): { ok: true; alwaysOnTop: boolean } => {
    if (typeof pinned === 'boolean') {
      const next = deps.setStickyAlwaysOnTop ? deps.setStickyAlwaysOnTop(sender, pinned) : pinned;
      return { ok: true, alwaysOnTop: next };
    }
    const next = deps.toggleStickyAlwaysOnTop ? deps.toggleStickyAlwaysOnTop(sender) : true;
    return { ok: true, alwaysOnTop: next };
  };

  if (deps.handleWithSender) {
    deps.handleWithSender('stickies:toggle-on-top', (event, pinned?: unknown) => onToggleTop(event?.sender, pinned));
  } else {
    handle('stickies:toggle-on-top', async (pinned?: unknown) => onToggleTop(null, pinned));
  }

  handle('stickies:open-in-main', async (rawPath: unknown): Promise<{ ok: true; path: string }> => {
    const root = requireRoot(deps);
    const id = cleanStickyId(rawPath);
    const relCandidate = id ? stickyPopoutPath(id) : String(rawPath ?? '');
    const { rel, abs } = resolveSafeVaultRel(root, relCandidate);
    if (!isStickyPath(rel)) throw new Error('Sticky notes must live inside Inbox/Stickies.');
    await verifyNoSymlinkEscape(root, abs);
    deps.openInMainWindow?.(rel);
    return { ok: true, path: rel };
  });

  // ── Cross-Platform Copy Text From Image ──────────────────────────────────────────────────────────────────────────

  handle('ocr:copyImageText', async (relPath: unknown): Promise<CopyImageTextResult> => {
    const root = requireRoot(deps);
    const { rel, abs } = resolveSafeVaultRel(root, relPath);
    await verifyNoSymlinkEscape(root, abs);

    const ext = path.extname(rel).replace(/^\./, '');
    if (!ext || !isOcrImage(ext)) {
      throw new Error('Only image files can be read for text.');
    }

    let stat;
    try {
      stat = await fsp.stat(abs);
    } catch {
      throw new Error('That image file could not be found.');
    }
    if (!stat.isFile()) throw new Error('That path is not an image file.');
    if (stat.size > OCR_LIMITS.imageBytes) {
      throw new Error('That image is too large to read text from.');
    }

    const engine = deps.ocrEngine;
    if (!engine) {
      throw new Error('Text recognition is not available on this device.');
    }

    const lang = deps.ocrLang?.() ?? '';
    const read = await engine.readImage(abs, lang);
    const lines = read.lines.map((l) => l.text.replace(/\s+/g, ' ').trim()).filter(Boolean);
    return {
      path: rel,
      text: lines.join('\n'),
      lines,
      ...(read.lang ? { lang: read.lang } : {}),
    };
  });
}

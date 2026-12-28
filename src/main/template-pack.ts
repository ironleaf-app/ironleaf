// The templates gallery and template packs on the main side (3.1 wave B, #23; src/shared/template-gallery.ts). A
// gallery template is written into the Templates folder the first time it is used. A pack is a folder of templates
// kept as a .zip: exported from a folder, and imported into its own folder after a look at what it holds. Local only.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import type { OpenDialogOptions, OpenDialogReturnValue, SaveDialogOptions, SaveDialogReturnValue } from 'electron';
import type { VaultIndex } from './indexer';
import { galleryById, packEntryPath, packFolderName } from '../shared/template-gallery';

export interface TemplatePackHost {
  index: VaultIndex;
  templatesFolder(): string;
  /** Writes a template (a note, or a view through the view writer). */
  write(rel: string, text: string): Promise<void>;
  /** Whether something is at that place on disk (views are not in the index). */
  exists?(rel: string): Promise<boolean>;
  showOpen(o: OpenDialogOptions): Promise<OpenDialogReturnValue>;
  showSave(o: SaveDialogOptions): Promise<SaveDialogReturnValue>;
}

const MAX_PACK_FILES = 300;
const MAX_PACK_BYTES = 20 * 1024 * 1024;
/** What a pack may hold once unpacked: each template, and all of them (3.1 review: a small zip can unpack to gigabytes). */
const MAX_TEMPLATE_BYTES = 2 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;

interface PackStream {
  on(event: 'data', fn: (chunk: Uint8Array) => void): PackStream;
  on(event: 'error', fn: (err: Error) => void): PackStream;
  on(event: 'end', fn: () => void): PackStream;
  pause(): PackStream;
  resume(): PackStream;
}

/** A pack file's words, read only up to `max` bytes (null past that: the rest is never unpacked). */
async function readEntry(e: JSZip.JSZipObject, max: number): Promise<string | null> {
  const said = (e as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (typeof said === 'number' && said > max) return null;
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let over = false;
    // JSZip's own stream (untyped): it hands each piece as it is unpacked, and pausing it stops the unpacking.
    const stream = (e as unknown as { internalStream(type: 'uint8array'): PackStream }).internalStream('uint8array');
    stream
      .on('data', (chunk: Uint8Array) => {
        if (over) return;
        size += chunk.length;
        if (size > max) {
          over = true;
          stream.pause();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (err: Error) => (over ? undefined : reject(err)))
      .on('end', () => (over ? undefined : resolve(Buffer.concat(chunks).toString('utf8'))))
      .resume();
  });
}

export class TemplatePackService {
  private pending = new Map<string, { name: string; files: { path: string; text: string }[] }>();
  constructor(private host: TemplatePackHost) {}

  private folder(): string {
    const f = (this.host.templatesFolder() || '').replace(/\/+$/, '');
    if (!f) throw new Error('Templates are switched off. Choose a Templates folder in Settings first.');
    return f;
  }

  /** A gallery template in the Templates folder (written the first time): its path. */
  async add(id: string): Promise<string> {
    const g = galleryById(id);
    if (!g) throw new Error('That template isn’t in the gallery.');
    const rel = `${this.folder()}/Notes/${g.name}.md`;
    if (this.host.index.content(rel) === undefined) await this.host.write(rel, g.body);
    return rel;
  }

  /** The folders a pack can be made from: the Templates folder's own folders, with how many templates each holds. */
  folders(): { folder: string; count: number }[] {
    const root = this.folder();
    const counts = new Map<string, number>();
    for (const m of this.host.index.allMeta()) {
      if (!m.path.startsWith(`${root}/`)) continue;
      const rest = m.path.slice(root.length + 1);
      const top = rest.includes('/') ? rest.slice(0, rest.indexOf('/')) : '';
      if (top) counts.set(`${root}/${top}`, (counts.get(`${root}/${top}`) ?? 0) + 1);
    }
    return [...counts.entries()].map(([folder, count]) => ({ folder, count })).sort((a, b) => a.folder.localeCompare(b.folder));
  }

  /** A folder of templates saved as a .zip where the person chooses: the file, or null when they stopped. */
  async exportPack(folder: string): Promise<{ file: string; count: number } | null> {
    const root = this.folder();
    const f = folder.replace(/\/+$/, '');
    if (f !== root && !f.startsWith(`${root}/`)) throw new Error('A pack is made from a folder in your Templates folder.');
    const zip = new JSZip();
    let count = 0;
    for (const m of this.host.index.allMeta()) {
      if (!m.path.startsWith(`${f}/`)) continue;
      const text = this.host.index.content(m.path);
      if (text === undefined) continue;
      zip.file(m.path.slice(f.length + 1), text);
      count++;
    }
    if (!count) throw new Error('That folder holds no templates yet.');
    const name = packFolderName(f.split('/').pop() ?? 'Template pack');
    const r = await this.host.showSave({ title: 'Save the template pack', defaultPath: `${name}.zip`, filters: [{ name: 'Template pack', extensions: ['zip'] }] });
    if (r.canceled || !r.filePath) return null;
    await fsp.writeFile(r.filePath, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
    return { file: r.filePath, count };
  }

  /** A pack chosen and read, not yet brought in: what it holds, to show before anything is written. */
  async readPack(): Promise<{ token: string; name: string; files: string[]; skipped: number } | null> {
    const r = await this.host.showOpen({ title: 'Bring in a template pack', properties: ['openFile'], filters: [{ name: 'Template pack', extensions: ['zip'] }] });
    const file = r.canceled ? null : r.filePaths[0];
    if (!file) return null;
    const stat = await fsp.stat(file);
    if (stat.size > MAX_PACK_BYTES) throw new Error('That pack is too big (over 20 MB).');
    const zip = await JSZip.loadAsync(await fsp.readFile(file));
    const files: { path: string; text: string }[] = [];
    let skipped = 0;
    let unpacked = 0;
    for (const e of Object.values(zip.files)) {
      if (e.dir) continue;
      const at = packEntryPath(e.name);
      if (!at || files.length >= MAX_PACK_FILES || files.some((f) => f.path.toLowerCase() === at.toLowerCase())) {
        skipped++;
        continue;
      }
      const text = await readEntry(e, MAX_TEMPLATE_BYTES);
      if (text === null) {
        skipped++;
        continue;
      }
      unpacked += text.length;
      if (unpacked > MAX_UNPACKED_BYTES) throw new Error('That pack is too big (over 20 MB unpacked).');
      files.push({ path: at, text: text.replace(/^\uFEFF/, '') });
    }
    if (!files.length) throw new Error('That pack holds no templates (Markdown notes).');
    const token = Math.random().toString(36).slice(2);
    const name = packFolderName(path.basename(file));
    this.pending.clear();
    this.pending.set(token, { name, files });
    return { token, name, files: files.map((f) => f.path), skipped };
  }

  /** The pack read before, written into its own folder in Templates (nothing already there is overwritten). */
  async importPack(token: string): Promise<{ folder: string; added: number; kept: number }> {
    const p = this.pending.get(token);
    if (!p) throw new Error('Choose the pack again.');
    this.pending.delete(token);
    const folder = `${this.folder()}/${p.name}`;
    let added = 0;
    let kept = 0;
    for (const f of p.files) {
      // Checked again where it lands: inside the pack's own folder, no step up (Vault.resolve keeps it in the vault).
      const at = packEntryPath(f.path);
      if (!at) continue;
      const rel = `${folder}/${at}`;
      if (this.host.index.content(rel) !== undefined || (await this.host.exists?.(rel))) {
        kept++;
        continue;
      }
      await this.host.write(rel, f.text);
      added++;
    }
    return { folder, added, kept };
  }
}

export function registerTemplatePacks(handle: (channel: string, fn: (...args: any[]) => unknown) => void, svc: () => TemplatePackService): void {
  handle('gallery:add', (id: unknown) => svc().add(String(id ?? '')));
  handle('packs:folders', () => svc().folders());
  handle('packs:export', (folder: unknown) => svc().exportPack(String(folder ?? '')));
  handle('packs:read', () => svc().readPack());
  handle('packs:import', (token: unknown) => svc().importPack(String(token ?? '')));
}

import type { OfficePreview } from '../shared/office-preview';
import { zipEntries } from './doc-text';
import { sheetPages } from './office/sheets';
import { slidePages } from './office/slides';
import { wordPages } from './office/word';

/** A Word, Excel or PowerPoint file as it is laid out, read from the file alone. */
export async function officePreview(bytes: Buffer, ext: string): Promise<OfficePreview> {
  if (/^do[ct]/.test(ext)) return wordPages(bytes);
  if (/^xl/.test(ext)) return sheetPages(bytes);
  if (/^p[op]/.test(ext)) return slidePages(bytes);
  if (ext === 'zip') {
    const files = zipEntries(bytes).filter((e) => !/\/$|^__MACOSX\//.test(e.name)).map((e) => ({ name: e.name, size: e.size }));
    return { kind: 'zip', files: files.slice(0, 2000), more: Math.max(0, files.length - 2000) };
  }
  throw new Error('This kind of file can’t be shown here.');
}

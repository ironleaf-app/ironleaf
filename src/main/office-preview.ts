import type { OfficePreview } from '../shared/office-preview';
import { docxToMarkdown } from './word-import';
import { pptxText, xlsxText, zipEntries } from './doc-text';

export async function officePreview(bytes: Buffer, ext: string): Promise<OfficePreview> {
  const entries = zipEntries(bytes);
  if (entries.some(e => e.size > 32 * 1024 * 1024) || entries.reduce((n, e) => n + e.size, 0) > 96 * 1024 * 1024)
    throw new Error('This document exceeds the reading view size limit.');
  if (ext === 'docx') {
    const doc = await docxToMarkdown(bytes, 'media');
    const images: Record<string, string> = {};
    for (const file of doc.files) {
      const type = file.name.split('.').pop()?.toLowerCase();
      if (type && /^(png|jpe?g|gif|webp)$/.test(type))
        images['media/' + file.name.replace(/ /g, '%20')] = 'data:image/' + (type === 'jpg' ? 'jpeg' : type) + ';base64,' + file.data.toString('base64');
    }
    return { kind: 'word', markdown: doc.markdown, images };
  }
  if (ext === 'xlsx') {
    const sections: { name: string; rows: string[][] }[] = [];
    await xlsxText(bytes, 600_000, sections);
    return { kind: 'sheets', sections };
  }
  if (ext !== 'pptx') throw new Error('This file has no Office reading view.');
  const text = await pptxText(bytes);
  return { kind: 'slides', sections: text.split('\f').filter(Boolean).map(part => {
    const [name, ...lines] = part.split('\n');
    return { name, text: lines.join('\n').trim() };
  }) };
}

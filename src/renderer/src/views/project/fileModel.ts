// What a file is by its ending, how it is shown (desk/sheets/FolderFile.tsx, desk/sheets/Media.tsx) and where it is. No
// React and no window here, so it is tested on its own (tests/project-files.test.mjs).

export type FileViewer = 'image' | 'pdf' | 'video' | 'audio' | 'markdown' | 'text' | 'csv' | 'office' | 'none';

/** How a file is shown. */
export function viewerFor(ext: string): FileViewer {
  const e = ext.toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico'].includes(e)) return 'image';
  if (e === 'pdf') return 'pdf';
  if (['mp4', 'mov', 'webm', 'm4v', 'ogv', 'mkv'].includes(e)) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'oga', 'flac', 'aac'].includes(e)) return 'audio';
  if (['md', 'markdown'].includes(e)) return 'markdown';
  if (['csv', 'tsv'].includes(e)) return 'csv';
  if (['txt', 'json', 'yaml', 'yml', 'xml', 'log', 'ini', 'ps1', 'sh', 'bat', 'cmd', 'js', 'ts', 'py', 'sql', 'html', 'css'].includes(e)) return 'text';
  if (['docx', 'doc', 'docm', 'odt', 'rtf', 'xlsx', 'xlsm', 'xls', 'xlsb', 'ods', 'pptx', 'ppt', 'pptm', 'odp', 'msg', 'eml', 'vsdx', 'pub', 'one'].includes(e)) return 'office';
  return 'none';
}

const CALLED: Record<string, string> = {
  docx: 'Word document', doc: 'Word document', docm: 'Word document',
  xlsx: 'Excel workbook', xlsm: 'Excel workbook', xls: 'Excel workbook', xlsb: 'Excel workbook',
  pptx: 'PowerPoint slides', ppt: 'PowerPoint slides', pptm: 'PowerPoint slides',
  odt: 'Document', rtf: 'Document', ods: 'Spreadsheet', odp: 'Slides',
  canvas: 'Canvas', base: 'Table of notes', pdf: 'PDF', csv: 'CSV table', md: 'Markdown note', markdown: 'Markdown note', msg: 'Email', eml: 'Email',
  zip: 'Compressed folder', '7z': 'Compressed folder', rar: 'Compressed folder',
};
const SHOWN: Partial<Record<FileViewer, string>> = { image: 'Picture', video: 'Video', audio: 'Recording' };

/** What a kind of file is, in words. */
export function kindWords(ext: string): string {
  const e = ext.toLowerCase();
  return CALLED[e] ?? SHOWN[viewerFor(e)] ?? (e ? `${e.toUpperCase()} file` : 'File');
}

export const relKey = (rel: string) => rel.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();

/** A file's place in the notes' terms: file:// for a path on this PC (C:\… or /…), each part encoded. */
export function folderFileUrl(folder: string, rel: string): string {
  const full = `${folder.replace(/\\/g, '/').replace(/\/+$/, '')}/${rel.replace(/\\/g, '/')}`;
  if (full.startsWith('//')) return `file:${full.split('/').map((part, i) => (i < 2 ? part : encodeURIComponent(part))).join('/')}`;
  const encoded = full
    .split('/')
    .map((part, i) => (i === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part)))
    .join('/');
  return encoded.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}

/** A CSV's first rows as cells (quoted cells understood), for its preview. */
export function csvRows(text: string, maxRows = 60, separator = text.split('\n', 1)[0].includes('\t') ? '\t' : ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if ((cell || row.length) && rows.length < maxRows) rows.push([...row, cell]);
  return rows;
}

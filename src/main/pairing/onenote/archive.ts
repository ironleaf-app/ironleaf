// SPDX-License-Identifier: AGPL-3.0-or-later
// A web archive (.mht): one file holding a page and its pictures, each a part of its own as an e-mail's are (RFC 2557).
// Read as bytes from end to end, since a section with a year of photos in it is hundreds of megabytes.

export interface ArchivePart {
  type: string;
  /** Where it stood ("file:///C:/…/image001.png") and its id, without the brackets. */
  at: string;
  id: string;
  charset: string;
  data(): Buffer;
}

const CRLF = Buffer.from('\r\n\r\n');
const LF = Buffer.from('\n\n');

/** Where a part's heading ends: an empty line, however lines end in it. */
function headEnd(b: Buffer, from: number): [number, number] | null {
  const [a, c] = [b.indexOf(CRLF, from), b.indexOf(LF, from)];
  if (a < 0 && c < 0) return null;
  return a >= 0 && (c < 0 || a < c) ? [a, a + 4] : [c, c + 2];
}

function heading(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const at = line.indexOf(':');
    if (at > 0) out.set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim());
  }
  return out;
}

function unquote(b: Buffer): Buffer {
  const out = Buffer.allocUnsafe(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== 61) {
      out[n++] = b[i];
      continue;
    }
    if (b[i + 1] === 10) i++;
    else if (b[i + 1] === 13 && b[i + 2] === 10) i += 2;
    else {
      const byte = /^[0-9a-f]{2}$/i.test(b.toString('latin1', i + 1, i + 3)) ? parseInt(b.toString('latin1', i + 1, i + 3), 16) : -1;
      out[n++] = byte < 0 ? 61 : byte;
      if (byte >= 0) i += 2;
    }
  }
  return out.subarray(0, n);
}

function part(head: string, body: Buffer): ArchivePart {
  const h = heading(head);
  const type = h.get('content-type') ?? '';
  const how = (h.get('content-transfer-encoding') ?? '').toLowerCase();
  return {
    type: type.split(';')[0].trim().toLowerCase(),
    at: h.get('content-location') ?? '',
    id: (h.get('content-id') ?? '').replace(/^<|>$/g, ''),
    charset: /charset\s*=\s*"?([^";\s]+)/i.exec(type)?.[1] ?? 'utf-8',
    data: () => (how === 'base64' ? Buffer.from(body.toString('latin1'), 'base64') : how === 'quoted-printable' ? unquote(body) : body),
  };
}

/** The parts of a web archive, or null when it isn't one. A page with no pictures is the one part, with nothing round it. */
export function readArchive(b: Buffer): ArchivePart[] | null {
  const top = headEnd(b, 0);
  if (!top || top[0] > 20_000) return null;
  const head = b.toString('utf8', 0, top[0]);
  const type = heading(head).get('content-type');
  if (!type) return null;
  const boundary = /boundary\s*=\s*(?:"([^"]+)"|([^\s;]+))/i.exec(type);
  if (!boundary) return [part(head, b.subarray(top[1]))];
  const mark = Buffer.from(`--${boundary[1] ?? boundary[2]}`);
  const out: ArchivePart[] = [];
  let at = b.indexOf(mark, top[0]);
  while (at >= 0) {
    const start = at + mark.length;
    if (b[start] === 45 && b[start + 1] === 45) break;
    const next = b.indexOf(mark, start);
    const end = next < 0 ? b.length : next;
    const from = headEnd(b, start);
    if (from && from[0] < end) out.push(part(b.toString('utf8', start, from[0]).trim(), b.subarray(from[1], end)));
    at = next;
  }
  return out;
}

export function wordsOf(part: ArchivePart): string {
  const data = part.data();
  try {
    return new TextDecoder(part.charset).decode(data);
  } catch {
    return data.toString('utf8');
  }
}

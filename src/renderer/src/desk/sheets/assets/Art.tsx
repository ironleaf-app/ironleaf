// A file as something to look at: a picture, a PDF's first page, or the short word for what it is.

import type { DragEvent } from 'react';
import { docType, isPicture, sizeWords, type AssetEntry, type AssetKind } from '../../../../../shared/assets';
import { isPdf } from '../../../lib/resolve';
import { usePdfFirstPage } from '../../../lib/pdfThumb';
import { embedFor } from '../../../views/assets/insert';
import { useThumb } from '../../../views/assets/thumbs';

export const KINDS: readonly { id: AssetKind; many: string; one: string }[] = [
  { id: 'image', many: 'Pictures', one: 'Picture' },
  { id: 'logo', many: 'Logos', one: 'Logo' },
  { id: 'icon', many: 'Icons', one: 'Icon' },
  { id: 'document', many: 'Documents', one: 'Document' },
  { id: 'media', many: 'Sound and video', one: 'Sound or video' },
  { id: 'other', many: 'Everything else', one: 'Something else' },
];

export const bareName = (name: string): string => name.replace(/\.[^.]+$/, '');
/** Drawn to its edges like a print; a logo or a drawing sits whole inside its frame. */
const isPrint = (a: AssetEntry) => a.kind === 'image' && /\.(jpe?g|webp|avif|heic|heif|bmp|png)$/i.test(a.name);
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** What a picture is laid on so it can always be seen: a logo made for dark, or drawn in white, on ink. */
export function groundOf(a: AssetEntry): 'ink' | 'paper' | undefined {
  if (a.role === 'onDark' || (a.kind === 'logo' && /(^|[^a-z])(dark|white|reversed?|negative|knockout)([^a-z]|$)/i.test(a.name))) return 'ink';
  if (isPrint(a) || !isPicture(a.name)) return undefined;
  return a.palette?.[0] && light(a.palette[0]) > 0.86 ? 'ink' : 'paper';
}

export function Art({ a }: { a: AssetEntry }) {
  const thumb = useThumb(a);
  const pdf = usePdfFirstPage(isPdf(a.name) ? { rel: a.path } : null, `${a.mtime}:${a.size}`);
  const src = isPdf(a.name) ? pdf.url : thumb?.url;
  return (
    <span ref={pdf.ref as React.Ref<HTMLSpanElement>} className="pl-art" data-ground={groundOf(a)} data-print={isPrint(a) || isPdf(a.name) || undefined}>
      {src ? <img src={src} alt="" draggable={false} loading="lazy" decoding="async" /> : (thumb?.failed || !isPicture(a.name)) && <i>{docType(a.name).word}</i>}
    </span>
  );
}

export const measure = (a: AssetEntry): string => (a.width && a.height ? `${a.width} × ${a.height}` : sizeWords(a.size));

/** Dragged into a note or onto a canvas, it is shown there, with its words for people who can't see it. */
export function dragAsset(e: DragEvent, a: AssetEntry): void {
  e.dataTransfer.setData('application/x-nv-paths', a.path);
  if (a.alt) e.dataTransfer.setData('application/x-nv-alt', a.alt);
  e.dataTransfer.setData('text/plain', embedFor(a));
  e.dataTransfer.effectAllowed = 'copyLink';
}

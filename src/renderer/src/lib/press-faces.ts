// The letters designs are set in (resources/design-fonts), loaded into this window a style at a time, so a page looks here
// as it will on paper.

import { FACES, facesOf, type FaceId, type Style } from '../../../shared/press';

// Vite fills this in when the app is built: every file's name and its address.
const files = (import.meta as unknown as { glob(of: string, o: object): Record<string, string> }).glob('../../../../resources/design-fonts/*.woff2', { query: '?url', import: 'default', eager: true });
const at = new Map(Object.entries(files).map(([p, url]) => [p.split('/').pop()!.replace(/\.woff2$/, ''), new URL(url, location.href).href]));
const asked = new Map<FaceId, Promise<unknown>>();

const load = (id: FaceId): Promise<unknown> => {
  const f = FACES[id];
  const name = /^'?([^',]+)/.exec(f.css)![1];
  const one = (file: string | undefined, style: string) => {
    const url = file && at.get(file);
    if (!url) return Promise.resolve();
    const face = new FontFace(name, `url("${url}") format("woff2")`, { weight: f.files.weights, style, display: 'block' });
    document.fonts.add(face);
    return face.load();
  };
  return Promise.all([one(f.files.file, 'normal'), one(f.files.italic, 'italic')]).catch(() => undefined);
};
/** These families as letters a picture can carry with it: a drawing saved on its own sees nothing of the window's. */
export const carried = async (ids: readonly FaceId[]): Promise<string> => (await Promise.all([...new Set(ids)].map(async (id) => {
  const url = at.get(FACES[id].files.file);
  if (!url) return '';
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `@font-face{font-family:${/^'?[^',]+'?/.exec(FACES[id].css)![0]};src:url(data:font/woff2;base64,${btoa(text)}) format('woff2');font-weight:${FACES[id].files.weights}}`;
}))).join('');
/** Settled once a style's letters can be drawn with. */
export const loadFaces = (style: Style): Promise<unknown> => Promise.all(facesOf(style).map((id) => asked.get(id) ?? (asked.set(id, load(id)), asked.get(id)!)));

// The film as one web page that needs nothing else: the drawing as it stands, its styles, its letters and its pictures, and
// the same run. Nothing in it says where the notes are kept, and it can reach nothing outside itself.

import styles from '../../desk/css/part-f.css?raw';
import { play } from './play';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function filmPage(stage: HTMLElement, name: string): Promise<string> {
  const [{ lettersFor }, { small }] = await Promise.all([import('../send/letters'), import('../send/made')]);
  const copy = stage.cloneNode(true) as HTMLElement;
  for (const a of ['data-live', 'data-playing', 'data-still', 'style']) copy.removeAttribute(a);
  copy.querySelectorAll('[data-on], [data-gone], [data-past]').forEach((e) => ['data-on', 'data-gone', 'data-past'].forEach((a) => e.removeAttribute(a)));
  copy.querySelectorAll<HTMLElement>('[data-day]').forEach((e) => (e.style.transitionDelay = '', e.getAttribute('style') || e.removeAttribute('style')));
  // What opened a note here opens nothing there.
  copy.querySelectorAll('[data-go]').forEach((b) => b.replaceWith(...b.childNodes));
  await Promise.all([...copy.querySelectorAll('img')].map(async (img) => {
    const pic = await small(img.src);
    if (pic) Object.assign(img, { src: pic.src });
    else img.closest('section')?.querySelector('img')?.remove();
  }));
  const css = styles.split('\n').filter((l) => /^(?:\.x-film|@media[^{]*\{\s*\.x-film)/.test(l)).join('\n');
  // The colours and sizes it is seen in now, light or dark.
  const now = getComputedStyle(document.documentElement);
  const tokens = [...new Set(css.match(/var\((--[\w-]+)/g)?.map((v) => v.slice(4)))].map((n) => [n, now.getPropertyValue(n).trim()]).filter(([, v]) => v).map(([n, v]) => `${n}:${v}`).join(';');
  const words = copy.textContent ?? '';
  return `<!doctype html>
<html lang="en-AU"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(name)}, as it was built</title>
<style>${lettersFor(words)}
:root{${tokens}}
*{box-sizing:border-box;margin:0;padding:0}ul{list-style:none}button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
html,body{height:100%}body{background:var(--sheet);color:var(--ink)}
.x-film{height:100vh;height:100dvh}
${css}</style></head>
<body>${copy.outerHTML}
<script>(${play.toString()})(document.querySelector('.x-film'), matchMedia('(prefers-reduced-motion: reduce)').matches);document.querySelector('.x-film').focus()</script>
</body></html>
`;
}

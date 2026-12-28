// node tools/build-share-page.mjs --to <the website's "site" folder>: what the website needs to draw a shared note as
// the app does. One script (public/js/share-page.js, from phone/src/share-page.ts) and one style sheet
// (src/styles/share-page.css: the phone's own rules for a note, with the website's letters and colours under them).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Each rule of a style sheet with what it is for: [selector, body]. An @media keeps its own rules inside. */
export function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let from = 0;
  for (let i = 0, deep = 0, open = 0; i < text.length; i++) {
    if (text[i] === '{' && deep++ === 0) open = i;
    else if (text[i] === '}' && --deep === 0) {
      out.push([text.slice(from, open).trim(), text.slice(open + 1, i).trim()]);
      from = i + 1;
    } else if (text[i] === ';' && deep === 0) from = i + 1;
  }
  return out;
}

const OURS = /\.(md|nv)-/;
/** The colours words and cells can have, out of a block of names. */
const colours = (body) => [...body.matchAll(/(--(?:hi|tx)(?:-[a-z]+)?|--amber|--red):\s*([^;]+);/g)].map((m) => `${m[1]}: ${m[2].trim()};`).join(' ');

export function sharePageCss(phoneCss) {
  const rules = rulesOf(phoneCss);
  const light = colours(rules.find(([s]) => s === ':root')[1]);
  const dark = colours(rules.find(([s]) => s === ":root[data-theme='dark']")[1]);
  const page = rules.flatMap(([selector, body]) => {
    if (selector.startsWith('@')) {
      const inner = rulesOf(body).filter(([s]) => OURS.test(s));
      return inner.length ? [`${selector} {\n${inner.map(([s, b]) => `  ${s} { ${b} }`).join('\n')}\n}`] : [];
    }
    return OURS.test(selector) ? [`${selector} { ${body.replace(/\s*\n\s*/g, ' ')} }`] : [];
  });
  return `/* Made by tools/build-share-page.mjs in the app's repository. Change the phone's rules there, not these. */
.shr-body {
  --head: var(--font-head); --prose: var(--font-text); --fact: var(--font-type);
  --sheet-3: var(--rule-2); --ink-4: var(--wet); --r-s: 2px; --r: 3px; --f-1: .875rem; --f-2: 1rem; --f-3: 1.125rem;
  ${light}
}
:root[data-theme='dark'] .shr-body { ${dark} }
@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) .shr-body { ${dark} } }
.md-body :is(button, summary) { appearance: none; margin: 0; border: 0; background: none; }
.md-body ul, .md-body ol { margin-block: 0; }
${page.join('\n')}
.md-left-out { display: inline-block; padding: .3em .7em; border: 1px dashed var(--rule); border-radius: var(--r); color: var(--ink-3); font: 400 var(--f-1)/1.45 var(--fact); }
`;
}

export async function sharePageScript() {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const made = await build({
    input: path.join(root, 'phone', 'src', 'share-page.ts'),
    platform: 'browser',
    write: false,
    output: { format: 'iife', minify: true, comments: false },
    logLevel: 'warn',
  });
  return `// Made by tools/build-share-page.mjs in the app's repository (phone/src/share-page.ts). Change it there.\n${made.output[0].code}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--to');
  if (at < 0 || !process.argv[at + 1]) throw new Error('Say where the website is: --to <its "site" folder>');
  const site = path.resolve(process.argv[at + 1]);
  const [js, css] = [path.join(site, 'public', 'js', 'share-page.js'), path.join(site, 'src', 'styles', 'share-page.css')];
  for (const f of [js, css]) mkdirSync(path.dirname(f), { recursive: true });
  const script = await sharePageScript();
  writeFileSync(js, script);
  writeFileSync(css, sharePageCss(readFileSync(path.join(root, 'phone', 'src', 'styles.css'), 'utf8')));
  console.log(`build-share-page: ${Math.round(script.length / 1024)} KB of script`);
}

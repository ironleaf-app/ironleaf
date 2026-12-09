// SPDX-License-Identifier: AGPL-3.0-or-later
// Style snippets (3.1, 10 Dec 2026, plan row #30): small .css files in the vault's .neuralvault/snippets/ folder, each
// switched on in Settings › Look (off until then). A snippet may only change how things look, so every one passes
// through cleanSnippet() before it reaches the window, where it goes in as the text of a <style> (never as markup, never
// as script). What it keeps: ordinary rules (nesting too) and the at-rules that only arrange looks. What it drops, with a
// word for each: @import and every at-rule it doesn't know, url() to anywhere but a picture or font written inside the
// snippet itself (data:), src() and image-set() (they fetch too), backslash escapes outside quoted words (they can spell
// url), the old script hooks (expression(), behavior, -moz-binding, javascript:), and anything that isn't CSS (markup,
// unbalanced braces). Kept in shared/ so the main side cleans on reading and the window cleans again on loading.

export const SNIPPETS_DIR = 'snippets';
/** The biggest snippet read (a page of CSS is a few KB). */
export const SNIPPET_MAX_BYTES = 256 * 1024;
/** A snippet's file name: plain words, ending in .css, never hidden. */
export const SNIPPET_NAME = /^[\w .()-]{1,80}\.css$/i;
export const isSnippetName = (name: string): boolean => SNIPPET_NAME.test(name) && !name.startsWith('.');

/** At-rules whose block holds rules (they arrange looks). */
const GROUP_AT = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style']);
/** At-rules whose block holds declarations. */
const DECL_AT = new Set(['font-face', 'property', 'counter-style', 'page', 'font-palette-values']);
const KEYFRAMES_AT = new Set(['keyframes', '-webkit-keyframes']);
/** Properties that once ran script, or bind behaviour. */
const BAD_PROPS = new Set(['behavior', '-ms-behavior', '-moz-binding', 'binding']);
/** Properties a snippet may not set (3.1 round 5): with `pointer-events` gone, nothing a snippet draws can let a click
 *  pass through it to a real button underneath (a fake "Keep" painted over the real "Discard"). */
const NO_CLICK_THROUGH = new Set(['pointer-events']);

/** The app's guarded places (3.1 round 5): the Keep/Discard bar, sign-in, approval and yes-or-no questions, and the
 *  snippet switches themselves carry this class, and no snippet rule ever matches them or anything inside them. */
export const PROTECTED_CLASS = 'nv-protected';
const GUARD = `:where(:not(.${PROTECTED_CLASS}, .${PROTECTED_CLASS} *))`;

/** One selector list with the guard put on each selector's last part (before any pseudo-element, which must come last),
 *  so it can never match a guarded element. :where() adds no weight, so the snippet wins exactly where it did. */
export function guardSelectors(list: string): string {
  const parts: string[] = [];
  let buf = '';
  let depth = 0;
  let pseudoAt = -1;
  const flush = () => {
    const sel = buf.trim();
    if (!sel) return;
    // Where the pseudo-element begins, as an offset into the trimmed selector.
    const lead = buf.length - buf.trimStart().length;
    const at = pseudoAt >= 0 ? pseudoAt - lead : -1;
    parts.push(at >= 0 ? `${sel.slice(0, at)}${GUARD}${sel.slice(at)}` : `${sel}${GUARD}`);
  };
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '"' || c === "'") {
      const end = closeQuote(list, i);
      const stop = end < 0 ? list.length - 1 : end;
      buf += list.slice(i, stop + 1);
      i = stop;
      continue;
    }
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (depth === 0 && c === ',') {
      flush();
      buf = '';
      pseudoAt = -1;
      continue;
    } else if (depth === 0 && /[\s>+~]/.test(c)) pseudoAt = -1;
    else if (depth === 0 && c === ':' && pseudoAt < 0 && (list[i + 1] === ':' || /^:(?:before|after|first-line|first-letter)(?![\w-])/i.test(list.slice(i)))) pseudoAt = buf.length;
    buf += c;
  }
  flush();
  return parts.join(', ');
}
/** The only places a url() may point: a picture or a font written into the snippet itself. */
const SAFE_URL = /^data:(?:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)|font\/(?:woff2?|ttf|otf)|application\/(?:font-woff2?|x-font-(?:woff|ttf)))[;,]/i;

export interface CleanedSnippet {
  css: string;
  /** What was taken out, in words (each once). */
  dropped: string[];
}

interface Item {
  kind: 'block' | 'stmt';
  prelude: string;
  body: string;
}

/** Splits CSS into statements and blocks at the top level, minding quoted words and brackets. Returns null when the
 *  braces never balance or a quote never closes (that isn't CSS a person meant). */
function items(src: string): Item[] | null {
  const out: Item[] = [];
  let buf = '';
  let paren = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const end = closeQuote(src, i);
      if (end < 0) return null;
      buf += src.slice(i, end + 1);
      i = end;
    } else if (c === '(') {
      paren++;
      buf += c;
    } else if (c === ')') {
      paren = Math.max(0, paren - 1);
      buf += c;
    } else if (c === '{' && paren === 0) {
      const end = closeBrace(src, i);
      if (end < 0) return null;
      out.push({
        kind: 'block',
        prelude: buf.trim(),
        body: src.slice(i + 1, end),
      });
      buf = '';
      i = end;
    } else if (c === '}') {
      return null;
    } else if (c === ';' && paren === 0) {
      if (buf.trim()) out.push({ kind: 'stmt', prelude: buf.trim(), body: '' });
      buf = '';
    } else buf += c;
  }
  if (buf.trim()) out.push({ kind: 'stmt', prelude: buf.trim(), body: '' });
  return out;
}

function closeQuote(s: string, at: number): number {
  const q = s[at];
  for (let i = at + 1; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === q) return i;
    else if (s[i] === '\n') return -1;
  }
  return -1;
}

function closeBrace(s: string, at: number): number {
  let depth = 0;
  for (let i = at; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") {
      const end = closeQuote(s, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

/** The text with quoted words taken out (what is left is what the browser reads as names and functions). */
const unquoted = (s: string): string => s.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');

/** Why a piece of text can't stay (null when it can). Used for selectors, at-rule preludes and values. */
function textProblem(text: string, opts: { escapesInQuotes?: boolean; ranges?: boolean } = {}): string | null {
  const bare = unquoted(text);
  // `<` is never in a selector or a value; a media or container query may compare with it (width < 40rem).
  if (!opts.ranges && bare.includes('<')) return 'markup';
  if (text.includes('\\') && (!opts.escapesInQuotes || bare.includes('\\'))) return 'a backslash escape';
  if (/expression\s*\(/i.test(bare)) return 'expression()';
  if (/(?:java|vb)script\s*:/i.test(text)) return 'a script link';
  if (/(?:^|[^\w-])src\s*\(/i.test(bare)) return 'src()';
  if (/image-set\s*\(/i.test(bare)) return 'image-set()';
  for (const m of text.matchAll(/url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi)) {
    const target = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (!SAFE_URL.test(target)) return 'url() to somewhere outside the snippet';
  }
  // A url( the pattern above couldn't read (broken or odd) goes too.
  const opened = (bare.match(/url\s*\(/gi) ?? []).length;
  const read = [...text.matchAll(/url\s*\(\s*(?:"[^"]*"|'[^']*'|[^)\s]*)\s*\)/gi)].length;
  if (opened !== read) return 'url() to somewhere outside the snippet';
  return null;
}

/** Cleans one snippet's text: what stays is CSS that only changes looks. */
export function cleanSnippet(text: string, opts: { guard?: boolean } = {}): CleanedSnippet {
  const dropped = new Set<string>();
  const drop = (why: string) => dropped.add(why);
  if (text.length > SNIPPET_MAX_BYTES) return { css: '', dropped: ['the whole file: it is too big'] };
  // Comments go first (a comment can hide nothing then), and a stray NUL or control character is not CSS.
  // eslint-disable-next-line no-control-regex
  let src = text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ').replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/g, '');
  if (/<\/?\s*(?:style|script|link|iframe|object|embed|html|meta|base)\b/i.test(src)) {
    drop('markup');
    src = src.replace(/<\/?\s*[a-z][^>]*>/gi, ' ');
  }

  const decls = (body: string, depth: number): string => {
    const list = items(body);
    if (!list) {
      drop('broken braces');
      return '';
    }
    const out: string[] = [];
    for (const it of list) {
      if (it.kind === 'block') {
        const nested = rule(it, depth + 1);
        if (nested) out.push(nested);
        continue;
      }
      const colon = it.prelude.indexOf(':');
      if (colon < 1) {
        drop(it.prelude.startsWith('@') ? `@${(it.prelude.match(/^@([\w-]+)/)?.[1] ?? '').toLowerCase()}` : 'something that isn’t CSS');
        continue;
      }
      const prop = it.prelude.slice(0, colon).trim();
      const value = it.prelude.slice(colon + 1).trim();
      if (!/^(?:--[\w-]+|-?[a-z][a-z0-9-]*)$/i.test(prop)) {
        drop('something that isn’t CSS');
        continue;
      }
      if (BAD_PROPS.has(prop.toLowerCase()) || NO_CLICK_THROUGH.has(prop.toLowerCase())) {
        drop(prop.toLowerCase());
        continue;
      }
      const why = textProblem(value, {
        escapesInQuotes: prop.toLowerCase() === 'content',
      });
      if (why) {
        drop(why);
        continue;
      }
      out.push(`${prop}: ${value};`);
    }
    return out.join(' ');
  };

  const rule = (it: Item, depth: number): string | null => {
    if (depth > 12) {
      drop('rules nested too deep');
      return null;
    }
    const pre = it.prelude.replace(/\s+/g, ' ').trim();
    if (pre.startsWith('@')) {
      const name = (pre.match(/^@([\w-]+)/)?.[1] ?? '').toLowerCase();
      const rest = pre.slice(name.length + 1);
      if (!GROUP_AT.has(name) && !DECL_AT.has(name) && !KEYFRAMES_AT.has(name)) {
        drop(`@${name}`);
        return null;
      }
      const why = textProblem(rest, { ranges: true });
      if (why) {
        drop(why);
        return null;
      }
      if (DECL_AT.has(name)) return `@${name}${rest} { ${decls(it.body, depth)} }`;
      if (KEYFRAMES_AT.has(name)) {
        const frames = items(it.body);
        if (!frames) {
          drop('broken braces');
          return null;
        }
        const kept = frames
          .filter((f) => f.kind === 'block' && /^(?:from|to|[\d.]+%)(?:\s*,\s*(?:from|to|[\d.]+%))*$/i.test(f.prelude.trim()))
          .map((f) => `${f.prelude.trim()} { ${decls(f.body, depth)} }`);
        return `@${name}${rest} { ${kept.join(' ')} }`;
      }
      return `@${name}${rest} { ${sheet(it.body, depth)} }`;
    }
    if (!pre) {
      drop('something that isn’t CSS');
      return null;
    }
    const why = textProblem(pre);
    if (why) {
      drop(why);
      return null;
    }
    return `${opts.guard ? guardSelectors(pre) : pre} { ${decls(it.body, depth)} }`;
  };

  const sheet = (body: string, depth: number): string => {
    const list = items(body);
    if (!list) {
      drop('broken braces');
      return '';
    }
    const out: string[] = [];
    for (const it of list) {
      if (it.kind === 'stmt') {
        // `@layer a, b;` names layers and loads nothing; every other bare statement (@import, @charset, @namespace, a
        // stray declaration) goes.
        if (/^@layer\s+[\w-]+(?:\s*,\s*[\w-]+)*$/i.test(it.prelude)) out.push(`${it.prelude};`);
        else drop(it.prelude.startsWith('@') ? `@${(it.prelude.match(/^@([\w-]+)/)?.[1] ?? '').toLowerCase()}` : 'something that isn’t CSS');
        continue;
      }
      const r = rule(it, depth + 1);
      if (r) out.push(r);
    }
    return out.join('\n');
  };

  const css = sheet(src, 0);
  return { css, dropped: [...dropped] };
}

/** A snippet as Settings lists it. */
export interface SnippetInfo {
  name: string;
  size: number;
  /** What cleaning took out (empty when nothing). */
  dropped: string[];
}

/** A snippet's fingerprint (SHA-256 of its text): a yes given on this PC holds for these exact words only, and no
 *  edit can keep the fingerprint (3.1 round 5). */
export async function snippetHash(css: string): Promise<string> {
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(css)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** How a snippet's yes on this PC is kept (prefs.snippetsOkHere): its name and its fingerprint. */
export const snippetOk = async (name: string, css: string): Promise<string> => `${name}#${await snippetHash(css)}`;

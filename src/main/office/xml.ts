// The XML inside an Office file as a tree, and the parts of the file it names. Read only: no entity but the five XML has is
// followed, and nothing outside the file is ever opened.

import type { Pictures } from '../../shared/office-preview';
import { decodeXml, zipEntries, zipRead, type ZipEntry } from '../doc-text';
import { emfToSvg } from './emf';

export interface Node { n: string; a: Record<string, string>; c: Node[]; t: string }

const DEEP = 256;
export function readXml(xml: string): Node {
  const root: Node = { n: '', a: {}, c: [], t: '' };
  const open = [root];
  const tag = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!(?:"[^"]*"|[^>])*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m = tag.exec(xml); m; m = tag.exec(xml)) {
    const at = open[open.length - 1];
    if (m[6] !== undefined) at.t += decodeXml(m[6]);
    else if (m[1] !== undefined) at.t += m[1];
    else if (m[2] !== undefined) {
      if (open.length > 1 && at.n === m[2]) open.pop();
    } else if (m[3] !== undefined) {
      const node: Node = { n: m[3], a: {}, c: [], t: '' };
      for (const x of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.a[x[1]] = decodeXml(x[2] ?? x[3]);
      at.c.push(node);
      if (!m[5]) {
        if (open.length > DEEP) throw new Error('This document is nested too deeply to read.');
        open.push(node);
      }
    }
  }
  return root.c.find((c) => c.n) ?? root;
}

export const kid = (at: Node | undefined, name: string): Node | undefined => at?.c.find((c) => c.n === name);
export const kids = (at: Node | undefined, name: string): Node[] => at?.c.filter((c) => c.n === name) ?? [];
/** Down through one name after another. */
export const down = (at: Node | undefined, ...names: string[]): Node | undefined => names.reduce<Node | undefined>(kid, at);
/** The first of that name anywhere under it. */
export function find(at: Node | undefined, name: string): Node | undefined {
  for (const c of at?.c ?? []) {
    if (c.n === name) return c;
    const inside = find(c, name);
    if (inside) return inside;
  }
  return undefined;
}
export const num = (v: string | undefined): number | undefined => {
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : undefined;
};
/** Switched on, off, or not said: `<w:b/>`, `<w:b w:val="0"/>`. */
export const flag = (v: string | undefined): boolean => v === undefined || !/^(0|false|off|none)$/i.test(v);
export const hex = (v: string | undefined): string | undefined => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : undefined);
/** A font's name, with nothing in it that could end a style. */
export const fontName = (v: string | undefined): string | undefined => v?.replace(/[^\p{L}\p{N} _.&-]/gu, '').trim().slice(0, 60) || undefined;
export const EMU = 12700;

const KINDS: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };

/** The parts of an Office file, unpacked as they are asked for, within one budget for all of them. */
export class Parts {
  readonly pics: Pictures = {};
  private readonly byName: Map<string, ZipEntry>;
  private left = 160 * 1024 * 1024;
  constructor(private readonly buf: Buffer) {
    this.byName = new Map(zipEntries(buf).map((e) => [e.name, e]));
  }
  names(like: RegExp): string[] { return [...this.byName.keys()].filter((n) => like.test(n)); }
  has(name: string): boolean { return this.byName.has(name); }
  private async bytes(name: string): Promise<Buffer | null> {
    const e = this.byName.get(name);
    if (!e) return null;
    this.left -= e.size;
    if (this.left < 0) throw new Error('This document is too big to show here.');
    return zipRead(this.buf, e, 48 * 1024 * 1024);
  }
  async text(name: string): Promise<string | undefined> {
    return (await this.bytes(name))?.toString('utf8').replace(/^\ufeff/, '');
  }
  async xml(name: string): Promise<Node | undefined> {
    const s = await this.text(name);
    return s === undefined ? undefined : readXml(s);
  }
  /** What a part points to: id to the part's own name. Anything outside the file is left out. */
  async rels(name: string): Promise<Map<string, { type: string; to: string }>> {
    const cut = name.lastIndexOf('/');
    const from = name.slice(0, cut);
    const out = new Map<string, { type: string; to: string }>();
    for (const r of kids(await this.xml(`${from}/_rels/${name.slice(cut + 1)}.rels`), 'Relationship')) {
      if (r.a.TargetMode === 'External' || !r.a.Id) continue;
      const steps = r.a.Target?.startsWith('/') ? [] : from.split('/');
      for (const s of (r.a.Target ?? '').split('/')) if (s === '..') steps.pop(); else if (s && s !== '.') steps.push(s);
      out.set(r.a.Id, { type: r.a.Type?.split('/').pop() ?? '', to: steps.join('/') });
    }
    return out;
  }
  /** A picture carried inside the file, by its own name; undefined for a kind a page can't draw. */
  async pic(name: string | undefined): Promise<string | undefined> {
    if (name && /\.emf$/i.test(name) && this.byName.has(name)) {
      if (!this.pics[name]) {
        const svg = emfToSvg((await this.bytes(name))!);
        if (!svg) return undefined;
        this.pics[name] = { type: 'image/svg+xml', bytes: new Uint8Array(Buffer.from(svg)) };
      }
      return name;
    }
    const type = KINDS[name?.split('.').pop()?.toLowerCase() ?? ''];
    if (!name || !type || !this.byName.has(name)) return undefined;
    if (!this.pics[name]) this.pics[name] = { type, bytes: new Uint8Array((await this.bytes(name))!) };
    return name;
  }
}

/** The theme's colours by their names, and its two fonts. */
export interface Theme { colours: Record<string, string>; major?: string; minor?: string }
export function readTheme(theme: Node | undefined): Theme {
  const of = down(theme, 'a:themeElements');
  const colours: Record<string, string> = {};
  for (const c of kid(of, 'a:clrScheme')?.c ?? []) {
    const v = hex(kid(c, 'a:srgbClr')?.a.val) ?? hex(kid(c, 'a:sysClr')?.a.lastClr);
    if (v) colours[c.n.replace('a:', '')] = v;
  }
  const font = (which: string) => fontName(down(of, 'a:fontScheme', which, 'a:latin')?.a.typeface);
  return { colours, major: font('a:majorFont'), minor: font('a:minorFont') };
}

/** A colour made lighter (`tint` above 0) or darker, as Excel and Word say it. */
export function shaded(colour: string, tint: number): string {
  const parts = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  return `#${parts.map((p) => Math.round(Math.max(0, Math.min(255, tint < 0 ? p * (1 + tint) : p + (255 - p) * tint))).toString(16).padStart(2, '0')).join('')}`;
}

/** Brighter or dimmer the way PowerPoint does it: its lightness times one number and plus another. */
export function lit(colour: string, times: number, plus: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  l = Math.max(0, Math.min(1, l * times + plus));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2;
  const [R, G, B] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return `#${[R, G, B].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// A recipe from anywhere else (kept on this computer, sent between windows, written by an AI) read back safely: only what a
// recipe may hold, as long as it may be. Pure.

import { isFigureKind } from '../figure/spec';
import { KINDS } from './kinds';
import type { Recipe } from './made';
import type { Section } from './sections';
import { STYLES } from './styles';

export const PLAIN_RECIPE: Recipe = { kind: 'report', style: 'blueprint' };

const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : undefined);
const strs = (v: unknown, n: number, max: number): string[] | undefined => (Array.isArray(v) ? v.map((x) => str(x, max)).filter((x): x is string => !!x).slice(0, n) : undefined);
const map = <T>(v: unknown, one: (x: unknown) => T | undefined): Record<string, T> | undefined => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out = Object.entries(v).slice(0, 300).flatMap(([k, x]) => {
    const got = one(x);
    return got === undefined || k === '__proto__' ? [] : [[k.slice(0, 80), got] as const];
  });
  return out.length ? Object.fromEntries(out) : undefined;
};

const sections = (v: unknown): Section[] | undefined =>
  Array.isArray(v)
    ? v.slice(0, 40).flatMap((x: unknown): Section[] => {
        const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
        const title = str(o.title, 200);
        const words = strs(o.words, 400, 80);
        const take = Array.isArray(o.take) ? o.take.filter((n): n is number => Number.isInteger(n)).slice(0, 400) : [];
        return title && words ? [{ title, take, words, ...(o.as === 'steps' || o.as === 'bullets' ? { as: o.as } : {}), ...(o.own === true ? { own: true } : {}) }] : [];
      })
    : undefined;

export function cleanRecipe(raw: unknown): Recipe {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {
    kind: KINDS.some((k) => k.id === r.kind) ? r.kind : PLAIN_RECIPE.kind,
    style: STYLES.some((s) => s.id === r.style) ? r.style : PLAIN_RECIPE.style,
    brand: r.brand === true || undefined,
    day: r.day === true || undefined,
    title: str(r.title, 300),
    // Emptied on purpose is a choice: no words under the title.
    dek: r.dek === '' ? '' : str(r.dek, 800),
    sections: sections(r.sections),
    order: strs(r.order, 300, 80),
    hide: strs(r.hide, 300, 80),
    heads: map(r.heads, (x) => str(x, 300)),
    shown: map(r.shown, (x) => (x === 'plain' || isFigureKind(x) ? x : undefined)),
    says: map(r.says, (x) => str(x, 400)),
    points: map(r.points, (x) => strs(x, 8, 300)),
    short: strs(r.short, 8, 500),
    by: str(r.by, 120),
    forWhom: str(r.forWhom, 160),
    day0: str(r.day0, 60),
    number: str(r.number, 60),
    version: str(r.version, 40),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as unknown as Recipe;
}

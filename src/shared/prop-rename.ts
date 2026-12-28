// A property renamed, or one of its choices, everywhere it is written (9.0): in the notes, and in what the app keeps
// about them (views, kinds of note, rules). Pure: the words in, the words out. src/main/prop-book.ts does the files.

import { isMap, isScalar, isSeq } from 'yaml';
import { changeProps, frontMatterRange, readProps } from './frontmatter';
import type { TypeField } from './note-types';
import { kindKeyFor } from './relation-links';
import type { RulesFile } from './rules';
import type { ViewDef, ViewSort } from './views';

const low = (s: string) => s.trim().toLowerCase();
const nameOf = (p: { key: unknown }) => String((p.key as { value?: unknown })?.value ?? p.key);
const own = (props: Record<string, unknown>, key: string) => Object.keys(props).find((k) => low(k) === low(key));

/** The note with its property under another name, where it stood. `both`: it has one of that name already, so it is left
 *  as it is; null: it has no such property. A kind of link kept beside it goes along. */
export function renameProp(content: string, from: string, to: string): { text: string; was: string } | 'both' | null {
  const props = readProps(content);
  const was = own(props, from);
  if (was === undefined || was === to) return null;
  if (low(from) !== low(to) && own(props, to) !== undefined) return 'both';
  const text = changeProps(content, (doc) => {
    if (!isMap(doc.contents)) return;
    for (const p of doc.contents.items) {
      const name = nameOf(p);
      const next = name === was ? to : low(name) === low(kindKeyFor(was)) ? kindKeyFor(to) : null;
      if (next === null) continue;
      // The words change and what is written beside or above them stays.
      if (isScalar(p.key)) Object.assign(p.key, { value: next, source: undefined, type: undefined });
      else p.key = doc.createNode(next);
    }
  });
  return { text, was };
}

/** The note with one choice of a property written another way, on its own or in a list; null when it isn't there. */
export function renameChoice(content: string, key: string, from: string, to: string | null): string | null {
  const name = own(readProps(content), key);
  if (name === undefined) return null;
  let hit = false;
  const text = changeProps(content, (doc) => {
    const node = doc.get(name, true) as unknown;
    if (isScalar(node) && low(String(node.value ?? '')) === low(from)) {
      hit = true;
      if (to === null) doc.delete(name);
      else node.value = to;
    } else if (isSeq(node)) {
      const has = (v: string) => node.items.some((i) => isScalar(i) && low(String(i.value ?? '')) === low(v));
      if (!has(from)) return;
      hit = true;
      const twice = to === null || (low(to) !== low(from) && has(to));
      node.items = node.items.filter((i) => !(twice && isScalar(i) && low(String(i.value ?? '')) === low(from)));
      for (const i of node.items) if (isScalar(i) && low(String(i.value ?? '')) === low(from)) i.value = to;
      if (!node.items.length) doc.delete(name);
    }
  });
  return hit ? text : null;
}

// ── The same in a note's words: "Status:: Draft", a list the app fills in, a button ──

const esc = (w: string) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w-]*)/;
const TESTS = String.raw`(?=\s*(?:>=|<=|!=|[<>=≥≤≠])|\s+(?:is|isn't|contains|has|includes|does|doesn't|not|at|after|before|more|less|equals|exists|missing)\b)`;

/** Each line of a note's words with what it stands in: '' for words, 'query' or 'button' for the app's own blocks. Code is
 *  never touched. */
function inWords(content: string, change: (line: string, block: '' | 'query' | 'button') => string): string {
  const start = frontMatterRange(content)?.to ?? 0;
  let fence: { mark: string; name: string } | null = null;
  const lines = content.slice(start).split('\n').map((line) => {
    const mark = FENCE.exec(line);
    if (fence) {
      if (mark && mark[1].startsWith(fence.mark) && !mark[2]) fence = null;
      else if (fence.name === 'query' || fence.name === 'button') return change(line, fence.name);
      return line;
    }
    if (mark) {
      fence = { mark: mark[1], name: mark[2].toLowerCase() };
      return line;
    }
    return change(line, '');
  });
  return content.slice(0, start) + lines.join('\n');
}
/** Where a field is written in a line of words: on its own, after a bullet, or in brackets; never inside `code`. */
const fieldAt = (name: string) => new RegExp(String.raw`(^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?|[[(])(${esc(name)})(?=::)`, 'giu');
const outsideCode = (line: string, change: (part: string) => string) => line.split(/(`[^`\n]*`)/).map((part, i) => (i % 2 ? part : change(part))).join('');

export function renameInWords(content: string, from: string, to: string): string {
  if (!content.toLowerCase().includes(low(from))) return content;
  const field = fieldAt(from);
  const asked = new RegExp(String.raw`^(\s*(?:where|and|if)\s+(?:.*?\s(?:and|or)\s+)?)${esc(from)}${TESTS}`, 'iu');
  const key = esc(from);
  return inWords(content, (line, block) => {
    if (block === 'button') return line.replace(new RegExp(String.raw`^(\s*set\s*:\s*)${key}(?=\s*(?:=|:|\bto\b))`, 'iu'), (_, a: string) => a + to);
    if (!block) return line.includes('::') ? outsideCode(line, (part) => part.replace(field, (_, a: string) => a + to)) : line;
    let out = line.replace(new RegExp(String.raw`^(\s*(?:sort|order|group)\s+by\s+)${key}(?=\s*$|\s+(?:asc|desc|reverse|newest|oldest))`, 'iu'), (_, a: string) => a + to);
    out = out.replace(new RegExp(String.raw`^(\s*(?:where|and|if)\s+no\s+|\s*ai\s+)${key}(?=\s*$|\s*:)`, 'iu'), (_, a: string) => a + to);
    out = out.replace(/^(\s*(?:fields|columns|with)\s+)(.+)$/iu, (_, a: string, list: string) => a + list.replace(/[^,]+/g, (one) => (low(one) === low(from) ? one.replace(one.trim(), to) : one)));
    // "where stage is x and stage is not y": each is found in turn.
    for (let i = 0; i < 6 && low(from) !== low(to) && asked.test(out); i++) out = out.replace(asked, (_, a: string) => a + to);
    return out;
  });
}

export function renameChoiceInWords(content: string, key: string, from: string, to: string): string {
  if (!content.toLowerCase().includes(low(from))) return content;
  const [k, was] = [esc(key), esc(from)];
  return inWords(content, (line, block) => {
    if (block === 'button') return line.replace(new RegExp(String.raw`^(\s*set\s*:\s*${k}\s*(?:=|:|\bto\b)\s*)${was}(?=\s*$)`, 'iu'), (_, a: string) => a + to);
    if (block) return line.replace(new RegExp(String.raw`(\b${k}\s+(?:is\s+not|isn't|is|=|==|!=|equals)\s+["“']?)${was}(?=["”']?(?:\s*$|\s+(?:and|or)\s))`, 'giu'), (_, a: string) => a + to);
    if (!line.includes('::')) return line;
    return outsideCode(line, (part) => part.replace(new RegExp(String.raw`(^[ \t]*(?:[-*+][ \t]+)?${k}::[ \t]*)${was}(?=[ \t]*$)`, 'iu'), (_, a: string) => a + to).replace(new RegExp(String.raw`([[(]${k}::[ \t]*)${was}(?=[ \t]*[\])])`, 'giu'), (_, a: string) => a + to));
  });
}

/** A formula with a property under its new name: "price * qty", note["unit price"]. Words in quotes are left alone. */
export function renameInFormula(src: string, from: string, to: string): string {
  const plain = /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(to) && !/^(?:and|or|not|true|false|null|file|note|formula|this)$/i.test(to);
  const quoted = JSON.stringify(to);
  let out = '';
  for (let i = 0; i < src.length; ) {
    const inBox = /^note\s*\[\s*(["'])(.*?)\1\s*\]/i.exec(src.slice(i));
    const before = out.trimEnd().at(-1);
    if (inBox && !/[\p{L}\p{N}_$.]/u.test(out.at(-1) ?? '')) {
      out += low(inBox[2]) === low(from) ? `note[${quoted}]` : inBox[0];
      i += inBox[0].length;
      continue;
    }
    const text = /^(["'])(?:\\.|(?!\1).)*\1/.exec(src.slice(i));
    if (text) {
      out += text[0];
      i += text[0].length;
      continue;
    }
    const word = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(src.slice(i));
    if (!word) {
      out += src[i++];
      continue;
    }
    i += word[0].length;
    const called = /^\s*\(/.test(src.slice(i));
    const ofNote = /\bnote\s*\.\s*$/i.test(out);
    if (low(word[0]) !== low(from) || called || (before === '.' && !ofNote)) out += word[0];
    else if (plain) out += to;
    else out = `${ofNote ? out.replace(/\bnote\s*\.\s*$/i, '') : out}note[${quoted}]`;
  }
  return out;
}

const swapIn = (from: string, to: string) => (v: string) => (low(v) === low(from) ? to : v);
const keys = <T,>(o: Record<string, T> | undefined, swap: (k: string) => string): Record<string, T> => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [swap(k), v]));

/** A view that names the property, with its new name. The same object when it doesn't. */
export function renameInView(def: ViewDef, from: string, to: string): ViewDef {
  const swap = swapIn(from, to);
  const one = (v: string | undefined) => (v === undefined ? undefined : swap(v));
  const sort = (s: ViewSort | undefined) => (s ? { ...s, prop: swap(s.prop) } : undefined);
  const put = <K extends keyof ViewDef>(k: K, v: ViewDef[K]) => (def[k] === undefined ? {} : { [k]: v });
  const next: ViewDef = {
    ...def,
    columns: [...new Set(def.columns.map(swap))],
    cardProps: [...new Set(def.cardProps.map(swap))],
    ...put('groupBy', one(def.groupBy)),
    ...put('dateProp', one(def.dateProp)),
    ...put('endProp', one(def.endProp)),
    ...put('placeProp', one(def.placeProp)),
    ...put('cover', one(def.cover)),
    ...put('sort', sort(def.sort)),
    ...put('sorts', def.sorts?.map((s) => sort(s)!)),
    ...put('sectionBy', sort(def.sectionBy)),
    ...put('chart', def.chart && { ...def.chart, by: swap(def.chart.by), measure: swap(def.chart.measure), ...(def.chart.target ? { target: swap(def.chart.target) } : {}) }),
    ...put('form', def.form && { ...def.form, ...(def.form.hidden ? { hidden: def.form.hidden.map(swap) } : {}), ...(def.form.required ? { required: def.form.required.map(swap) } : {}) }),
    ...put('properties', def.properties && keys(def.properties, swap)),
    ...put('board', def.board && { ...def.board, ...(def.board.totalProp ? { totalProp: swap(def.board.totalProp) } : {}), ...(def.board.cardFields ? { cardFields: def.board.cardFields.map(swap) } : {}), ...(def.board.lanesBy ? { lanesBy: swap(def.board.lanesBy) } : {}) }),
    filters: def.filters.map((f) => (f.op === 'matches' ? { ...f, value: renameInFormula(f.value ?? '', from, to) } : { ...f, prop: swap(f.prop) })),
    formulas: Object.fromEntries(Object.entries(def.formulas).map(([k, v]) => [k, renameInFormula(v, from, to)])),
    // What a rollup reads is on the notes it links to; those had their property renamed too.
    rollups: Object.fromEntries(Object.entries(def.rollups).map(([k, v]) => [k, { ...v, relation: swap(v.relation), field: swap(v.field) }])),
    summaries: keys(def.summaries, swap),
    // A heading given by hand stays; one that only said the old name would now be wrong.
    labels: Object.fromEntries(Object.entries(def.labels).filter(([k, v]) => low(k) !== low(from) || low(v) !== low(from)).map(([k, v]) => [swap(k), v])),
  };
  return JSON.stringify(next) === JSON.stringify(def) ? def : next;
}

/** A view that names a choice of the property, with its new words. */
export function renameChoiceInView(def: ViewDef, key: string, from: string, to: string): ViewDef {
  const swap = swapIn(from, to);
  const is = (k: string | undefined) => !!k && low(k) === low(key);
  const grouped = is(def.groupBy);
  const next: ViewDef = {
    ...def,
    filters: def.filters.map((f) => (is(f.prop) && (f.op === 'is' || f.op === 'is-not') && f.value !== undefined ? { ...f, value: swap(f.value) } : f)),
    ...(grouped
      ? {
          groupOrder: def.groupOrder.map(swap),
          hiddenGroups: def.hiddenGroups.map((g) => swap(g).toLowerCase()),
          collapsedGroups: def.collapsedGroups.map((g) => swap(g).toLowerCase()),
          ...(def.board ? { board: { ...def.board, ...(def.board.colors ? { colors: keys(def.board.colors, (k) => swap(k).toLowerCase()) } : {}), ...(def.board.limits ? { limits: keys(def.board.limits, (k) => swap(k).toLowerCase()) } : {}), ...(def.board.order ? { order: keys(def.board.order, (k) => swap(k).toLowerCase()) } : {}) } } : {}),
        }
      : {}),
  };
  return JSON.stringify(next) === JSON.stringify(def) ? def : next;
}

/** The rules that watch or set the property. */
export function renameInRules(file: RulesFile, from: string, to: string): RulesFile {
  const swap = swapIn(from, to);
  let hit = false;
  const rules = file.rules.map((r) => {
    const next = { ...r, ...('propKey' in r ? { propKey: swap(r.propKey) } : {}), ...('setKey' in r ? { setKey: swap(r.setKey) } : {}) };
    if (JSON.stringify(next) === JSON.stringify(r)) return r;
    hit = true;
    return next as typeof r;
  });
  return hit ? { ...file, rules } : file;
}

/** The rules that wait for a choice of the property, or set it. */
export function renameChoiceInRules(file: RulesFile, key: string, from: string, to: string): RulesFile {
  const swap = swapIn(from, to);
  let hit = false;
  const rules = file.rules.map((r) => {
    const next = {
      ...r,
      ...('propValue' in r && r.propValue !== undefined && low(r.propKey) === low(key) ? { propValue: swap(r.propValue) } : {}),
      ...('setValue' in r && low(r.setKey) === low(key) ? { setValue: swap(r.setValue) } : {}),
    };
    if (JSON.stringify(next) === JSON.stringify(r)) return r;
    hit = true;
    return next as typeof r;
  });
  return hit ? { ...file, rules } : file;
}

/** The fields a kind of note starts with. Null when it has no field of that name. */
export function renameInFields(fields: readonly TypeField[], from: string, to: string): TypeField[] | null {
  if (!fields.some((f) => low(f.key) === low(from)) || (low(from) !== low(to) && fields.some((f) => low(f.key) === low(to)))) return null;
  return fields.map((f) => (low(f.key) === low(from) ? { ...f, key: to } : f));
}
export function renameChoiceInFields(fields: readonly TypeField[], key: string, from: string, to: string): TypeField[] | null {
  const swap = swapIn(from, to);
  if (!fields.some((f) => low(f.key) === low(key) && f.options?.some((o) => low(o) === low(from)))) return null;
  return fields.map((f) => (low(f.key) === low(key) && f.options ? { ...f, options: [...new Set(f.options.map(swap))], ...(f.initial !== undefined ? { initial: swap(f.initial) } : {}) } : f));
}

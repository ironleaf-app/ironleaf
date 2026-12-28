// A tool call checked against the tool's own schema before it runs: what the model wrote, ready to use, or a sentence
// telling it what to put right. It loads nothing, so any part of the app can call it. (The model library has a checker
// too, but it can only be loaded in the background and answers in code.)

import type { ToolSpec } from './types';

type Group = Record<string, unknown>;

const isGroup = (v: unknown): v is Group => !!v && typeof v === 'object' && !Array.isArray(v);
const kindOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isType = (v: unknown, type: string): boolean => (type === 'integer' ? Number.isInteger(v) : type === 'number' ? Number.isFinite(v) : kindOf(v) === type);
const typesOf = (schema: Group): string[] => (Array.isArray(schema.type) ? schema.type : [schema.type]).filter((t): t is string => typeof t === 'string');
const listOf = (schema: Group): unknown[] | null => (Array.isArray(schema.enum) ? schema.enum : Object.hasOwn(schema, 'const') ? [schema.const] : null);

const TYPE_WORDS: Record<string, string> = { string: 'text', number: 'a number', integer: 'a whole number', boolean: 'true or false', array: 'a list', object: 'a group of named values', null: 'null' };
const and = (words: string[], last = 'and'): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} ${last} ${words[words.length - 1]}`);
const names = (keys: string[]): string => and(keys.slice(0, 12).map((k) => `\`${k}\``));

/** What a value should be, in words: "text", "one of "append", "prepend" or "replace"", "a list of text". */
function wanted(schema: Group): string {
  const list = listOf(schema);
  if (list?.length) return `${list.length > 1 ? 'one of ' : ''}${and(list.map((v) => JSON.stringify(v)), 'or')}`;
  const types = typesOf(schema);
  if (types.length === 1 && types[0] === 'array' && isGroup(schema.items) && typesOf(schema.items)[0] === 'string') return 'a list of text';
  return and(types.map((t) => TYPE_WORDS[t] ?? t), 'or') || 'a value';
}

/** What an argument is for: its choices, else the first words of its description, else its type. */
function purpose(schema: Group): string {
  if (listOf(schema)?.length) return wanted(schema);
  const first = String(schema.description ?? '').split(/\s*(?:[;:(]|\.(?:\s|$)|,?\s(?:e\.g\.|for example\b))/)[0].trim();
  return first && first.length <= 120 ? first.replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase()) : '';
}

/** What the model sent, short enough to repeat back. */
function said(v: unknown): string {
  if (typeof v === 'string') return v.length <= 40 && !v.includes('\n') ? JSON.stringify(v) : 'text';
  return v !== null && typeof v === 'object' ? TYPE_WORDS[kindOf(v)] : String(v);
}

/** The value as the type wants it, where what was meant is plain ("5" for a number); otherwise undefined. */
function toType(v: unknown, type: string, schema: Group): unknown {
  if (isType(v, type)) return v;
  if (type === 'string' && (typeof v === 'number' || typeof v === 'boolean')) return String(v);
  if ((type === 'number' || type === 'integer') && typeof v === 'string' && v.trim() && isType(Number(v), type)) return Number(v);
  if (type === 'boolean' && typeof v === 'string' && /^\s*(?:true|false)\s*$/i.test(v)) return v.trim().toLowerCase() === 'true';
  // A list or a group written as JSON inside text.
  if ((type === 'array' || type === 'object') && typeof v === 'string' && /^\s*[[{]/.test(v)) {
    try {
      const inside: unknown = JSON.parse(v);
      if (isType(inside, type)) return inside;
    } catch {}
  }
  // One thing where a list is wanted is a list of one. Text with a comma may be several, so that is asked for again.
  if (type === 'array' && v !== null && !(typeof v === 'string' && /[,;\n]/.test(v))) {
    const of = isGroup(schema.items) ? typesOf(schema.items) : [];
    if (!of.length || of.some((t) => isType(v, t))) return [v];
  }
  return undefined;
}

const plainOption = (s: string): string => s.trim().toLowerCase().replace(/[\s_-]+/g, ' ');

/** One value against its schema: the value to use, with a sentence added to `wrong` for each thing to put right. `at` is
 *  where it is, in words ("`task` in item 2 of `tasks`"). Lists and groups are put right where they stand. */
function fit(tool: string, value: unknown, schema: Group, at: string, wrong: string[]): unknown {
  for (const key of ['anyOf', 'oneOf']) {
    const ways = Array.isArray(schema[key]) ? (schema[key] as unknown[]).filter(isGroup) : [];
    if (!ways.length) continue;
    // The way that takes it as it stands comes before one that would have to change it.
    const asIs = ways.filter((w) => !typesOf(w).length || typesOf(w).some((t) => isType(value, t)));
    for (const way of [...asIs, ...ways]) {
      const trial: string[] = [];
      const fitted = fit(tool, structuredClone(value), way, at, trial);
      if (!trial.length) return fitted;
    }
    wrong.push(`${tool} takes ${at} as ${and([...new Set(ways.map(wanted))], 'or')}. You sent ${said(value)}.`);
    return value;
  }

  const types = typesOf(schema);
  let v = value;
  if (types.length && !types.some((t) => isType(v, t))) {
    v = types.map((t) => toType(value, t, schema)).find((x) => x !== undefined);
    if (v === undefined) {
      wrong.push(`${tool} takes ${at} as ${wanted(schema)}. You sent ${said(value)}.`);
      return value;
    }
  }

  const list = listOf(schema);
  if (list && !list.includes(v)) {
    const near = typeof v === 'string' ? list.filter((o) => typeof o === 'string' && plainOption(o) === plainOption(v as string)) : [];
    if (near.length !== 1) {
      wrong.push(`${tool} takes ${at} as ${wanted(schema)}. You sent ${said(value)}.`);
      return value;
    }
    v = near[0];
  }

  if (typeof v === 'number') {
    if (typeof schema.minimum === 'number' && v < schema.minimum) wrong.push(`${tool} takes ${at} of ${schema.minimum} or more. You sent ${v}.`);
    if (typeof schema.maximum === 'number' && v > schema.maximum) wrong.push(`${tool} takes ${at} of ${schema.maximum} or less. You sent ${v}.`);
  }
  if (Array.isArray(v)) {
    if (typeof schema.minItems === 'number' && v.length < schema.minItems) wrong.push(`${tool} needs at least ${schema.minItems} in ${at}. You sent ${v.length || 'none'}.`);
    if (typeof schema.maxItems === 'number' && v.length > schema.maxItems) wrong.push(`${tool} takes at most ${schema.maxItems} in ${at}. You sent ${v.length}: send the rest in another call.`);
    if (isGroup(schema.items)) for (let i = 0; i < v.length; i++) v[i] = fit(tool, v[i], schema.items, `item ${i + 1} of ${at}`, wrong);
  } else if (isGroup(v)) fitGroup(tool, v, schema, at, wrong);
  return v;
}

function fitGroup(tool: string, sent: Group, schema: Group, at: string, wrong: string[]): void {
  const props = isGroup(schema.properties) ? schema.properties : {};
  const known = (key: string): boolean => Object.hasOwn(props, key) && isGroup(props[key]);
  const required = (Array.isArray(schema.required) ? schema.required : []).filter((k): k is string => typeof k === 'string');
  const inside = at ? ` in ${at}` : '';
  const there = at ? ' there' : '';

  // Nothing said is the same as left out, unless the argument takes null or empty text.
  for (const key of Object.keys(sent)) {
    const v = sent[key];
    if (!known(key)) {
      if (schema.additionalProperties === false && (v === null || v === '' || (typeof v === 'object' && !Object.keys(v).length))) delete sent[key];
      continue;
    }
    const s = props[key] as Group;
    const types = typesOf(s);
    if (v === null && types.length && !types.includes('null')) delete sent[key];
    else if (v === '' && types.length && !types.includes('string') && !required.includes(key)) delete sent[key];
    else if (v === '' && listOf(s) && !listOf(s)!.includes('') && !required.includes(key)) delete sent[key];
  }

  const missing = required.filter((k) => !Object.hasOwn(sent, k));
  const strange = schema.additionalProperties === false ? Object.keys(sent).filter((k) => !known(k)) : [];
  if (missing.length) {
    const s = (k: string): Group => (known(k) ? (props[k] as Group) : {});
    const what = missing.length === 1 && purpose(s(missing[0])) ? `\`${missing[0]}\`${inside}, ${purpose(s(missing[0]))}` : `${and(missing.map((k) => `\`${k}\` (${purpose(s(k)) || wanted(s(k))})`))}${inside}`;
    wrong.push(`${tool} needs ${what}. You sent ${names(Object.keys(sent)) || 'nothing'}${there}.`);
  } else if (strange.length && Object.keys(props).length) wrong.push(`${tool} doesn't take ${names(strange)}${inside}. It takes ${names(Object.keys(props))}${there}.`);
  // A tool that takes nothing does the same whatever is sent with it.
  else for (const key of strange) delete sent[key];

  for (const key of Object.keys(sent)) if (known(key)) sent[key] = fit(tool, sent[key], props[key] as Group, `\`${key}\`${inside}`, wrong);
}

/** The most to say at once: enough to put right in one go. */
const MOST = 4;

/**
 * What a call may be run with, or what is wrong with it, in a sentence for the model ("read_note needs `path`, a note's
 * path. You sent `note`."). Slips whose meaning is plain are put right ("5" for a number, `null` for something left out).
 */
export function checkArguments(spec: ToolSpec, json: string): { args: Record<string, unknown> } | { problem: string } {
  let sent: unknown;
  try {
    sent = JSON.parse(json.trim() || '{}');
    // Some models write the whole of it as JSON inside text.
    if (typeof sent === 'string') sent = JSON.parse(sent.trim() || '{}');
  } catch {
    return { problem: `The arguments for ${spec.name} were not complete JSON, so nothing was done. Send the whole call again.` };
  }
  if (!isGroup(sent)) return { problem: `${spec.name} takes its arguments by name, in one JSON object. You sent ${said(sent)}.` };
  const wrong: string[] = [];
  fitGroup(spec.name, sent, spec.parameters, '', wrong);
  if (!wrong.length) return { args: sent };
  const more = wrong.length - MOST;
  return { problem: `${wrong.slice(0, MOST).join(' ')}${more > 0 ? ` ${more} more ${more === 1 ? 'thing is' : 'things are'} wrong after that.` : ''}` };
}

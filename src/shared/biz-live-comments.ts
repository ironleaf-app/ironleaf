type Fields = Record<string, unknown>;

const object = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Apply changes against the previous view and preserve fields the editor does not edit. */
function fields(base: Fields, mine: Fields, theirs: Fields): Fields {
  const names = [...new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])];
  return Object.fromEntries(names.flatMap((name) => {
    const b = Object.hasOwn(base, name) ? base[name] : undefined;
    const m = Object.hasOwn(mine, name) ? mine[name] : undefined;
    const t = Object.hasOwn(theirs, name) ? theirs[name] : undefined;
    const value = equal(m, b) ? t : m;
    return value === undefined ? [] : [[name, value]];
  }));
}

function indexed(raw: unknown): Map<string, Fields> {
  const result = new Map<string, Fields>();
  if (Array.isArray(raw)) for (const item of raw) {
    const value = object(item);
    if (typeof value.id === 'string') result.set(value.id, value);
  }
  return result;
}

function unchanged(known: unknown, complete: unknown): boolean {
  if (equal(known, complete)) return true;
  if (Array.isArray(known) && Array.isArray(complete)) return known.length === complete.length && known.every((value, index) => unchanged(value, complete[index]));
  if (!known || !complete || typeof known !== 'object' || typeof complete !== 'object' || Array.isArray(known) || Array.isArray(complete)) return false;
  return Object.entries(known).every(([key, value]) => Object.hasOwn(complete, key) && unchanged(value, object(complete)[key]));
}

function lists(base: unknown, mine: unknown, theirs: unknown, combine: (b: Fields, m: Fields, t: Fields) => Fields): Fields[] {
  const b = indexed(base);
  const m = indexed(mine);
  const t = indexed(theirs);
  const out: Fields[] = [];
  for (const id of new Set([...t.keys(), ...m.keys()])) {
    const before = b.get(id);
    const local = m.get(id);
    const remote = t.get(id);
    if (local && remote) out.push(combine(before ?? {}, local, remote));
    else if (local && !unchanged(before, local)) out.push(local);
    else if (remote && !unchanged(before, remote)) out.push(remote);
  }
  return out;
}

export function mergeCommentSidecar(base: unknown, mine: unknown, theirs: unknown): Fields {
  const b = object(base);
  const m = object(mine);
  const t = object(theirs);
  return {
    ...fields(b, m, t),
    version: 1,
    threads: lists(b.threads, m.threads, t.threads, (previous, local, remote) => ({
      ...fields(previous, local, remote),
      anchor: fields(object(previous.anchor), object(local.anchor), object(remote.anchor)),
      messages: lists(previous.messages, local.messages, remote.messages, fields),
    })),
  };
}

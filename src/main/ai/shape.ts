// A tool's fields written out the short way, as a TypeScript type: a model reads it as well as a JSON Schema, in about a
// third of the words. Used where an action is described in passing (a job's guide), never where a service needs a schema.

interface Schema {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  properties?: Record<string, Schema>;
  required?: readonly string[];
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
}

const TYPES: Record<string, string> = { string: 'string', number: 'number', integer: 'number', boolean: 'boolean', null: 'null', object: 'object', array: 'array' };

function typeOf(s: Schema | undefined, notes: number): string {
  if (!s || typeof s !== 'object') return 'any';
  if (Array.isArray(s.enum)) return s.enum.map((v) => JSON.stringify(v)).join(' | ');
  const either = s.anyOf ?? s.oneOf;
  if (either) return either.map((x) => typeOf(x, notes)).join(' | ');
  if (Array.isArray(s.type)) return s.type.map((t) => typeOf({ ...s, type: t }, notes)).join(' | ');
  if (s.type === 'array') {
    const of = typeOf(s.items, notes);
    return /[|]/.test(of) && !of.startsWith('{') ? `(${of})[]` : `${of}[]`;
  }
  if (s.type === 'object' || s.properties) return s.properties && Object.keys(s.properties).length ? fieldsOf(s, notes) : 'object';
  return TYPES[s.type ?? ''] ?? 'any';
}

/** An object's fields, each with its type and a few words on what goes in it. */
export function fieldsOf(s: Schema, notes = 140): string {
  const must = new Set(s.required ?? []);
  const parts = Object.entries(s.properties ?? {}).map(([name, f]) => {
    const said = notes ? (f.description ?? '').replace(/\*\//g, '').replace(/\s+/g, ' ').trim() : '';
    const short = said.length > notes ? `${said.slice(0, notes).replace(/\s+\S*$/, '')}…` : said;
    return `${name}${must.has(name) ? '' : '?'}: ${typeOf(f, notes)}${short ? ` /* ${short} */` : ''}`;
  });
  return parts.length ? `{ ${parts.join('; ')} }` : '{}';
}

/** An action with what it takes and what it is for, on a line or two. */
export function actionLine(t: { name: string; description?: string; parameters: Record<string, unknown> }, most = 420): string {
  const what = (t.description ?? '').replace(/\s+/g, ' ').trim();
  return `- ${t.name} ${fieldsOf(t.parameters as Schema)}${what ? `\n  ${what.length > most ? `${what.slice(0, most).replace(/\s+\S*$/, '')}…` : what}` : ''}`;
}

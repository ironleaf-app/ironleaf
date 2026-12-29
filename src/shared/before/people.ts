// SPDX-License-Identifier: AGPL-3.0-or-later
// Who somebody is, as their own note says it, in words that can stand after their name. Pure.

const str = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '').replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').trim();

/** "the electrician", "the manager at Lane Cafe"; undefined when their note doesn't say it shortly. */
export function whatIs(props: Record<string, unknown> | undefined): string | undefined {
  const role = str(props?.role ?? props?.position ?? props?.job).replace(/[.\s]+$/, '');
  const at = str(props?.org ?? props?.organisation ?? props?.organization ?? props?.company).replace(/[.\s]+$/, '');
  if (role.split(/\s+/).length > 6 || at.split(/\s+/).length > 5 || /[\n|;:]/.test(role + at)) return undefined;
  // "Site Manager" is written down as a title and said as a word; "IT", "CEO" stay.
  const said = role.replace(/\p{Lu}\p{Ll}+/gu, (w) => w.toLocaleLowerCase('en-AU'));
  const the = !said || /^(?:the|a|an|our|my|his|her|their|your|owns|runs|works)\b/i.test(said) ? said : `the ${said}`;
  if (!the) return at ? `from ${at}` : undefined;
  return at && !role.toLowerCase().includes(at.toLowerCase()) ? `${the} at ${at}` : the;
}
/** The names a page's own details say it is for: "[[Mia Chen]]", "Mia Chen <mia@example.com>, Jo". */
export const sentTo = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v]).flatMap((x) => (typeof x === 'string' ? x.split(/\s*[,;]\s*/) : [])).map((x) => str(x).replace(/\s*<[^>]*>/, '').replace(/^["']|["']$/g, '').trim()).filter((x) => x && !x.includes('@') && x.length < 60);

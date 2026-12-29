// A person's name in the two halves a form asks for.

const PARTICLES = /^(?:van|von|de|da|di|del|della|der|den|la|le|du|bin|al|st)$/i;
/** Its last word, with the little words that belong to it, is the family name. */
export function namePartsOf(name: string): { first: string; last: string } {
  const w = name.trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return { first: w[0] ?? '', last: '' };
  let at = w.length - 1;
  while (at > 1 && PARTICLES.test(w[at - 1])) at--;
  return { first: w.slice(0, at).join(' '), last: w.slice(at).join(' ') };
}

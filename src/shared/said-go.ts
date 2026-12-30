// A bare go-ahead, or a bare no, to what was offered last ("do it", "yes please", "nah leave it"). Read the same way by
// the chat, which carries out what waits without asking any AI, and by the assistant.

/** A bare go-ahead for what was last offered ("go do it", "yes", "make the changes"), not a new question. */
export function saysGo(asked: string): boolean {
  const t = asked.trim().toLowerCase().replace(/[.!…\s]+$/, '');
  if (!t || t.length > 60 || t.includes('?')) return false;
  const lead = '(?:(?:ok(?:ay)?|yes|yep|yeah|yup|sure|great|perfect|cool|right|good|alright|please)[,.!\\s]+)*';
  const core = '(?:go(?: ahead| for it| on| do it| and do it)?|(?:just )?do (?:it|that|them|both|all of (?:it|them)|the lot)|make (?:it|them|those|the changes?)|apply (?:it|them|those|the changes?)|proceed|please do|yes please|(?:just )?(?:fix|sort|add|save|send|change|update|delete|bin|remove|move|get rid of) (?:it|that|them|those|these|both)|both|all of (?:it|them)|ok(?:ay)?|yes|yep|yeah|yup|sure)';
  const tail = '(?:[,.\\s]+(?:all|please|now|then|thanks|mate|all of (?:it|them)))*';
  return new RegExp(`^${lead}${core}${tail}$`).test(t);
}

/** A bare no to what was last offered ("no", "leave it", "nah don't"). */
export function saysNo(asked: string): boolean {
  const t = asked.trim().toLowerCase().replace(/[.!…\s]+$/, '');
  return /^(?:(?:no+|nah|nope|actually|ok(?:ay)?)[,.\s]+)*(?:no+|nah|nope|no thanks?(?: you)?|don['’]?t(?: do (?:it|that))?|leave (?:it|them|that|those|everything)(?: (?:alone|there|as (?:it is|they are)))?|forget (?:it|that)|cancel(?: (?:it|that))?|never ?mind)$/.test(t);
}

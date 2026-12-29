// A decision that took the place of an older one, said after it: "… (instead of “…”, settled on 1 December in [[…]])". Pure.

const INSTEAD = /\s*\(instead of “([^”]+)”, settled [^()]*\)/;

export function splitInstead(words: string): { words: string; instead?: string } {
  const m = INSTEAD.exec(words);
  return m ? { words: `${words.slice(0, m.index)}${words.slice(m.index + m[0].length)}`.trim(), instead: m[1] } : { words };
}
/** `on`: "on 1 December". `note`: the note the older one stands in, by its name. */
export const insteadOf = (old: string, on: string, note: string): string => ` (instead of “${old.replace(/[“”]/g, '"')}”, settled ${on} in [[${note}]])`;

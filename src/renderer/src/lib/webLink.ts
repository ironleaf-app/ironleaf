// A web address as people write one: "example.com", a whole one, or one inside a Markdown link.

/** The address to open, or null when the words are none. */
export function linkOf(words: string): string | null {
  const s = words.trim().replace(/^<|>$/g, '');
  return /\]\((https?:\/\/[^)\s]+)\)/.exec(s)?.[1] ?? (/^https?:\/\//i.test(s) ? s : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? `https://${s}` : null);
}

/** Where it goes, in short: "example.com". */
export const siteOf = (href: string) => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch { return href; } };

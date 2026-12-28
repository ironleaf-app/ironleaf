/** A file's name without its ending. */
export const bareName = (name: string): string => name.replace(/\.[^.]+$/, '');
/** The same, to be read: a name written with underscores for spaces is words, and goes to the next line between them, and
 *  a day in it is said as one ("2026-11-12" is "12 Nov 2026"). */
export const saidName = (name: string): string =>
  bareName(name)
    .replace(/_+/g, ' ')
    .replace(/(?<![\d-])(20\d\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\d-])/g, (_, y, m, d) => new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }))
    .trim() || bareName(name);

/** A name in a narrow list: it goes to the next line after a dash, a dot or an underscore, never in the middle of a word. */
export const breakable = (name: string): string => name.replace(/_+/g, ' ').replace(/([-–.])(?=[^\s\d-])/g, '$1\u200b');

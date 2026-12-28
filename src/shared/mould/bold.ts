// SPDX-License-Identifier: AGPL-3.0-or-later
// A line wholly in bold: a heading in all but name. Pure.

const BOLD_LINE = /^ {0,3}(?:\*\*|__)([^*_\s](?:.{0,68}?[^*_\s])?)(?:\*\*|__)\s*:?\s*$/;
/** What such a line says, or null when it isn't one. */
export const boldLine = (l: string): string | null => (/[.!?](?:\*\*|__)/.test(l) ? null : (BOLD_LINE.exec(l)?.[1].replace(/:$/, '') ?? null));

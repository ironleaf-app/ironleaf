// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Words with line breaks the AI wrote as the two characters "\n" made into real line breaks (12 Dec 2026: canvas cards
 * read "Critical Dependencies\n* Owner: …"). Words holding a Windows path or a double backslash are left alone. With no
 * real break, no code and no other backslash, every written "\n" is a break; otherwise only one that leads into a
 * list, a number, a heading, a capital or the end.
 */
export function cardLines(text: string): string {
  if (!text || !text.includes('\\n')) return text;
  if (/(?:^|[\s(`'"])[A-Za-z]:\\/.test(text) || text.includes('\\\\')) return text;
  if (!text.includes('\n') && !text.includes('`') && !/\\(?!n)/.test(text)) return text.replace(/\\n/g, '\n');
  return text.replace(/(?<!`[^`\n]*)\\n(?=[\s*\-#>\d\[A-Z(]|$)/g, '\n');
}

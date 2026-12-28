// An answer's words without its Markdown, for pasting into a message: paragraphs and list items on lines of their own.

import { renderMarkdown } from './markdownRender';

export function plainWords(md: string): string {
  const body = new DOMParser().parseFromString(renderMarkdown(md, {}), 'text/html').body;
  for (const li of body.querySelectorAll('li')) li.prepend('- ');
  for (const block of body.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, tr')) block.append('\n');
  for (const cell of body.querySelectorAll('td, th')) cell.append('  ');
  return (body.textContent ?? '').replace(/(?<![ \t])[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

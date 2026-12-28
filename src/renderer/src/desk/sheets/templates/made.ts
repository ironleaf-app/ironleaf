// What a template makes, as it would be made today: for its small picture, and for the page shown beside the list.

import { formatDate } from '../../../../../shared/dates';
import { factLines } from '../../../../../shared/template-makes';
import { noteFromTemplate, projectFromTemplate, splitFront, type TemplateInfo } from '../../../../../shared/templates';
import { splitVarWords, varInner } from '../../../../../shared/template-vars';
import { renderMarkdown } from '../../../lib/markdownRender';
import { prefs } from '../../../state/store';

const HIDDEN = new Set(['description', 'type', 'report', 'template']);
/** Words with a place to fill in named plainly: "{{date}}" reads as "date". */
export const plainWords = (text: string): string => splitVarWords(text).map((p) => ('name' in p ? varInner(p.name) : p.words)).join('');

type Of = Pick<TemplateInfo, 'kind' | 'text' | 'name'>;

/** The page's own words, filled in. */
export function madeText(t: Of, project?: string): string {
  const opts = { dateFormat: prefs().dateFormat, timeFormat: prefs().timeFormat };
  if (t.kind === 'report') return t.text;
  if (t.kind === 'project') return projectFromTemplate(t.text, { ...opts, title: 'New project', name: 'New project', today: formatDate('YYYY-MM-DD') }).text;
  return noteFromTemplate(t.text, { ...opts, title: `${t.name} ${formatDate('D MMM YYYY')}`, project, answers: { preview: true } });
}

export function madeFrom(t: Of, project?: string): { html: string; facts: [string, string][] } {
  const { lines, body } = splitFront(madeText(t, project));
  const facts = factLines(lines ?? [])
    .filter(([key]) => !HIDDEN.has(key) && !(t.kind === 'project' && ['started', 'updated'].includes(key)))
    .map(([key, said]): [string, string] => [key.replaceAll(/[-_]/g, ' '), said]);
  return { html: renderMarkdown(body, { interactive: false }), facts };
}

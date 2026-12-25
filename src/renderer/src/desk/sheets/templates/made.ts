// What a template makes, as it would be made today: for the page shown beside the list.

import { formatDate } from '../../../../../shared/dates';
import { noteFromTemplate, projectFromTemplate, splitFront, type TemplateInfo } from '../../../../../shared/templates';
import { splitVarWords, varInner } from '../../../../../shared/template-vars';
import { renderMarkdown } from '../../../lib/markdownRender';
import { prefs } from '../../../state/store';

const HIDDEN = new Set(['description', 'type', 'report', 'template']);
/** Words with a place to fill in named plainly: "{{date}}" reads as "date". */
export const plainWords = (text: string): string => splitVarWords(text).map((p) => ('name' in p ? varInner(p.name) : p.words)).join('');

export function madeFrom(t: Pick<TemplateInfo, 'kind' | 'text' | 'name'>, project?: string): { html: string; facts: [string, string][] } {
  const opts = { dateFormat: prefs().dateFormat, timeFormat: prefs().timeFormat };
  const text =
    t.kind === 'project'
      ? projectFromTemplate(t.text, { ...opts, title: 'New project', name: 'New project', today: formatDate('YYYY-MM-DD') }).text
      : t.kind === 'report'
        ? t.text
        : noteFromTemplate(t.text, { ...opts, title: `${t.name} ${formatDate('D MMM YYYY')}`, project, answers: { preview: true } });
  const { lines, body } = splitFront(text);
  const facts = (lines ?? []).flatMap((l): [string, string][] => {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l);
    const said = m?.[2].replace(/^"(.*)"$/, '$1').replace(/^\[(.*)\]$/, '$1').trim();
    return m && said && !HIDDEN.has(m[1]) && !(t.kind === 'project' && ['started', 'updated'].includes(m[1])) ? [[m[1].replaceAll(/[-_]/g, ' '), said]] : [];
  });
  return { html: renderMarkdown(body, { interactive: false }), facts };
}

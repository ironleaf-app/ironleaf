// Blocks of your own, tabs, and a table you can filter: how it reads on a drawn page. Pure and light: Reading, previews, embeds and tests all load it.

import type { MarkdownIt, StateBlock } from 'markdown-it';
import { blockLines, blockOpens, blocksIn } from '../../../../shared/block-note';
import { isTabLine, opensTabs, tabSets } from '../../../../shared/page-tabs';
import type { RenderEnv } from '../../lib/markdownRender';
import type { ReadPart } from '../types';

const lineOf = (state: StateBlock, l: number) => state.src.slice(state.bMarks[l] + state.tShift[l], state.eMarks[l]);

function blockRule(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine] - state.blkIndent >= 4 || !blockOpens(lineOf(state, startLine))) return false;
  const lines: string[] = [];
  for (let l = startLine; l < endLine; l++) lines.push(lineOf(state, l));
  const [found] = blocksIn(lines.join('\n'));
  if (!found || found.start) return false;
  if (silent) return true;
  state.line = startLine + found.end + 1;
  const token = state.push('x_make_block', 'div', 0);
  token.map = [startLine, state.line];
  token.info = found.name;
  token.content = found.source;
  return true;
}

/** Tabs: each tab's words are drawn as any words are, one after another under their names. On the note's own page they
 *  stand in boxes that readTabs.ts shows one of at a time. */
function tabRule(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.level !== 0 || !isTabLine(lineOf(state, startLine))) return false;
  if (silent) return true;
  const [set] = opensTabs(lineOf(state, startLine)) ? tabSets(Array.from({ length: endLine - startLine }, (_, i) => state.src.slice(state.bMarks[startLine + i], state.eMarks[startLine + i]))) : [];
  // A marker with no tabs to it says nothing.
  state.line = startLine + 1;
  if (!set || set.start) return true;
  const env = state.env as RenderEnv & { tabs?: number };
  const live = !!env.live && env.interactive !== false;
  const html = (content: string) => (state.push('x_make_html', '', 0).content = content);
  const { escapeHtml: esc } = state.md.utils;
  if (live) html(`<div class="x-make-tabs" data-nth="${(env.tabs = (env.tabs ?? -1) + 1)}">`);
  const { lineMax } = state;
  set.tabs.forEach((tab, i) => {
    const name = `<p class="x-make-tabname"><strong>${esc(tab.name)}</strong></p>`;
    html(live ? `<section class="x-make-tab" data-name="${esc(tab.name)}"${i ? ' hidden' : ''}>${name}` : name);
    if (tab.to >= tab.from) {
      state.lineMax = startLine + tab.to + 1;
      state.md.block.tokenize(state, startLine + tab.from, state.lineMax);
      state.lineMax = lineMax;
    }
    if (live) html('</section>');
  });
  if (live) html('</div>');
  state.line = startLine + set.end + 1;
  return true;
}

export const makeRead: ReadPart = {
  words(md: MarkdownIt) {
    const { escapeHtml: esc } = md.utils;
    md.block.ruler.before('fence', 'x_make_tabs', tabRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
    md.renderer.rules.x_make_html = (tokens, i) => tokens[i].content;
    md.block.ruler.before('fence', 'x_make_block', blockRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
    md.renderer.rules.x_make_block = (tokens, i, _o, env) => {
      const { info, content, map } = tokens[i];
      const { live, interactive } = env as RenderEnv;
      // Alive only on the note's own page, where Over (note.ts) fills it in. Its lines aren't in the page's HTML, so one
      // that changes them isn't drawn again from nothing each time.
      if (live && interactive !== false) return `<div class="x-make-slot" data-line="${map![0]}"></div>`;
      const lines = blockLines(content).map(([name, value]) => `<dt>${esc(name)}</dt><dd>${esc(value)}</dd>`).join('');
      return `<div class="x-make-block" data-state="words"><p class="x-make-name">${esc(info || 'Block')}</p>${lines ? `<dl class="x-make-words">${lines}</dl>` : ''}</div>`;
    };
  },
};

// Working numbers, answers typed with =, graphs and solving: how it reads on a drawn page. Pure and light: Reading, previews, embeds and tests all load it.

import { graphHtml } from '../../../../shared/graph-html';
import { numberBefore, readNote, tidyNote } from '../../../../shared/sums';
import type { MarkdownIt, StateCore, StateInline, Token } from 'markdown-it';
import type { ReadPart } from '../types';

/** The comment straight after a number, kept out of the words. Any other comment is still only words here. */
function noteRule(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  if (src.charCodeAt(pos) !== 0x3c || !src.startsWith('<!--', pos)) return false;
  const end = src.slice(pos, pos + 324).indexOf('-->');
  if (end < 0 || pos + end + 3 > state.posMax) return false;
  const inner = src.slice(pos + 4, pos + end);
  if (inner.includes('\n') || !readNote(inner) || !numberBefore(src.slice(Math.max(0, pos - 80), pos), Math.min(80, pos))) return false;
  if (!silent) state.push('nv_sum_note', '', 0).content = tidyNote(inner);
  state.pos += end + 3;
  return true;
}

/** Then the number before it is drawn as one that works. */
function numberRule(state: StateCore): void {
  for (const block of state.tokens) {
    const kids = block.children;
    if (block.type !== 'inline' || !kids?.some((t) => t.type === 'nv_sum_note')) continue;
    const out: Token[] = [];
    for (const t of kids) {
      if (t.type !== 'nv_sum_note') {
        out.push(t);
        continue;
      }
      let i = out.length - 1;
      // Closing marks may stand between, and the empty words markdown-it leaves where a mark was.
      while (i >= 0 && (out[i].nesting === -1 || (out[i].type === 'text' && !out[i].content))) i--;
      const words = out[i]?.type === 'text' ? out[i].content : '';
      const at = numberBefore(words, words.length);
      if (!at) continue;
      const number = new state.Token('nv_sum', 'span', 0);
      number.content = words.slice(at.from);
      number.meta = { note: t.content, from: (state.env as { from?: string } | undefined)?.from ?? '' };
      out[i].content = words.slice(0, at.from);
      out.splice(i + 1, 0, number);
    }
    block.children = out;
  }
}

function words(md: MarkdownIt): void {
  md.inline.ruler.before('escape', 'nv_sum_note', noteRule);
  md.core.ruler.after('inline', 'nv_sum', numberRule);
  const { escapeHtml: esc } = md.utils;
  md.renderer.rules.nv_sum = (tokens, idx) => {
    const { content, meta } = tokens[idx];
    const { note, from } = meta as { note: string; from: string };
    return `<span class="x-sums-n" data-kind="${note.includes('=') ? 'answer' : 'number'}" data-note="${esc(note)}" data-from="${esc(from)}">${esc(content)}</span>`;
  };
}

export const sumsRead: ReadPart = {
  fences: { graph: (source, line, esc) => `<figure class="x-sums-graph" data-line="${line}" data-src="${esc(source)}">${graphHtml(source, esc)}</figure>` },
  words,
};

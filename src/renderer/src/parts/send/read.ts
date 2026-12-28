// A note sent as one file and taken back in pencil: how it reads on a drawn page. Pure and light: Reading, previews, embeds and tests all load it.

import { marksIn } from '../../../../shared/send-gaps';
import type { ReadPart } from '../types';

/** A place to fill in reads as one: its words, faint, on a line to write on. */
export const sendRead: ReadPart = {
  words(md) {
    md.core.ruler.push('send-gaps', (state) => {
      for (const block of state.tokens) {
        if (block.type !== 'inline' || !block.children || !block.content.includes('[ ')) continue;
        block.children = block.children.flatMap((t) => {
          const found = t.type === 'text' ? marksIn(t.content) : [];
          if (!found.length) return [t];
          const out: typeof block.children = [];
          let at = 0;
          const say = (type: string, tag: string, nesting: -1 | 0 | 1, content = ''): void => {
            const k = new state.Token(type, tag, nesting);
            k.content = content;
            k.level = t.level;
            if (nesting === 1) k.attrSet('class', 'x-send-ask');
            out.push(k);
          };
          for (const m of found) {
            if (m.from > at) say('text', '', 0, t.content.slice(at, m.from));
            say('send_gap_open', 'span', 1);
            say('text', '', 0, t.content.slice(m.from + 2, m.to - 2));
            say('send_gap_close', 'span', -1);
            at = m.to;
          }
          if (at < t.content.length) say('text', '', 0, t.content.slice(at));
          return out;
        });
      }
    });
  },
};

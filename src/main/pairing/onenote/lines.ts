// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of a page, in order, as Markdown. OneNote puts a line where it is with a margin and never says whose line it
// is, so how far in each stands (`x`, one step for each indent) says which item it belongs to.

export type Block =
  | { k: 'line'; x: number; text: string }
  | { k: 'item'; x: number; mark: string; text: string }
  | { k: 'head'; n: number; text: string }
  | { k: 'code'; text: string }
  | { k: 'quote'; text: string }
  | { k: 'table'; rows: string[][]; headed: boolean }
  | { k: 'rule' }
  /** An empty line. */
  | { k: 'gap' };

/** "- a" typed by hand is an item too, and a row of dashes is a line across the page. */
function typed(b: Block): Block {
  if (b.k !== 'line') return b;
  if (/^\s*([-=_*~])\1{2,}\s*$/.test(b.text)) return { k: 'rule' };
  const item = /^\s*(?:([-*•▪◦–])|(\d{1,3})[.)])\s+(?=\S)/.exec(b.text);
  if (item && !b.text.includes('\n')) return { k: 'item', x: b.x, mark: item[2] ? `${item[2]}. ` : '- ', text: b.text.slice(item[0].length) };
  return { ...b, text: b.text.replace(/^(?=#{1,6}\s|>)/gm, '\\') };
}

export function writeBlocks(blocks: Block[]): string {
  const out: string[] = [];
  /** The items a line further in could belong to. */
  let open: { x: number; step: number }[] = [];
  let last: Block['k'] | '' = '';
  let gap = false;
  /** What is above stands apart from what comes next. */
  const apart = () => {
    if (out.length && out[out.length - 1] !== '') out.push('');
  };
  for (const raw of blocks) {
    const b = typed(raw);
    if (b.k === 'gap') {
      gap = true;
      continue;
    }
    if (b.k === 'item') {
      if (gap || (last && last !== 'item')) apart();
      while (open.length && open[open.length - 1].x >= b.x) open.pop();
      const pad = ' '.repeat(open.reduce((n, o) => n + o.step, 0));
      const step = /^\d+\. /.test(b.mark) ? b.mark.length : 2;
      open.push({ x: b.x, step });
      const [first, ...rest] = b.text.split('\n');
      out.push(`${pad}${b.mark}${first}`.trimEnd(), ...rest.map((l) => `${pad}${' '.repeat(step)}${l}`));
    } else if (b.k === 'line' && last === 'item' && open.length && b.x > open[0].x) {
      // Words further in than an item are under it.
      while (open[open.length - 1].x >= b.x) open.pop();
      if (gap) apart();
      gap = false;
      const pad = ' '.repeat(open.reduce((n, o) => n + o.step, 0));
      out.push(...b.text.split('\n').map((l) => `${pad}${l}`));
      continue;
    } else {
      open = [];
      if (gap || last !== 'line' || b.k !== 'line') apart();
      if (b.k === 'line') out.push(...b.text.split('\n'));
      else if (b.k === 'head') out.push(`${'#'.repeat(b.n)} ${b.text.replace(/\n/g, ' ')}`);
      else if (b.k === 'quote') out.push(...b.text.split('\n').map((l) => `> ${l}`));
      else if (b.k === 'rule') out.push('---');
      else if (b.k === 'code') out.push('```', ...b.text.split('\n'), '```');
      else if (b.k === 'table') {
        const width = Math.max(...b.rows.map((r) => r.length));
        const row = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
        const rows = b.headed ? b.rows : [[], ...b.rows];
        out.push(row(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(row));
      }
    }
    last = b.k;
    gap = false;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

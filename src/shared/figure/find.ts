// SPDX-License-Identifier: AGPL-3.0-or-later
// What a note can show, found by reading it: a table with a start and an end is a schedule, one with likelihood and impact
// is a risk matrix, months with amounts are a line, "A -> B" is a flow, a numbered list is steps. No AI, and nothing is
// made up: every figure is the note's own words and numbers, with the lines it came from. Pure.

import { loses, missing } from './draw';
import { FIGURE_KINDS, type FigureKind, type FigureShelf, type FigureSpec } from './spec';
import { NAMES_IT, amount, fromGrid, gridAt, isJoin, isTimeLabel, isTotal, level, nodeFrom, numberCols, plainWords, readFigure, spanIs, stateOf, whenIs, writeFigure, type Grid } from './text';

export interface FoundFigure {
  id: string;
  spec: FigureSpec;
  /** What else the same lines could be drawn as. */
  also: FigureKind[];
  /** The first line it was read from, and the line after the last. */
  from: number;
  to: number;
  source: 'figure' | 'table' | 'list' | 'lines' | 'mermaid' | 'front';
  /** The heading it stands under. */
  under: string;
  /** How sure, 0 to 1: what is under a half is offered, never placed unasked. */
  sure: number;
}

const headIs = (g: Grid, re: RegExp) => g.head.some((h) => re.test(h));
const share = (n: number, of: number) => (of ? n / of : 0);

/** The kinds a table can be drawn as, the best first, each with how sure. */
export function kindsOf(g: Grid): { kind: FigureKind; sure: number }[] {
  const out: { kind: FigureKind; sure: number }[] = [];
  const say = (kind: FigureKind, sure: number) => {
    if (out.some((o) => o.kind === kind)) return;
    const f = fromGrid(kind, g);
    if (!missing(f)) out.push({ kind, sure: loses(f) ? Math.min(sure, 0.4) : sure });
  };
  const n = g.rows.length;
  if (!n) return out;
  const cells = g.rows.flatMap((r) => r.slice(1)).filter(Boolean);
  const nums = numberCols(g);
  const first = g.rows.map((r) => r[0]);
  if (headIs(g, /^(?:likelihood|probability|chance)\b/i) && headIs(g, /^(?:impact|consequence|severity)\b/i)) say('risks', 0.98);
  if (cells.length && share(cells.filter((c) => /^\s*[RACI](?:\s*[/,&]\s*[RACI])*\s*$/i.test(c)).length, cells.length) > 0.85 && g.head.length > 2) say('raci', 0.97);
  const dated = g.head.map((_, i) => share(g.rows.filter((r) => spanIs(r[i], 2000)).length, n));
  const starts = g.head.findIndex((h, i) => /^(?:start|from|begin|kick-?off)/i.test(h) && dated[i] > 0.6);
  const ends = g.head.findIndex((h, i) => /^(?:end|finish|to|until|due|complete|target date)\b/i.test(h) && dated[i] > 0.4);
  if (starts >= 0 && (ends >= 0 || headIs(g, /^(?:duration|length|days|weeks|months|takes)\b/i))) say('gantt', 0.95);
  if (dated.some((d, i) => d > 0.7 && (i === 0 || /when|date|day|due|month|time|by/i.test(g.head[i]))) && n > 2) {
    const wordy = g.head.some((_, i) => !nums.some((c) => c.i === i) && dated[i] < 0.5 && i !== dated.indexOf(Math.max(...dated)));
    if (wordy) say('timeline', starts >= 0 ? 0.6 : 0.8);
  }
  if (cells.length && share(cells.filter((c) => /^(?:yes|no|y|n|partial|partly|✓|✔|✗|✘|✅|❌|-|–)$/i.test(c)).length, cells.length) > 0.5 && g.head.length > 2) say('compare', 0.9);
  if (headIs(g, /^(?:target|sla|goal|threshold)\b/i)) {
    if (headIs(g, /^(?:status|rag|state|on track|met)\b/i)) say('scorecard', 0.96);
    else if (headIs(g, /^(?:now|actual|current|result|latest)\b/i)) {
      say('scorecard', 0.94);
      say('target', 0.9);
    }
  }
  if (headIs(g, /^(?:criteria|criterion|what matters|factor|requirement|consideration)\b/i) || headIs(g, /^(?:weight|weighting)\b/i)) {
    const scored = cells.filter((c) => /^\d{1,2}(?:\s*\/\s*\d+)?$/.test(c)).length;
    if (share(scored, cells.length) > 0.5) say('decision', 0.92);
  }
  const units = g.head.findIndex((h) => /^(?:u|ru|rack unit|unit|units|u position|slot)$/i.test(h));
  if (units >= 0 && headIs(g, /device|equipment|component|server|hardware|what is there/i) && g.rows.every((r) => /^(?:U\s*)?\d{1,2}(?:\s*(?:-|\u2013|to)\s*U?\d{1,2})?$/i.test(r[units]))) say('rack', 0.9);
  if (headIs(g, /^(?:from|source|client)\b/i) && headIs(g, /^(?:to|destination|server|target)\b/i)) {
    if (nums.length === 1 && !headIs(g, /port|protocol/i)) say('sankey', 0.8);
    if (headIs(g, /message|call|request|says/i)) say('sequence', 0.85);
    say('network', 0.8);
    say('flow', 0.6);
  }
  const roadmap = g.head.findIndex((h, i) => /^(?:when|horizon|release|phase|quarter|priority)\b/i.test(h) && share(g.rows.filter((r) => /^(?:now|next|later|soon|q[1-4].*|h[12].*|phase \d.*|20\d\d)$/i.test(r[i])).length, n) > 0.7);
  if (roadmap >= 0 && !nums.length && new Set(g.rows.map((r) => r[roadmap])).size < 7) say('roadmap', 0.85);
  const st = g.head.findIndex((h) => /^(?:status|state|stage|column)\b/i.test(h));
  if (st >= 0 && n > 3) {
    const kinds = new Set(g.rows.map((r) => r[st]).filter(Boolean));
    if (kinds.size > 1 && kinds.size < 7) say('board', 0.6);
  }
  // A column whose measures differ is a few key numbers, not a scale to compare on.
  const mixed = nums.length === 1 && new Set(g.rows.map((r) => amount(r[nums[0].i])?.unit ?? '')).size > 1;
  if (mixed && n > 1 && n < 9) say('numbers', 0.95);
  if (nums.length && !mixed) {
    const rows = g.rows.filter((r) => !isTotal(r[0]));
    const timed = share(first.filter(isTimeLabel).length, n) > 0.8;
    const alike = nums.filter((c) => c.unit === nums[0].unit);
    const planned = nums.length > 1 && nums.some((c) => /^(?:plan|planned|budget|forecast|target|expected|estimate)\b/i.test(g.head[c.i])) && nums.some((c) => /^(?:actual|spent|now|current|result|used)\b/i.test(g.head[c.i]));
    if (planned && rows.length > 1) say('variance', 0.93);
    const v = rows.map((r) => amount(r[nums[0].i])?.v ?? 0);
    if (nums.length === 1) {
      if (timed && n > 5) say('line', 0.92);
      if (timed) say('columns', 0.9);
      if (/^(?:opening|start|previous|last year|20\d\d budget)/i.test(first[0]) && v.some((x) => x < 0)) say('waterfall', 0.93);
      const sum = v.reduce((a, b) => a + b, 0);
      if (nums[0].unit === '%' && Math.abs(sum - 100) < 1.6 && v.length < 7) say('share', 0.92);
      if (/^(?:stage|step|funnel)/i.test(g.head[0]) && v.every((x, i) => !i || x <= v[i - 1])) say('funnel', 0.9);
      if (rows.length > 1 && v.every((x) => x >= 0)) {
        say('bars', rows.length > 2 ? 0.88 : 0.6);
        if (v.length > 4) say('pareto', /cause|reason|issue|fault|defect|type/i.test(g.head[0]) ? 0.89 : 0.4);
        if (v.length < 7) say('share', 0.45);
        if (v.length > 4) say('tiles', 0.4);
      }
      say('bars', 0.5);
    } else {
      if (timed && n > 4) say(alike.length > 5 ? 'small' : 'line', 0.92);
      if (alike.length === 2 && !timed && /^(?:before|20\d\d|last|old|q\d)/i.test(g.head[alike[0].i])) say('slope', 0.9);
      if (alike.length > 4 && rows.length > 2) say('heat', 0.88);
      if (alike.length > 1 && alike.length < 6 && rows.length < 13) {
        // Sales, costs and what is left are not parts of one whole: they stand beside each other, never on top.
        const value = (r: string[], c: { i: number }) => amount(r[c.i] ?? '')?.v ?? NaN;
        const sums = alike.length > 2 && alike.some((c) => g.rows.every((r) => {
          const others = alike.filter((x) => x !== c).map((x) => value(r, x));
          const v = value(r, c);
          const near = (n: number) => Math.abs(n - v) <= Math.abs(v) * 0.02 + 1;
          return near(others.reduce((t, n) => t + n, 0)) || (others.length === 2 && near(Math.abs(others[0] - others[1])));
        }));
        const apart = sums || alike.filter((c) => /\b(?:profit|margin|net|gross|balance|target|budget|plan(?:ned)?|actual|forecast|total|average|mean|median|min|max|price|revenue|turnover|costs?|sales|income|expenses?|spen[dt])\b/i.test(g.head[c.i])).length > 1;
        const whole = !apart && (alike.length > 2 || timed);
        say(whole ? 'stacked' : 'columns', timed && n > 4 ? 0.6 : 0.84);
        say(whole ? 'columns' : 'gap', 0.6);
      }
      if (alike.length < 2 && rows.length > 4) say('scatter', 0.6);
      if (alike.length < 2) say('bars', 0.62);
      if (alike.length > 2 && rows.length > 2) say('heat', 0.4);
    }
  } else if (n > 1 && n < 8 && g.head.length < 4) {
    const v = g.head.findIndex((_, i) => i < 2 && g.rows.every((r) => amount(r[i])));
    if (v >= 0 && !NAMES_IT.test(g.head[v].trim())) say('numbers', 0.75);
  }
  if (/^(?:step|#|stage|phase)\b|^#$/i.test(g.head[0]) && n < 13) say('steps', 0.75);
  return out.sort((a, b) => b.sure - a.sure);
}

// ── Mermaid, as people's notes already have it ───────────────────────────────────────────────────────────────────────

/** A Mermaid block as a figure: flow charts, sequences, schedules, pies, timelines, mind maps and journeys of states. */
export function fromMermaid(source: string): FigureSpec | null {
  const lines = source.replace(/\r/g, '').split('\n').map((l) => l.replace(/%%.*$/, '').trimEnd()).filter((l) => l.trim() && !/^\s*---\s*$/.test(l));
  const head = lines[0]?.trim() ?? '';
  const words = (s: string) => plainWords(s.replace(/^["'`]+|["'`]+$/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/^(?:fa:\S+\s+)/, ''));
  if (/^(?:graph|flowchart|stateDiagram)/i.test(head)) {
    const nodes = new Map<string, NonNullable<FigureSpec['nodes']>[number]>();
    const links: NonNullable<FigureSpec['links']> = [];
    const groups: string[] = [];
    const inside: string[] = [];
    const node = (raw: string): string | null => {
      const m = /^([\w\-.\u00c0-\uffff]+|\[\*\])\s*(?:(\(\[|\[\[|\[\(|\(\(|\[\/|\{\{|\[|\(|\{|>)\s*(.*?)\s*(\]\)|\]\]|\)\]|\)\)|\/\]|\}\}|\]|\)|\}))?\s*(?::::\w+)?$/.exec(raw.trim());
      if (!m) return null;
      const id = m[1];
      const old = nodes.get(id);
      const said = m[3] ? words(m[3]) : '';
      const shape = m[2] === '{' || m[2] === '{{' ? 'choice' : m[2] === '[(' ? 'store' : m[2] === '((' || m[2] === '([' || id === '[*]' ? 'round' : undefined;
      if (!old) {
        const label = id === '[*]' ? 'Start' : said || id;
        nodes.set(id, { ...nodeFrom(label), id, ...(shape ? { shape } : {}), ...(inside.length ? { group: inside.at(-1) } : {}) });
      } else if (said) Object.assign(old, { ...nodeFrom(said), id }, shape ? { shape } : {});
      return id;
    };
    for (const l of lines.slice(1)) {
      const t = l.trim().replace(/;$/, '');
      const sub = /^subgraph\s+(?:[\w-]+\s*\[(.+)\]|(.+))$/i.exec(t);
      if (sub) {
        inside.push(words(sub[1] ?? sub[2]));
        groups.push(inside.at(-1)!);
        continue;
      }
      if (/^end$/i.test(t)) {
        inside.pop();
        continue;
      }
      if (/^(?:direction|classDef|class|style|linkStyle|click|accTitle|accDescr|state\s)/i.test(t)) continue;
      // The arrow and its words, in any of the ways Mermaid writes them.
      const parts = t.split(/\s*(<?(?:-\.+-|(?:--+|==+|-\.+)\s*[^\s>|=.-][^>|]*?\s*(?:--+|==+|\.+-)|--+|==+)[>xo]?(?:\|[^|]*\|)?|~~~)\s*/);
      if (parts.length < 3) {
        node(t.split(/\s*:\s/)[0]);
        continue;
      }
      let last = parts.at(-1)!;
      let after = '';
      const colon = /^(.+?)\s*:\s*(.+)$/.exec(last);
      if (colon && /^stateDiagram/i.test(head)) {
        last = colon[1];
        after = colon[2];
      }
      const names = [...parts.filter((_, i) => i % 2 === 0).slice(0, -1), last].map((x) => x.split(/\s*&\s*/).map(node).filter((v): v is string => !!v));
      for (let i = 1; i < names.length; i++) {
        const arrow = parts[i * 2 - 1];
        const label = words(/\|([^|]*)\|/.exec(arrow)?.[1] ?? /^<?(?:--+|==+|-\.+)\s*([^\s>|=.-][^>|]*?)\s*(?:--+|==+|\.+-)/.exec(arrow)?.[1] ?? after);
        for (const a of names[i - 1]) for (const b of names[i]) if (arrow !== '~~~') links.push({ from: a, to: b, ...(label ? { label } : {}), ...(/-\./.test(arrow) ? { dash: true } : {}) });
      }
    }
    if (nodes.size < 2 || !links.length) return null;
    return { kind: groups.length > 1 ? 'network' : 'flow', nodes: [...nodes.values()], links, ...(groups.length > 1 ? { groups } : {}) };
  }
  if (/^sequenceDiagram/i.test(head)) {
    const nodes = new Map<string, { id: string; label: string }>();
    const links: NonNullable<FigureSpec['links']> = [];
    for (const l of lines.slice(1)) {
      const p = /^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/i.exec(l);
      if (p) {
        nodes.set(p[1], { id: p[1], label: words(p[2] ?? p[1]) });
        continue;
      }
      const m = /^\s*(.+?)\s*(--?>>?|--?x|--?\))\s*[+-]?\s*(.+?)\s*:\s*(.*)$/.exec(l);
      if (!m) continue;
      for (const id of [m[1], m[3]]) if (!nodes.has(id)) nodes.set(id, { id, label: words(id) });
      links.push({ from: m[1], to: m[3], label: words(m[4]), ...(m[2].startsWith('--') ? { dash: true } : {}) });
    }
    return links.length ? { kind: 'sequence', nodes: [...nodes.values()], links } : null;
  }
  if (/^gantt/i.test(head)) {
    const items: NonNullable<FigureSpec['items']> = [];
    const byId = new Map<string, number>();
    let group = '';
    let title = '';
    for (const l of lines.slice(1)) {
      const t = l.trim();
      if (/^title\s/i.test(t)) title = t.slice(6);
      else if (/^section\s/i.test(t)) group = t.slice(8).trim();
      else {
        const m = /^(.+?)\s*:\s*(.+)$/.exec(t);
        if (!m || /^(?:dateFormat|axisFormat|excludes|todayMarker|tickInterval)/i.test(t)) continue;
        const bits = m[2].split(/\s*,\s*/);
        const tags = bits.filter((b) => /^(?:done|active|crit|milestone)$/i.test(b)).map((b) => b.toLowerCase());
        const rest = bits.filter((b) => !/^(?:done|active|crit|milestone)$/i.test(b));
        let start: number | undefined;
        let end: number | undefined;
        let id = '';
        for (const b of rest) {
          const after = /^after\s+(\S+)/i.exec(b);
          const len = /^(\d+(?:\.\d+)?)\s*(d|w|m|h)$/i.exec(b);
          const w = whenIs(b);
          if (after) start = (byId.get(after[1]) ?? items.at(-1)?.end ?? 0) + 1;
          else if (len) end = (start ?? (items.at(-1)?.end ?? -1) + 1) + Math.max(1, Number(len[1]) * (len[2] === 'w' ? 7 : len[2] === 'm' ? 30 : len[2] === 'h' ? 1 / 24 : 1)) - 1;
          else if (w && start === undefined) start = w.from;
          else if (w) end = w.from - 1;
          else id = b;
        }
        start ??= (items.at(-1)?.end ?? items.at(-1)?.start ?? -1) + 1;
        items.push({ label: words(m[1]), start, ...(end !== undefined && end > start && !tags.includes('milestone') ? { end: Math.round(end) } : {}), ...(group ? { group } : {}), ...(tags.includes('done') ? { done: 1 } : {}), ...(tags.includes('crit') ? { state: 'bad' as const } : {}) });
        if (id) byId.set(id, Math.round(end ?? start));
      }
    }
    return items.length > 1 ? { kind: 'gantt', items, ...(title ? { title } : {}) } : null;
  }
  if (/^pie/i.test(head)) {
    const rows = lines.map((l) => /^\s*"(.+?)"\s*:\s*([\d.]+)/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ label: words(m[1]), values: [Number(m[2])] }));
    const title = /title\s+(.+)$/i.exec(lines.slice(0, 2).join(' ').replace(/"[\s\S]*$/, ''))?.[1]?.trim();
    return rows.length > 1 ? { kind: 'share', rows, ...(title ? { title } : {}) } : null;
  }
  if (/^timeline/i.test(head)) {
    const items = lines.slice(1).filter((l) => /:/.test(l)).map((l) => {
      const [when, ...what] = l.split(/\s*:\s*/);
      return { label: words(what[0] ?? ''), when: words(when), ...(what.length > 1 ? { note: what.slice(1).map(words).join(', ') } : {}) };
    });
    return items.length > 1 ? { kind: 'timeline', items } : null;
  }
  if (/^mindmap/i.test(head)) {
    const nodes: NonNullable<FigureSpec['nodes']> = [];
    const links: NonNullable<FigureSpec['links']> = [];
    const stack: { deep: number; id: string }[] = [];
    lines.slice(1).forEach((l, i) => {
      const deep = /^\s*/.exec(l)![0].length;
      const label = words(l.trim().replace(/^[\w-]*(?:\(\(|\[|\(|\{\{|\)\))(.+?)(?:\)\)|\]|\)|\}\}|\(\()$/, '$1'));
      if (!label || /^:::|^icon/.test(label)) return;
      while (stack.length && stack.at(-1)!.deep >= deep) stack.pop();
      nodes.push({ id: String(i), label });
      if (stack.length) links.push({ from: stack.at(-1)!.id, to: String(i) });
      stack.push({ deep, id: String(i) });
    });
    return links.length ? { kind: 'tree', nodes, links } : null;
  }
  return null;
}

// ── A whole note ─────────────────────────────────────────────────────────────────────────────────────────────────────

const LIST = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.+)$/;
/** An entry that starts with its day: "12 Mar 2027: the pilot opens". */
const DATED = /^(?:\*\*|__)?((?:\d{4}-\d{2}-\d{2})|(?:\d{1,2}\s+[A-Za-z]{3,9}(?:\s+\d{4})?)|(?:[A-Za-z]{3,9}\s+\d{4})|(?:Q[1-4]\s+\d{4})|(?:(?:Week|Day|Month)\s+\d+)|(?:(?:19|20)\d{2}))(?:\*\*|__)?\s*(?::|\u2013|\u2014|-|,)\s*(?:\*\*|__)?\s*(.+)$/;

/** Everything a note can show, in the order it says it. */
export function findFigures(markdown: string): FoundFigure[] {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const out: FoundFigure[] = [];
  const add = (f: Omit<FoundFigure, 'id'>) => out.push({ ...f, id: `f${out.length + 1}` });
  let under = '';
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, k) => k > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
    if (end > 0) {
      const at = lines.findIndex((l, k) => k < end && /^figures:\s*$/i.test(l));
      if (at > 0) {
        const items: NonNullable<FigureSpec['items']> = [];
        for (let k = at + 1; k < end && /^\s/.test(lines[k]); k++) {
          const m = /^\s*(?:-\s*)?(value|label|note):\s*(.+?)\s*$/.exec(lines[k]);
          if (!m) continue;
          if (/^\s*-/.test(lines[k])) items.push({ label: '' });
          const said = plainWords(m[2].replace(/^(["'])(.*)\1$/, '$2'));
          if (items.length) items.at(-1)![m[1] as 'value' | 'label' | 'note'] = said;
        }
        const good = items.filter((x) => x.label && x.value);
        if (good.length > 1) add({ spec: { kind: 'numbers', items: good }, also: [], from: at, to: end, source: 'front', under: '', sure: 0.95 });
      }
      i = end + 1;
    }
  }
  while (i < lines.length) {
    const line = lines[i];
    const h = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      under = plainWords(h[2]);
      i++;
      continue;
    }
    const fence = /^\s*(`{3,}|~{3,})\s*(\S*)\s*(.*)$/.exec(line);
    if (fence) {
      let k = i + 1;
      while (k < lines.length && !(lines[k].trim().startsWith(fence[1]) && !lines[k].trim().replace(/[`~]/g, ''))) k++;
      const body = lines.slice(i + 1, k).join('\n');
      if (fence[2] === 'figure') {
        const spec = readFigure(body, fence[3]);
        if (spec && !missing(spec)) add({ spec, also: others(spec), from: i, to: k + 1, source: 'figure', under, sure: 1 });
      } else if (fence[2] === 'mermaid') {
        const spec = fromMermaid(body);
        if (spec && !missing(spec)) add({ spec, also: others(spec), from: i, to: k + 1, source: 'mermaid', under, sure: 0.95 });
      }
      i = k + 1;
      continue;
    }
    const t = gridAt(lines, i);
    if (t) {
      const kinds = kindsOf(t.grid);
      if (kinds.length) add({ spec: fromGrid(kinds[0].kind, t.grid), also: kinds.slice(1).map((k) => k.kind), from: i, to: t.next, source: 'table', under, sure: kinds[0].sure });
      i = t.next;
      continue;
    }
    const item = LIST.exec(line);
    if (item) {
      let k = i;
      const all: { deep: number; n: boolean; text: string }[] = [];
      while (k < lines.length) {
        const m = LIST.exec(lines[k]);
        if (m) all.push({ deep: m[1].replace(/\t/g, '    ').length, n: !!m[3], text: m[5].trim() });
        else if (!lines[k].trim() && LIST.test(lines[k + 1] ?? '')) {
          k++;
          continue;
        } else if (!/^\s{2,}\S/.test(lines[k])) break;
        k++;
      }
      const found = fromListItems(all, under);
      if (found) add({ ...found, from: i, to: k, source: 'list', under });
      i = k;
      continue;
    }
    const zones = /^[^:|#>]{1,40}:\s+\S/.test(line) && lines.slice(i, i + 9).some((l, x, a) => isJoin(l) && a.slice(0, x).every((v) => !v.trim() || /^[^:|#>]{1,40}:\s+\S/.test(v)));
    if (isJoin(line) || zones) {
      let k = i;
      while (k < lines.length && (lines[k].trim() || isJoin(lines[k + 1] ?? '')) && (!lines[k].trim() || isJoin(lines[k]) || /^[^:|#>]{1,60}:\s/.test(lines[k]))) k++;
      const body = lines.slice(i, k).join('\n');
      const plain = readFigure(body, 'flow');
      const kind: FigureKind = !plain ? 'flow' : plain.links!.length > 1 && plain.links!.every((l) => l.label && amount(l.label)) ? 'sankey' : (plain.groups?.length ?? 0) > 1 ? (plain.nodes!.some((x) => x.shape === 'choice') ? 'lanes' : 'network') : 'flow';
      const spec = kind === 'flow' ? plain : readFigure(body, kind);
      if (spec && !missing(spec) && (spec.nodes?.length ?? 0) > 2 && spec.nodes!.every((n) => n.label.length < 60)) add({ spec, also: others(spec), from: i, to: k, source: 'lines', under, sure: 0.75 });
      i = Math.max(k, i + 1);
      continue;
    }
    i++;
  }
  // Now, next and later as headings over lists are a roadmap.
  const ahead: { label: string; when: string }[] = [];
  let when = '';
  let [a, b] = [-1, -1];
  lines.forEach((l, k) => {
    const hd = /^#{2,6}\s+(.+?)\s*$/.exec(l);
    if (hd) {
      when = /^(?:now|next|later|soon|someday)\b/i.test(plainWords(hd[1])) ? plainWords(hd[1]) : '';
      if (when && a < 0) a = k;
      return;
    }
    const it = LIST.exec(l);
    if (when && it && !it[1]) {
      ahead.push({ label: plainWords(it[5]).slice(0, 90), when });
      b = k + 1;
    }
  });
  const spans = [...new Set(ahead.map((x) => x.when))];
  if (spans.length > 1) {
    for (let k = out.length - 1; k >= 0; k--) if (out[k].from >= a && out[k].to <= b && out[k].source === 'list') out.splice(k, 1);
    out.push({ id: '', spec: { kind: 'roadmap', columns: spans, items: ahead }, also: ['board'], from: a, to: b, source: 'list', under: '', sure: 0.85 });
    out.sort((x, y) => x.from - y.from);
  }
  return out.map((f, k) => ({ ...f, id: `f${k + 1}` }));
}

/** What a list is, when it is more than a list. */
export function fromListItems(all: { deep: number; n: boolean; text: string }[], under: string): Pick<FoundFigure, 'spec' | 'also' | 'sure'> | null {
  if (!all.length) return null;
  const top = all.filter((x) => x.deep === all[0].deep);
  const split = (t: string): { label: string; note?: string } => {
    const bold = /^(?:\*\*|__)(.+?)(?:\*\*|__)\s*[:.\u2013\u2014-]?\s*(.*)$/.exec(t);
    if (bold) return { label: plainWords(bold[1]).replace(/[:.]$/, ''), ...(bold[2] ? { note: plainWords(bold[2]) } : {}) };
    const p = plainWords(t);
    const colon = /^(.{3,48}?):\s+(.+)$/.exec(p);
    return colon ? { label: colon[1], note: colon[2] } : { label: p };
  };
  const dated = top.map((x) => DATED.exec(x.text)).filter((m): m is RegExpExecArray => !!m && !!whenIs(m[1], 2000));
  if (dated.length > 2 && dated.length >= top.length * 0.8) {
    return { spec: { kind: 'timeline', items: dated.map((m) => ({ ...split(m[2]), when: plainWords(m[1]), ...(whenIs(m[1], new Date().getUTCFullYear()) ? { start: whenIs(m[1], new Date().getUTCFullYear())!.from } : {}) })) }, also: ['steps'], sure: 0.85 };
  }
  const about = /team|people|structure|organi[sz]ation|hierarchy|breakdown|sitemap|site map|parts of|contents of|who.s who|reporting/i.test(under);
  if (all.some((x) => x.deep > top[0].deep) && all.length > 4 && about) {
    const spec = readFigure(all.map((x) => `${' '.repeat(x.deep)}- ${x.text}`).join('\n'), 'tree');
    if (spec && !missing(spec)) return { spec, also: [], sure: 0.72 };
  }
  const parts = top.map((x) => split(x.text));
  const short = parts.every((p) => p.label.length < 64);
  if (top.every((x) => x.n) && top.length > 2 && top.length < 11 && short) {
    return { spec: { kind: 'steps', items: parts }, also: ['cycle', 'flow'], sure: /step|how|method|process|procedure|approach|plan|run|stage|order/i.test(under) ? 0.8 : 0.6 };
  }
  // "96%: loans back on time", "Visits: 412k".
  const said = parts.map((p) => (p.note ? (amount(p.note) ? { label: p.label, value: p.note } : amount(p.label) ? { label: p.note, value: p.label } : null) : null));
  if (said.length > 1 && said.length < 9 && said.every((x) => x)) return { spec: { kind: 'numbers', items: said.map((x) => x!) }, also: ['bars'], sure: 0.8 };
  return null;
}

/** What else a figure could be drawn as, when it isn't a table that can be read again. */
export function others(spec: FigureSpec): FigureKind[] {
  const shelf = FIGURE_KINDS.find((k) => k.id === spec.kind)!.shelf as FigureShelf;
  return FIGURE_KINDS.filter((k) => k.id !== spec.kind && (k.shelf === shelf || spec.items || spec.rows)).map((k) => k.id).filter((id) => {
    const t = turned(spec, id);
    return !!t && !missing(t);
  }).slice(0, 8);
}

/** The same figure as another kind: its own words read again by the new kind's rules. */
export function turned(spec: FigureSpec, kind: FigureKind): FigureSpec | null {
  if (spec.kind === kind) return spec;
  const body = writeFigure(spec).split('\n').slice(1, -1).join('\n');
  const f = readFigure(body, kind);
  if (!f || missing(f)) return null;
  // A state is not a date and a date is not a stage: nothing is turned into what it doesn't say.
  if (kind === 'risks' && !f.items!.every((x) => x.x && x.y)) return null;
  if (kind === 'board' && f.columns!.length > 6) return null;
  if (kind === 'raci' && !(f.cells ?? []).flatMap((r) => r.cells).filter(Boolean).every((c) => /^[RACI](?:\s*[/,]\s*[RACI])*$/i.test(c))) return null;
  if (kind === 'decision' && !(f.cells ?? []).flatMap((r) => r.cells).filter(Boolean).every((c) => level(c) !== null)) return null;
  if (kind === 'scorecard' && !f.items!.every((x) => x.value && (x.state || stateOf(x.when ?? '')))) return null;
  return f;
}

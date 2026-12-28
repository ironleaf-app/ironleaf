// SPDX-License-Identifier: AGPL-3.0-or-later
// What a figure shows, in a sentence, worked out from its own numbers: "Buildings ran 11% over plan", never a guess at why.
// Used as its caption and as a slide's headline until somebody, or their AI, writes a better one. Pure.

import { LOW_BEST } from '../figure/words';
import { inTime, sayDay, tell, type FigureSpec } from '../figure/spec';

const small = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const count = (n: number, one: string, many = `${one}s`): string => `${small[n] ?? n} ${n === 1 ? one : many}`;
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const pct = (v: number) => `${Math.abs(v) >= 0.0995 ? Math.round(Math.abs(v) * 100) : (Math.abs(v) * 100).toFixed(1).replace(/\.0$/, '')}%`;
const total = (l: string) => /^(?:grand |sub.?)?totals?\b/i.test(l.trim());

export function sayFigure(f: FigureSpec, about = ''): string {
  const rows = (f.rows ?? []).filter((r) => !total(r.label));
  const unit = f.unit ?? '';
  const v = (r: { values: (number | null)[] }, i = 0) => r.values[i] ?? 0;
  const say = (n: number) => tell(n, unit);
  const top = [...rows].sort((a, b) => v(b) - v(a));
  const sum = rows.reduce((a, r) => a + v(r), 0);
  // The measure in its own words, small unless it is a name or an abbreviation.
  const own = (f.series?.[0] ?? about).trim();
  const measure = own && !/^(?:value|amount|number|count|total|figure)s?$/i.test(own) && own.length < 40 ? (/^[A-Z][a-z]/.test(own) ? own[0].toLowerCase() + own.slice(1) : own) : '';
  switch (f.kind) {
    case 'bars':
    case 'tiles':
    case 'columns':
      if (rows.length < 2) return '';
      if ((f.series?.length ?? 1) > 1) {
        const s = f.series!;
        const t = s.map((_, i) => rows.reduce((a, r) => a + v(r, i), 0));
        const b = t.indexOf(Math.max(...t));
        const n = rows.filter((r) => v(r, b) === Math.max(...r.values.map((x) => x ?? -Infinity))).length;
        // Two ends of a range: which is widest says more than which end is higher.
        if (s.length === 2 && /^(?:low|lowest|min(?:imum)?|from|at least|best case)\b/i.test(s[0]) && /^(?:high|highest|max(?:imum)?|to|up to|at most|worst case)\b/i.test(s[1])) {
          const most = [...rows].sort((x, y) => v(y, 1) - v(x, 1))[0];
          return `${cap(most.label)} is highest, ${say(v(most, 0))} to ${say(v(most, 1))}`;
        }
        if (n === rows.length) return `${cap(s[b])} ${/s$/i.test(s[b]) && !/ss$/i.test(s[b]) ? 'are' : 'is'} the largest every time`;
        return `${cap(s[b])} is the largest in ${count(n, 'row')} of ${small[rows.length] ?? rows.length}`;
      }
      return v(top[0]) === v(top[1]) ? `${cap(top[0].label)} and ${top[1].label} are level at ${say(v(top[0]))}` : `${cap(top[0].label)} is highest${measure ? ` for ${measure}` : ''}, at ${say(v(top[0]))}`;
    case 'share':
      return rows.length > 1 && sum > 0 ? `${cap(top[0].label)} is ${pct(v(top[0]) / sum)} of the whole` : '';
    case 'pareto': {
      if (rows.length < 3 || sum <= 0) return '';
      let [n, at] = [0, 0];
      while (n < top.length && at < sum * 0.7) at += v(top[n++]);
      return `${cap(small[n] ?? String(n))} of ${small[rows.length] ?? rows.length} make up ${pct(at / sum)} of it`;
    }
    case 'line':
    case 'area': {
      if (rows.length < 2) return '';
      const ends = (f.series ?? ['']).map((name, i) => {
        const own = rows.filter((r) => r.values[i] !== null && r.values[i] !== undefined);
        return { name, a: own[0], b: own.at(-1), from: own[0]?.values[i] ?? 0, to: own.at(-1)?.values[i] ?? 0 };
      });
      const e = ends.toSorted((p, q) => Math.abs(q.to - q.from) - Math.abs(p.to - p.from))[0];
      if (!e?.a || !e.b) return '';
      const who = f.series && f.series.length > 1 ? cap(e.name) : cap(e.name && !/^(?:value|amount|total|count|number)$/i.test(e.name) ? e.name : 'It');
      return e.to === e.from ? `${who} ended where it began, at ${say(e.to)}` : `${who} went from ${say(e.from)} in ${e.a.label} to ${say(e.to)} in ${e.b.label}`;
    }
    case 'slope': {
      const by = rows.toSorted((a, b) => Math.abs(v(b, 1) - v(b)) - Math.abs(v(a, 1) - v(a)))[0];
      return by && v(by) !== v(by, 1) ? `${cap(by.label)} moved the most, from ${say(v(by))} to ${say(v(by, 1))}` : '';
    }
    case 'gap': {
      const by = rows.toSorted((a, b) => Math.abs(v(b, 1) - v(b)) - Math.abs(v(a, 1) - v(a)))[0];
      return by ? `The widest gap is at ${by.label}` : '';
    }
    case 'variance': {
      const far = rows.filter((r) => v(r, 1)).map((r) => ({ r, d: (v(r) - v(r, 1)) / Math.abs(v(r, 1)) })).toSorted((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
      return far && Math.abs(far.d) > 0.004 ? `${cap(far.r.label)} came in ${pct(far.d)} ${far.d > 0 ? 'over' : 'under'} plan` : rows.length ? 'Everything came in on plan' : '';
    }
    case 'waterfall': {
      const steps = rows.slice(1).filter((r) => !/^(?:closing|end|final|new)\b/i.test(r.label));
      const big = steps.toSorted((a, b) => Math.abs(v(b)) - Math.abs(v(a)))[0];
      return big ? `${cap(big.label)} is the largest step, ${tell(v(big), unit, { plus: true })}` : '';
    }
    case 'heat': {
      const cells = rows.flatMap((r) => r.values.map((x, i) => ({ r: r.label, c: f.series?.[i] ?? '', x: x ?? -Infinity })));
      const m = cells.toSorted((a, b) => b.x - a.x)[0];
      return m ? `The highest is ${m.r}, ${m.c}, at ${say(m.x)}` : '';
    }
    case 'funnel':
      return rows.length > 1 && v(rows[0]) ? `${pct(v(rows.at(-1)!) / v(rows[0]))} of ${say(v(rows[0]))} reach the end` : '';
    case 'target':
    case 'scorecard': {
      const items = f.items ?? [];
      if (items.length && items.some((i) => i.state)) {
        const good = items.filter((i) => i.state === 'good' || i.state === 'done').length;
        return good === items.length ? `All ${small[items.length] ?? items.length} are on target` : `${cap(small[good] ?? String(good))} of ${small[items.length] ?? items.length} ${good === 1 ? 'is' : 'are'} on target`;
      }
      const hit = rows.filter((r) => (LOW_BEST.test(r.label) ? v(r) <= v(r, 1) : v(r) >= v(r, 1))).length;
      return rows.length ? `${cap(small[hit] ?? String(hit))} of ${small[rows.length] ?? rows.length} ${hit === 1 ? 'meets its' : 'meet their'} target` : '';
    }
    case 'gantt': {
      const all = (f.items ?? []).filter((i) => i.start !== undefined);
      if (all.length < 2) return '';
      const from = Math.min(...all.map((i) => i.start!));
      const to = Math.max(...all.map((i) => i.end ?? i.start!));
      return from > 3650 ? `${cap(count(all.length, 'piece'))} of work from ${sayDay(from)} to ${sayDay(to, true)}` : `${cap(count(all.length, 'piece'))} of work in order`;
    }
    case 'timeline': {
      const all = inTime(f.items ?? []);
      return all.length > 1 && all[0].when && all.at(-1)!.when ? `${cap(count(all.length, 'date'))}, ${all[0].when} to ${all.at(-1)!.when}` : '';
    }
    case 'roadmap':
    case 'board': {
      const by = (f.columns ?? []).map((c) => ({ c, n: (f.items ?? []).filter((i) => (i.when ?? i.group) === c).length })).filter((x) => x.n);
      return by.length ? `${cap(small[by[0].n] ?? String(by[0].n))} in ${by[0].c}${by.length > 1 ? `, ${by.slice(1).map((x) => `${small[x.n] ?? x.n} in ${x.c}`).join(', ')}` : ''}` : '';
    }
    case 'risks': {
      const all = f.items ?? [];
      const s = f.scale ?? 5;
      const hot = all.filter((i) => ((i.x ?? 0) * (i.y ?? 0)) / (s * s) >= 0.5).toSorted((a, b) => (b.x ?? 0) * (b.y ?? 0) - (a.x ?? 0) * (a.y ?? 0));
      return hot.length === 1 ? `${cap(hot[0].label)} is the one to watch` : hot.length ? `${cap(count(hot.length, 'risk'))} of ${small[all.length] ?? all.length} need action now` : `${cap(count(all.length, 'risk'))}, none of them severe`;
    }
    case 'decision': {
      const cols = f.columns ?? [];
      const t = cols.map((_, i) => (f.cells ?? []).reduce((a, r) => a + (parseFloat(r.cells[i]) || 0) * (r.weight ?? 1), 0));
      const best = t.indexOf(Math.max(...t));
      return cols[best] && t.filter((x) => Math.abs(x - t[best]) < 1e-9).length === 1 ? `${cap(cols[best])} scores highest` : '';
    }
    case 'steps':
    case 'cycle':
      return f.items?.length ? `${cap(count(f.items.length, 'step'))}, in order` : '';
    case 'network':
      return f.nodes?.length ? `${cap(count(f.nodes.length, 'system'))}${(f.groups?.length ?? 0) > 1 ? ` in ${count(f.groups!.length, 'zone')}` : ''}, and what talks to what` : '';
    case 'lanes':
      return f.nodes?.length ? `${cap(count(f.nodes.length, 'step'))} between ${small[f.groups?.length ?? 0] ?? f.groups?.length}` : '';
    case 'flow': {
      const choices = (f.nodes ?? []).filter((n) => n.shape === 'choice').length;
      return f.nodes?.length ? `${cap(count(f.nodes.length, 'step'))}${choices ? `, ${count(choices, 'of them a choice', 'of them choices').replace(/^one of them/, 'one of them')}` : ' from start to end'}` : '';
    }
    case 'sequence':
      return f.links?.length ? `${cap(count(f.links.length, 'message'))} between ${small[f.nodes?.length ?? 0] ?? f.nodes?.length}` : '';
    case 'layers':
      return f.groups?.length ? `${cap(count(f.groups.length, 'layer'))}, each standing on the one below` : '';
    case 'tree': {
      const under = new Set((f.links ?? []).map((l) => l.to));
      const top = (f.nodes ?? []).filter((n) => !under.has(n.id));
      return top.length === 1 && f.nodes!.length > 2 ? `${cap(count(f.nodes!.length - 1, 'part'))} under ${top[0].label}` : '';
    }
    case 'raci':
      return f.cells?.length ? `Who does each of ${count(f.cells.length, 'piece')} of work` : '';
    case 'compare':
      return f.columns?.length ? `${cap(count(f.columns.length, 'option'))} against ${count(f.cells?.length ?? 0, 'point')}` : '';
    default:
      return '';
  }
}

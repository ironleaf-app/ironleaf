// The one file that is sent: a page anybody can open in a browser, fill in and send back. Everything it needs is inside it
// and it can reach nothing outside: its own fence says so. Pure: it hands back the file's words.

import { GAP, plainOf, type Look, type Piece } from './send-pieces';
import { dayInWords, type GapKind } from './send-gaps';
import { gapsOf, ticksIn, unitPieces, type Block, type Gap, type SentNote, type Unit } from './send-note';
import { LOOK } from './send-look';
import { RUN } from './send-run';
import { styleCss } from './text-style';

export interface MayDo {
  ticks: boolean;
  words: boolean;
  remarks: boolean;
}

/** What travels in the file for the answers to be read by, and nothing about where the note is kept. */
export interface Sent {
  ironleaf: 'sent';
  v: 1;
  id: string;
  title: string;
  file: string;
  from: string;
  to: string;
  may: MayDo;
  ask: { id: string; kind: GapKind; label: string; spare?: true }[];
  ticks: { id: string; label: string; on: boolean }[];
  answers: null;
}

export interface PageIn {
  id: string;
  note: SentNote;
  title: string;
  /** The file's name without its ending. */
  file: string;
  from: string;
  to: string;
  says: string;
  /** The day it is needed by (2026-12-11), or ''. */
  by: string;
  may: MayDo;
  /** Pictures by what was written for them, as data: addresses. */
  pictures?: Record<string, { src: string; w: number; h: number }>;
  /** Notes shown inside this one, when their words are to go too. */
  embeds?: Record<string, SentNote>;
  /** The @font-face rules, with the letters inside them. */
  letters?: string;
  /** Lines show where they were broken. */
  breaks?: boolean;
  isPrivate?(target: string): boolean;
  /** For looking at before it is made: no script, and nothing that says scripts are off. */
  preview?: boolean;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MARKS = new Set(['green', 'blue', 'pink', 'purple', 'orange', 'grey']);

/** The looks words were given, each as a class, so the page needs no style written on a tag. */
class Styles {
  private known = new Map<string, string>();
  of(look: Look): string {
    return look.style ? this.name(styleCss({ ...look.style, align: undefined, lead: undefined }) + (look.style.under ? ';text-decoration:underline' : '')) : '';
  }
  name(css: string): string {
    if (!css) return '';
    let name = this.known.get(css);
    if (!name) this.known.set(css, (name = `s${this.known.size}`));
    return name;
  }
  css(): string {
    const night = (css: string): string => css.replace(/(^|;)(color|background):([^;]+)/g, (_, a: string, what: string, c: string) => `${a}${what}:color-mix(in oklab,${c} ${what === 'color' ? '52%,#fff' : '34%,#1f2428'})`);
    const rules = [...this.known].map(([css, name]) => `.${name}{${css.replace(/^;/, '')}}`).join('');
    const dark = [...this.known].filter(([css]) => /color|background/.test(css)).map(([css, name]) => `.${name}{${night(css.replace(/^;/, ''))}}`).join('');
    return rules + (dark ? `@media (prefers-color-scheme:dark){${dark}}` : '');
  }
}

function field(g: Gap, hint: string): string {
  const name = esc(g.label);
  const at = `data-g="${g.id}"`;
  const holds = hint && hint.toLowerCase() !== g.label.toLowerCase() ? ` placeholder="${esc(hint)}"` : ' placeholder=" "';
  switch (g.kind) {
    case 'lines': return `<textarea ${at} rows="3" maxlength="10000" aria-label="${name}"${holds}></textarea>`;
    case 'number': return `<input ${at} type="text" inputmode="decimal" maxlength="40" autocomplete="off" aria-label="${name}"${holds}>`;
    case 'day': return `<input ${at} type="date" aria-label="${name}">`;
    case 'words': return `<input ${at} type="text" maxlength="2000" autocomplete="off" aria-label="${name}"${holds}>`;
    case 'any': return `<span class="ch" role="group" aria-label="${name}">${g.choices.map((c) => `<label><input ${at} type="checkbox" value="${esc(c)}">${esc(c)}</label>`).join('')}</span>`;
    default:
      if (g.choices.length > 6) return `<select ${at} aria-label="${name}"><option value="">Choose one</option>${g.choices.map((c) => `<option>${esc(c)}</option>`).join('')}</select>`;
      return `<span class="ch" role="radiogroup" aria-label="${name}">${g.choices.map((c) => `<label><input ${at} type="radio" name="${g.id}" value="${esc(c)}">${esc(c)}</label>`).join('')}</span>`;
  }
}

/** Columns a page of ordinary width has room for. */
const MANY = 5;

class Drawing {
  readonly styles = new Styles();
  constructor(private readonly p: PageIn) {}

  private piece(note: SentNote, x: Piece, gaps: Map<string, Gap>): string {
    if (x.gap) {
      const g = gaps.get(x.gap);
      return g ? `<span class="g" data-gap="${g.id}">${field(g, g.how === 'mark' && !g.choices.length ? markHint(note, g) : '')}</span>` : '';
    }
    if (x.turn) return '<br>';
    if (x.picture) {
      const pic = this.p.pictures?.[x.picture.target];
      return `<span data-gap="">${pic ? `<img src="${esc(pic.src)}" alt="${esc(x.picture.words)}" width="${pic.w}" height="${pic.h}">` : esc(x.picture.words)}</span>`;
    }
    let html = esc(x.text);
    const { look } = x;
    if (look.code) html = `<code>${html}</code>`;
    if (look.tag) html = `<${look.tag}>${html}</${look.tag}>`;
    if (look.bold) html = `<strong>${html}</strong>`;
    if (look.italic) html = `<em>${html}</em>`;
    if (look.struck) html = `<s>${html}</s>`;
    if (look.mark !== undefined) html = `<mark${MARKS.has(look.mark) ? ` class="${look.mark}"` : ''}>${html}</mark>`;
    const cls = this.styles.of(look);
    return cls ? `<span class="${cls}">${html}</span>` : html;
  }

  /** A unit's words, and its tick-box before them. */
  unit(note: SentNote, u: Unit, live: boolean): string {
    const gaps = new Map(gapsOf(note, u.id).map((g) => [g.id, g]));
    const pieces = unitPieces(note, u, { isPrivate: this.p.isPrivate });
    const words = pieces.map((x) => this.piece(note, x, gaps)).join('');
    const says = plainOf(pieces).replaceAll(GAP, '').trim();
    const box = u.tick ? `<input class="tk" type="checkbox"${live && this.p.may.ticks ? ` data-t="${u.tick.id}"` : ' disabled'}${u.tick.on ? ' checked' : ''} aria-label="${esc(says.slice(0, 120) || 'Tick')}">` : '';
    if (!words) return box;
    return `${box}${live && says ? `<span class="w" data-w="${u.id}">${words}</span>` : `<span>${words}</span>`}`;
  }

  private table(note: SentNote, b: Extract<Block, { kind: 'table' }>, live: boolean): string {
    const side = b.align.map((a) => (a === 'right' ? 'r' : a === 'center' ? 'c' : ''));
    const heads = (b.rows[0] ?? []).map((u) => plainOf(unitPieces(note, u, { isPrivate: this.p.isPrivate })).replaceAll(GAP, '').trim());
    const row = (cells: Unit[], n: number): string => {
      const line = cells[0]?.line;
      const at = live && line !== undefined ? ` data-l="l${line}"` : '';
      const tds = b.align.map((_, c) => {
        const u = cells[c];
        const html = u ? this.unit(note, u, live) : '';
        const said = u ? plainOf(unitPieces(note, u, { isPrivate: this.p.isPrivate })) : '';
        const cls = [side[c], n && !c && html ? 'first' : '', n && !html ? 'none' : '', /\S{25}/.test(said) ? 'long' : said.length < 11 && !said.includes(GAP) ? 'short' : ''].filter(Boolean).join(' ');
        const attrs = cls ? ` class="${cls}"` : '';
        // On a phone each cell says its column, but for the first, which is the row's name; unless that is asked for too.
        const says = !!heads[c] && (c > 0 || (!!u && gapsOf(note, u.id).length > 0));
        return n ? `<td role="cell"${attrs}${says ? ` data-h="${esc(heads[c])}"` : ''}>${html}</td>` : `<th role="columnheader" scope="col"${attrs}>${html}</th>`;
      });
      return `<tr role="row"${at}${b.totals && n === b.rows.length - 1 ? ' class="sum"' : ''}>${tds.join('')}</tr>`;
    };
    const [head, ...rest] = b.rows;
    const cols = b.widths ? `<colgroup>${b.widths.map((w) => `<col class="${this.styles.name(`width:${Math.min(100, w)}%`)}">`).join('')}</colgroup>` : '';
    return `<div class="tb${b.align.length > 2 ? ' stack' : ''}${b.align.length > MANY ? ' many' : ''}"><table role="table">${cols}<thead role="rowgroup">${row(head, 0)}</thead><tbody role="rowgroup">${rest.map((r, i) => row(r, i + 1)).join('')}</tbody></table></div>`;
  }

  /** The blocks, those that belong together kept together. */
  blocks(note: SentNote, all: Block[], live: boolean): string {
    const out: string[] = [];
    const at = (u: Unit): string => (live ? ` data-l="l${u.line}"` : '');
    for (let i = 0; i < all.length; i++) {
      const b = all[i];
      if (b.quote) {
        let end = i;
        while (end + 1 < all.length && all[end + 1].quote && (all[end + 1].joined || all[end + 1].quote > 1)) end++;
        out.push(`<blockquote>${this.blocks(note, all.slice(i, end + 1).map((x) => ({ ...x, quote: 0 })), live)}</blockquote>`);
        i = end;
        continue;
      }
      switch (b.kind) {
        case 'head': {
          const tag = `h${Math.min(4, b.level + 1)}`;
          out.push(`<${tag}${at(b.unit)}>${this.unit(note, b.unit, live)}</${tag}>`);
          break;
        }
        case 'para': {
          const turn = this.p.breaks === false ? ' ' : '<br>';
          const lines = [`<span${at(b.unit)}>${this.unit(note, b.unit, live)}</span>`];
          if (b.title) {
            out.push(`<p class="ttl"${at(b.unit)}>${this.unit(note, b.unit, live)}</p>`);
            break;
          }
          for (let n = all[i + 1]; n?.kind === 'para' && n.joined && !n.title && !n.quote; n = all[i + 1]) {
            // A place for many lines stands on its own already.
            lines.push(gapsOf(note, n.unit.id)[0]?.kind === 'lines' ? ' ' : turn, `<span${at(n.unit)}>${this.unit(note, n.unit, live)}</span>`);
            i++;
          }
          out.push(lines.length > 1 ? `<p>${lines.join('')}</p>` : `<p${at(b.unit)}>${this.unit(note, b.unit, live)}</p>`);
          break;
        }
        case 'item':
        case 'under': {
          let end = i;
          while (end + 1 < all.length && !all[end + 1].quote && (all[end + 1].kind === 'item' || all[end + 1].kind === 'under')) end++;
          out.push(this.list(note, all.slice(i, end + 1) as Listed[], live));
          i = end;
          break;
        }
        case 'table': out.push(this.table(note, b, live)); break;
        case 'code': out.push(`<pre>${esc(b.words)}</pre>`); break;
        case 'rule': out.push('<hr>'); break;
        case 'embed': {
          const inner = this.p.embeds?.[b.target];
          if (inner && live) out.push(`<blockquote>${this.blocks(inner, inner.blocks, false)}</blockquote>`);
          break;
        }
      }
    }
    return out.join('\n');
  }

  private list(note: SentNote, items: Listed[], live: boolean): string {
    const depth = items[0].depth;
    const ordered = items[0].kind === 'item' && !!items[0].number;
    const out: string[] = [];
    for (let i = 0; i < items.length; ) {
      const b = items[i];
      let end = i + 1;
      while (end < items.length && (items[end].kind === 'under' || items[end].depth > depth)) end++;
      const mine = items.slice(i + 1, end);
      const under = mine.filter((x, n) => x.kind === 'under' && !mine.slice(0, n).some((y) => y.kind === 'item'));
      const deeper = mine.slice(under.length);
      const number = b.kind === 'item' && b.number ? ` value="${parseInt(b.number, 10)}"` : '';
      out.push(`<li${b.unit.tick ? ' class="t"' : ''}${number}${live ? ` data-l="l${b.unit.line}"` : ''}>${this.unit(note, b.unit, live)}${under.map((x) => `<p class="in"${live ? ` data-l="l${x.unit.line}"` : ''}>${this.unit(note, x.unit, live)}</p>`).join('')}${deeper.length ? this.list(note, deeper, live) : ''}</li>`);
      i = end;
    }
    return ordered ? `<ol>${out.join('')}</ol>` : `<ul>${out.join('')}</ul>`;
  }
}

type Listed = Extract<Block, { kind: 'item' | 'under' }>;

/** What a mark itself says it wants, to stand faintly in the gap. */
const markHint = (note: SentNote, g: Gap): string => note.text.slice(g.from + 2, g.to - 2).replace(/^(?:number|day|one|any)\s*:\s*/i, '').trim();

/** What they can do, in a sentence. */
export function howTo(p: Pick<PageIn, 'may' | 'from'> & { gaps: number; ticks: number }): string {
  const can = [p.gaps ? 'fill in what’s missing' : '', p.may.ticks && p.ticks ? 'tick what’s done' : '', p.may.words ? 'press any words to change them' : '', p.may.remarks ? 'leave a remark on any line' : ''].filter(Boolean);
  const said = can.length > 1 ? `${can.slice(0, -1).join(', ')} and ${can.at(-1)}` : (can[0] ?? 'read it');
  return `${said[0].toUpperCase()}${said.slice(1)}. Then press Save my answers at the foot, and send the file it makes back${p.from ? ` to ${p.from}` : ''}.`;
}

export const jsonIn = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

async function print(words: string): Promise<string> {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(words)));
  return `'sha256-${btoa(String.fromCharCode(...sum))}'`;
}

const same = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

/** On a sheet to sign, every empty row after the first: nobody is asked to fill in more than one. */
const spareIn = (note: SentNote): Set<string> =>
  new Set(note.blocks.flatMap((b) => {
    if (b.kind !== 'table') return [];
    const mine = b.rows.flat().flatMap((u) => gapsOf(note, u.id)).filter((g) => g.fresh);
    return mine.filter((g) => g.line !== mine[0].line).map((g) => g.id);
  }));

export async function sendPage(p: PageIn): Promise<string> {
  const draw = new Drawing(p);
  // A heading that only says the title again isn't said twice.
  const [first, ...rest] = p.note.blocks;
  const again = first?.kind === 'head' && !gapsOf(p.note, first.unit.id).length && same(plainOf(unitPieces(p.note, first.unit)), p.title);
  const body = draw.blocks(p.note, again ? rest : p.note.blocks, true);
  const ticks = ticksIn(p.note);
  const spare = spareIn(p.note);
  const sent: Sent = {
    ironleaf: 'sent', v: 1, id: p.id, title: p.title, file: p.file, from: p.from, to: p.to, may: p.may,
    ask: p.note.gaps.map((g) => ({ id: g.id, kind: g.kind, label: g.label, ...(spare.has(g.id) ? { spare: true as const } : {}) })),
    ticks: p.may.ticks ? ticks.map((t) => ({ id: t.id, label: t.label, on: t.on })) : [],
    answers: null,
  };
  const css = `${p.letters ?? ''}${LOOK}${draw.styles.css()}`;
  const fence = `default-src 'none'; script-src ${await print(RUN)}; style-src ${await print(css)}; img-src data:; font-src data:; base-uri 'none'; form-action 'none'`;
  const head = `<meta data-i charset="utf-8">${p.preview ? '' : `<meta data-i http-equiv="Content-Security-Policy" content="${esc(fence)}">`}<meta data-i name="viewport" content="width=device-width,initial-scale=1"><meta data-i name="color-scheme" content="light dark"><meta data-i name="referrer" content="no-referrer"><title>${esc(p.title)}</title><style id="ironleaf-look">${css}${p.preview ? 'html{scrollbar-width:thin;scrollbar-color:#8886 transparent}' : ''}</style>`;
  const who = [p.from ? `From ${esc(p.from)}` : '', p.to ? `${p.from ? 'for' : 'For'} ${esc(p.to)}` : ''].filter(Boolean).join(', ');
  const top = `<header>${who ? `<p class="who">${who}</p>` : ''}<h1>${esc(p.title)}</h1>${p.says.trim() ? `<p class="says">${esc(p.says.trim())}</p>` : ''}${p.by ? `<p class="by">Needed by <b>${esc(dayInWords(p.by, false))}</b></p>` : ''}<p class="how">${esc(howTo({ may: p.may, from: p.from, gaps: p.note.gaps.length, ticks: ticks.length }))}</p>${p.to ? '' : '<label class="name">Your name<input id="who" type="text" maxlength="60" autocomplete="name"></label>'}</header>`;
  const off = p.preview ? '' : '<p class="off">This is only a look at the page: it can be read here, but not filled in and saved. Open the file in a browser, such as Chrome, Edge, Safari or Firefox, to do that.</p>';
  const foot = `<section id="done" tabindex="-1" aria-live="polite" hidden><h2></h2><p></p></section><p class="fine">What you type stays in this page until you send the file back. Made with Ironleaf.</p><div class="bar"${p.preview ? '' : ' hidden'}><p id="said" role="status">${p.preview ? `${p.note.gaps.length ? `0 of ${p.note.gaps.length - spare.size} filled in` : 'Nothing filled in yet'}` : ''}</p><button class="quiet" id="sayall" type="button" aria-pressed="false"${p.preview && p.may.remarks ? '' : ' hidden'}>Leave a remark</button><button class="main" id="save" type="button">Save my answers</button></div>`;
  const run = p.preview ? '' : `<script type="application/json" id="ironleaf-sent">${jsonIn(sent)}</script><script id="ironleaf-run">${RUN}</script>`;
  return `<!doctype html>\n<html lang="en-AU"><head>${head}</head><body><main${p.note.blocks.some((b) => b.kind === 'table' && b.align.length > MANY) ? ' class="wide"' : ''}>${off}${top}\n${body}\n${foot}</main>${run}</body></html>`;
}

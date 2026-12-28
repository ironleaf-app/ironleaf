// A number in a sheet as its format says it is read: money, parts of a hundred, days and times. The codes are Excel's own.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const BUILT_IN: Record<number, string> = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'd/mm/yyyy h:mm', 37: '#,##0;(#,##0)', 38: '#,##0;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 41: '#,##0;(#,##0);"-"', 42: '$#,##0;($#,##0);"-"', 43: '#,##0.00;(#,##0.00);"-"', 44: '$#,##0.00;($#,##0.00);"-"', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' };
const INKS: Record<string, string> = { red: '#c00000', blue: '#0000ff', green: '#008000', black: '#000000', magenta: '#ff00ff', cyan: '#008b8b', yellow: '#b8860b', white: '#ffffff' };

type Piece = { is: 'lit' | 'code'; v: string };
/** A code cut into what is said as it stands and what stands for something. */
function pieces(code: string): Piece[] {
  const out: Piece[] = [];
  for (const m of code.matchAll(/"([^"]*)"|\\(.)|_.|\*.|\[(\$[^\]-]*)?[^\]]*\]|([\s\S])/g)) {
    if (m[1] !== undefined) out.push({ is: 'lit', v: m[1] });
    else if (m[2] !== undefined) out.push({ is: 'lit', v: m[2] });
    else if (m[0][0] === '[') { if (m[3]) out.push({ is: 'lit', v: m[3].slice(1) }); else if (/^\[(h+|m+|s+)\]$/i.test(m[0])) out.push({ is: 'code', v: m[0] }); }
    else if (m[4] !== undefined) out.push({ is: 'code', v: m[4] });
  }
  return out;
}
const sections = (code: string): string[] => code.match(/(?:"[^"]*"|\\.|\[[^\]]*\]|[^;"\\[])+|(?<=;|^)(?=;|$)/g) ?? [code];
const isDay = (p: Piece[]) => { const c = p.filter((x) => x.is === 'code').map((x) => x.v).join(''); return /[dmyhs]/i.test(c) && !/General/i.test(c) && !/[#0?]\s*[#0?,.]*[#0?]/.test(c.replace(/s+\.0+/gi, 's')); };

export const general = (n: number): string => {
  if (!Number.isFinite(n)) return String(n);
  const a = Math.abs(n);
  return a !== 0 && (a >= 1e11 || a < 1e-9) ? n.toExponential(5).replace(/\.?0+e/, 'e').replace('e', 'E') : String(Number(n.toPrecision(11)));
};

function day(serial: number, p: Piece[], from1904: boolean): string {
  const whole = serial + (from1904 ? 1462 : 0);
  // To the nearest thousandth of a second: a time kept as a part of a day is never quite itself.
  const ms = Math.round(whole * 86_400_000);
  const d = new Date(ms - 25_569 * 86_400_000);
  const code = p.map((x) => (x.is === 'lit' ? '\u0001'.repeat(x.v.length) : x.v)).join('');
  const lits = p.filter((x) => x.is === 'lit').map((x) => x.v).join('');
  const noon = /am\/pm|a\/p/i.test(code);
  let at = 0, last = '';
  return code.replace(/\u0001|am\/pm|a\/p|\[h+\]|\[m+\]|\[s+\]|y+|m+|d+|h+|s+(?:\.0+)?|[\s\S]/gi, (t, i: number) => {
    if (t === '\u0001') return lits[at++];
    const k = t[0].toLowerCase(), n = t.length;
    const two = (v: number) => (n > 1 ? String(v).padStart(2, '0') : String(v));
    if (/^am\/pm$/i.test(t)) { const half = d.getUTCHours() < 12 ? 'am' : 'pm'; return t === t.toUpperCase() ? half.toUpperCase() : half; }
    if (/^a\/p$/i.test(t)) return d.getUTCHours() < 12 ? 'a' : 'p';
    if (k === '[') { const u = t[1].toLowerCase(); last = u; return String(Math.floor(ms / (u === 'h' ? 3_600_000 : u === 'm' ? 60_000 : 1000))); }
    if (k === 'y') return (last = k), n > 2 ? String(d.getUTCFullYear()) : String(d.getUTCFullYear()).slice(-2);
    if (k === 'm') {
      const rest = code.slice(i + n).replace(/[^a-z]/gi, '');
      // After an hour or before a second it is minutes; anywhere else, the month.
      if (last === 'h' || /^s/i.test(rest)) return (last = 'min'), two(d.getUTCMinutes());
      last = k;
      const name = MONTHS[d.getUTCMonth()];
      return n === 1 || n === 2 ? two(d.getUTCMonth() + 1) : n === 3 ? name.slice(0, 3) : n === 5 ? name[0] : name;
    }
    if (k === 'd') return (last = k), n < 3 ? two(d.getUTCDate()) : n === 3 ? DAYS[d.getUTCDay()].slice(0, 3) : DAYS[d.getUTCDay()];
    if (k === 'h') return (last = k), two(noon ? d.getUTCHours() % 12 || 12 : d.getUTCHours());
    if (k === 's') { last = k; const parts = t.split('.'); const s = String(d.getUTCSeconds()); return (parts[0].length > 1 ? s.padStart(2, '0') : s) + (parts[1] ? `.${String(d.getUTCMilliseconds()).padStart(3, '0').slice(0, parts[1].length)}` : ''); }
    return t;
  }).trim();
}

function figure(n: number, p: Piece[]): string {
  const code = p.map((x) => (x.is === 'code' ? x.v : '')).join('');
  if (!/[#0?]/.test(code)) return p.map((x) => (x.is === 'lit' ? x.v : /[@#0?]/.test(x.v) ? general(n) : x.v)).join('');
  const hundreds = (code.match(/%/g) ?? []).length;
  const span = /[#0?][#0?,.\s/]*(?:E[+-]?0+)?/i.exec(code)![0].trimEnd();
  const thousands = /,+$/.exec(span.replace(/[^#0?,]+$/, ''))?.[0].length ?? 0;
  const v = Math.abs(n) * 100 ** hundreds / 1000 ** thousands;
  const [whole, dec = ''] = span.replace(/,+$/, '').split('.');
  const power = /E([+-]?)(0+)/i.exec(span);
  let said: string;
  if (power) { const [a, e] = v.toExponential((/^[0#?]*/.exec(dec)?.[0] ?? '').length).split('e'); said = `${a}E${e[0] === '-' ? '-' : power[1] === '+' ? '+' : ''}${e.slice(1).padStart(power[2].length, '0')}`; }
  else if (span.includes('/')) said = general(v);
  else {
    const places = dec.replace(/[^0#?]/g, '');
    const [a, b = ''] = v.toFixed(Math.min(20, places.length)).split('.');
    const least = whole.replace(/[^0]/g, '').length;
    const digits = a === '0' && !least ? '' : a.padStart(least, '0');
    let tail = b;
    for (let i = places.length - 1; i >= 0 && places[i] === '#' && tail.endsWith('0'); i--) tail = tail.slice(0, -1);
    said = (/,/.test(whole) ? digits.replace(/\B(?=(\d{3})+$)/g, ',') : digits) + (tail ? `.${tail}` : '');
  }
  let out = '', put = false, inside = 0;
  for (const x of p) {
    if (x.is === 'lit') out += x.v;
    else if (inside < span.length && code.indexOf(span) <= inside + code.indexOf(span) && (put || /[#0?]/.test(x.v)) && /[#0?,.\s/E+-]/i.test(x.v)) { if (!put) (out += said), (put = true); inside++; }
    else out += x.v;
  }
  return out.trim();
}

/** The words for a number, and the ink its format asks for. */
export function figured(n: number, code: string, from1904 = false): { text: string; colour?: string } {
  if (!code || /^General$/i.test(code)) return { text: general(n) };
  const all = sections(code);
  const asks = all.map((s) => /\[(<=|>=|<>|<|>|=)(-?[\d.]+)\]/.exec(s));
  let i = asks.findIndex((a) => a && ({ '<': n < +a[2], '>': n > +a[2], '=': n === +a[2], '<=': n <= +a[2], '>=': n >= +a[2], '<>': n !== +a[2] } as Record<string, boolean>)[a[1]]);
  const asked = i >= 0;
  if (!asked) i = asks.some(Boolean) ? asks.findIndex((a) => !a) : n > 0 || all.length === 1 ? 0 : n < 0 ? 1 : all.length > 2 ? 2 : 0;
  const s = all[Math.max(0, i)] ?? all[0];
  const colour = INKS[/\[(red|blue|green|black|magenta|cyan|yellow|white)\]/i.exec(s)?.[1].toLowerCase() ?? ''];
  const p = pieces(s.replace(/\[(red|blue|green|black|magenta|cyan|yellow|white|color\d+)\]/gi, '').replace(/General/gi, '@'));
  if (isDay(p)) return { text: n < 0 ? general(n) : day(n, p, from1904), colour };
  const said = figure(n, p);
  return { text: n < 0 && (all.length === 1 || i === 0) && !asked ? `-${said}` : said, colour };
}

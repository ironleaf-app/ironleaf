// Made-up OneNote exports for the tests, built the way OneNote on Windows builds a "Single File Web Page": the same boxes,
// styles, layout tables and line breaks, and tags drawn as small pictures. Everybody and everything in them is invented.
import { deflateSync } from 'node:zlib';

const crc = (b) => {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
};
/** A PNG whose dots come from `at(x, y)`: [r, g, b, a]. Every way a line can be packed is used in turn. */
export function png(width, height, at) {
  const rows = [];
  let last = Buffer.alloc(width * 4);
  for (let y = 0; y < height; y++) {
    const row = Buffer.from(Array.from({ length: width }, (_, x) => at(x, y)).flat());
    const how = y % 5;
    const packed = Buffer.from(row.map((v, i) => {
      const [a, b, c] = [i > 3 ? row[i - 4] : 0, last[i], i > 3 ? last[i - 4] : 0];
      const near = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      return (v - [0, a, b, (a + b) >> 1, near[0] <= near[1] && near[0] <= near[2] ? a : near[1] <= near[2] ? b : c][how]) & 255;
    }));
    rows.push(Buffer.from([how]), packed);
    last = row;
  }
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const size = Buffer.alloc(13);
  size.writeUInt32BE(width);
  size.writeUInt32BE(height, 4);
  size.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', size), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

const NONE = [0, 0, 0, 0];
const TEAL = [16, 120, 158, 255];
const from = (x, y) => Math.hypot(x - 7.5, y - 7.5);
const tick = (x, y) => (x >= 5 && x <= 7 && Math.abs(y - x - 3) < 1.2) || (x > 7 && x <= 13 && Math.abs(y - (17 - x)) < 1.2);
/** The tags' pictures: OneNote's newer ring, its older box, and two that aren't to-dos. */
export const SIGNS = {
  ring: png(16, 16, (x, y) => (Math.abs(from(x, y) - 7.4) < 0.7 ? [136, 136, 136, 255] : NONE)),
  ringDone: png(16, 16, (x, y) => (from(x, y) > 8 ? NONE : tick(x, y + 1) ? [255, 255, 255, 255] : [119, 25, 170, 255])),
  box: png(16, 16, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? TEAL : [250, 250, 250, 255])),
  boxDone: png(16, 16, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? TEAL : tick(x, y) ? [205, 51, 38, 255] : [250, 250, 250, 255])),
  star: png(16, 16, (x, y) => (from(x, y) < 5 ? [238, 136, 51, 255] : NONE)),
  square: png(16, 16, () => [235, 107, 86, 255]),
  film: png(16, 16, (x, y) => (y < 2 || y > 13 ? NONE : x < 2 || x > 13 || y === 2 || y === 13 ? [59, 59, 59, 255] : [250, 250, 250, 255])),
};

const FONT = 'font-family:Calibri;\r\nfont-size:11.0pt';
/** A line of words. `o.in` is how many steps in it stands, `o.style` more of its style. */
export const line = (html, o = {}) => `<p style='margin:0in;${o.in ? `margin-left:${o.in * 0.375}in;` : ''}${o.style ?? FONT}'${o.lang ? ` lang=${o.lang}` : ''}>${html}</p>`;
export const blank = (o = {}) => line('&nbsp;', o);
export const words = (style, html) => `<span\r\nstyle='${style}'>${html}</span>`;
export const bold = (html) => words('font-weight:bold', html);
export const tag = (name, src) => `<img src="Page_files/${src}.png" width=16\r\nheight=16 alt=${/\W/.test(name) ? `"${name}"` : name}>`;
/** A line with a tag before it. */
export const tagged = (name, src, html, o = {}) => `<p style='color:#000000;margin:0in;${o.in ? `margin-left:${o.in * 0.375}in;` : ''}text-indent:-.1666in;font-family:Calibri;\r\nfont-size:11.0pt'>${tag(name, src)}${html}</p>`;
export const todo = (html, done = false, o = {}) => tagged('To Do', done ? 'ringDone' : 'ring', html, o);
export const item = (html, value) => `<li${value ? ` value=${value}` : ''} style='margin-top:0;margin-bottom:0;vertical-align:middle'>${html.startsWith('<img') ? html : `<span\r\n    style='font-family:Calibri;font-size:11.0pt'>${html}</span>`}</li>`;
export const list = (type, ...of) => `<${/^[1ai]$/.test(type) ? 'ol' : 'ul'} type=${type} style='direction:ltr;unicode-bidi:embed;margin-top:0in;margin-bottom:\r\n 0in'>\r\n ${of.join('\r\n ')}\r\n</${/^[1ai]$/.test(type) ? 'ol' : 'ul'}>`;
export const heading = (n, html) => `<h${n} style='margin:0in;font-family:Calibri;font-size:${[16, 14, 12, 12, 11, 11][n - 1]}.0pt;color:#1E4E79'>${html}</h${n}>`;
export const quote = (html) => `<blockquote style='margin:0in;font-family:Calibri;font-size:11.0pt;color:#595959;\r\nfont-style:italic'>${html}</blockquote>`;
export const picture = (name, width, height, alt) => `<img src="Page_files/${name}" width=${width} height=${height}${alt ? `\r\nalt="${alt}"` : ''}>`;
const cell = (html, more = '') => `<td style='border-style:solid;border-color:#A3A3A3;border-width:1pt;${more}\r\n  vertical-align:top;width:1.3326in;padding:2.0pt 3.0pt 2.0pt 3.0pt'>\r\n  ${/^<(p|ul|ol|div)/.test(html) ? html : line(html)}\r\n  </td>`;
export const table = (...rows) => `<div style='direction:ltr'>\r\n<table border=1 cellpadding=0 cellspacing=0 valign=top style='direction:ltr;\r\n border-collapse:collapse;border-style:solid;border-color:#A3A3A3;border-width:\r\n 1pt' title="" summary="">\r\n ${rows.map((r) => `<tr>\r\n  ${r.map((c) => (Array.isArray(c) ? cell(...c) : cell(c))).join('\r\n  ')}\r\n </tr>`).join('\r\n ')}\r\n</table>\r\n</div>`;
const thin = "<td valign=top style='vertical-align:top;margin:0in;padding:0pt;width:1px;\r\n  height:1px;font-size:1pt'>\r\n  <p style='font-size:1pt'></p>\r\n  </td>";
/** The table with no lines that holds two parts of a page side by side. */
export const beside = (...parts) => `<table border=0 cellpadding=0 cellspacing=0 cols=${parts.length + 1} valign=top style='direction:\r\n ltr;border-collapse:collapse;border-width:0pt;margin-top:.2756in;margin-left:\r\n 0in;width:10.3854in'>\r\n <tr>\r\n  ${thin.repeat(parts.length + 1)}\r\n </tr>\r\n <tr>\r\n  ${thin}\r\n  ${parts.map((p) => `<td rowspan=2 valign=top style='vertical-align:top;margin:0in;padding:0pt;\r\n  width:4.9479in;height:.7729in'>${p}</td>`).join('\r\n  ')}\r\n </tr>\r\n</table>`;
/** Parts of a page put anywhere, in inches ([left, top, width, height, html]): OneNote writes them as a table with no
 *  lines, whose empty rows and columns are exactly as big as the room between them. */
export const placed = (...parts) => {
  const round = (n) => Math.round(n * 1e4) / 1e4;
  const edges = (from, to) => [...new Set([0, ...parts.flatMap((p) => [round(p[from]), round(p[from] + p[to])])])].sort((a, b) => a - b);
  const [xs, ys] = [edges(0, 2), edges(1, 3)];
  const size = (w, h) => `vertical-align:top;margin:0in;padding:0pt;width:${w};\r\n  height:${h}`;
  const rows = ys.slice(1).map((below, r) => {
    const cells = xs.slice(1).map((right, c) => {
      const part = parts.find((p) => round(p[0]) <= xs[c] && right <= round(p[0] + p[2]) && round(p[1]) <= ys[r] && below <= round(p[1] + p[3]));
      if (!part) return `<td valign=top style='${size(`${round(right - xs[c])}in`, `${round(below - ys[r])}in`)}'>\r\n  <p style='font-size:1pt'></p>\r\n  </td>`;
      if (round(part[0]) !== xs[c] || round(part[1]) !== ys[r]) return '';
      const over = xs.filter((x) => x > round(part[0]) && x <= round(part[0] + part[2])).length;
      const down = ys.filter((y) => y > round(part[1]) && y <= round(part[1] + part[3])).length;
      return `<td${over > 1 ? ` colspan=${over}` : ''}${down > 1 ? ` rowspan=${down}` : ''} valign=top style='${size(`${part[2]}in`, `${part[3]}in`)}'>${part[4]}</td>`;
    });
    return `<tr>\r\n  ${`<td valign=top style='${size('1px', `${round(below - ys[r])}in`)}'>\r\n  <p style='font-size:1pt'></p>\r\n  </td>`}${cells.join('')}\r\n </tr>`;
  });
  const top = `<tr>\r\n  <td valign=top style='${size('1px', '1px')}'></td>${xs.slice(1).map((x, c) => `<td valign=top style='${size(`${round(x - xs[c])}in`, '1px')}'></td>`).join('')}\r\n </tr>`;
  return `<table border=0 cellpadding=0 cellspacing=0 cols=${xs.length - 1} valign=top style='direction:\r\n ltr;border-collapse:collapse;border-width:0pt;margin-top:.1826in;margin-left:\r\n 0in;width:${xs.at(-1)}in'>\r\n ${top}\r\n ${rows.join('\r\n ')}\r\n</table>`;
};
export const link = (href, html) => `<a\r\nhref="${href}">${html}</a>`;
export const toPage = (title, section = '') => `onenote:${section ? `${section}.one` : ''}#${encodeURIComponent(title)}&amp;section-id={11111111-2222-4333-8444-555555555555}&amp;page-id={66666666-7777-4888-9999-000000000000}&amp;end`;

/** A page: its title ('' for none), the day and time under it, and what is on it. */
export const page = (title, day, time, ...of) => `<div style='direction:ltr;border-width:100%'>

<div style='direction:ltr;margin-top:0in;margin-left:0in;width:9.9916in'>

<div style='direction:ltr;margin-top:0in;margin-left:0in;width:2.0777in'>

<p style='margin:0in;font-family:"Calibri Light";font-size:20.0pt'>${title || '&nbsp;'}</p>

</div>
${day ? `
<div style='direction:ltr;margin-top:.0388in;margin-left:0in;width:1.902in'>

<p style='margin:0in;font-family:Calibri;font-size:10.0pt;color:#767676'>${day}</p>

<p style='margin:0in;font-family:Calibri;font-size:10.0pt;color:#767676'>${time}</p>

</div>
` : ''}
<div style='direction:ltr;margin-top:.402in;margin-left:0in;width:9.9916in'>

${of.join('\n\n')}

</div>

</div>

</div>`;

const quoted = (text) => {
  const out = [];
  for (const l of text.split('\r\n')) {
    let row = '';
    for (const b of Buffer.from(l)) {
      const c = b === 61 || b > 126 || (b < 32 && b !== 9) ? `=${b.toString(16).toUpperCase().padStart(2, '0')}` : String.fromCharCode(b);
      if (row.length + c.length > 75) {
        out.push(`${row}=`);
        row = '';
      }
      row += c;
    }
    out.push(row);
  }
  return out.join('\r\n');
};

/** A section, or one page, saved as a Single File Web Page. `files`: the pictures it shows, by name; tags are added. */
export function saved(pages, files = {}, lang = 'en-AU') {
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:dt="uuid:C2F41010-65B3-11d1-A29F-00AA00C14882"
xmlns="http://www.w3.org/TR/REC-html40">

<head>
<meta http-equiv=Content-Type content="text/html; charset=utf-8">
<meta name=ProgId content=OneNote.File>
<meta name=Generator content="Microsoft OneNote 15">
<link id=Main-File rel=Main-File href=Page.htm>
<link rel=File-List href="Page_files/filelist.xml">
</head>

<body lang=${lang} style='font-family:Calibri;font-size:11.0pt'>

${pages.join('\n\n')}

<div>

<p style='margin:0in'>&nbsp;</p>

<p style='text-align:left;margin:0in;font-family:Arial;font-size:9pt;
color:#969696;direction:ltr'>Created with OneNote.</p>

</div>

</body>

</html>
`.replace(/\r?\n/g, '\r\n');
  const all = { ...files };
  for (const m of html.matchAll(/Page_files\/(\w+)\.png/g)) if (SIGNS[m[1]]) all[`${m[1]}.png`] = SIGNS[m[1]];
  const root = 'file:///C:/7E1A9C30/';
  const words = ['Content-Transfer-Encoding: quoted-printable', 'Content-Type: text/html; charset="utf-8"', '', quoted(html)];
  // With nothing to show, OneNote writes the page alone, with no parts.
  if (!Object.keys(all).length) return Buffer.from(['MIME-Version: 1.0', `Content-Location: ${root}Page.htm`, ...words].join('\r\n'));
  const mark = '----=_NextPart_01DD6A2E.7E1A9C30';
  const parts = [[`Content-Location: ${root}Page.htm`, ...words], ...Object.entries(all).map(([name, data]) => [`Content-Location: ${root}Page_files/${encodeURIComponent(name)}`, 'Content-Transfer-Encoding: base64', `Content-Type: image/${/jpe?g$/.test(name) ? 'jpeg' : 'png'}`, '', data.toString('base64').replace(/.{76}/g, '$&\r\n')]), [`Content-Location: ${root}Page_files/filelist.xml`, 'Content-Transfer-Encoding: quoted-printable', 'Content-Type: text/xml; charset="utf-8"', '', '<xml></xml>']];
  return Buffer.from(['MIME-Version: 1.0', `Content-Type: multipart/related; boundary="${mark}"`, '', 'This document is a Single File Web Page, also known as a Web Archive file.', '', ...parts.flatMap((p) => [`--${mark}`, ...p, '']), `--${mark}--`, ''].join('\r\n'));
}

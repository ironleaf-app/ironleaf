// A made-up PDF form, written out by hand: `boxes` give it real fields, without them it is a flat page.
export function formPdf({ words, boxes = [] }) {
  const esc = (s) => s.replace(/[\\()]/g, '\\$&');
  const objs = [];
  const add = (s) => objs.push(s);
  const page = 3, font = 4, body = 5, first = 6;
  const kids = boxes.map((_, i) => `${first + i} 0 R`).join(' ');
  add(`<< /Type /Catalog /Pages 2 0 R ${boxes.length ? `/AcroForm << /Fields [${kids}] /DR << /Font << /Helv ${font} 0 R >> >> /DA (/Helv 10 Tf 0 g) >>` : ''} >>`);
  add(`<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`);
  add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /Helv ${font} 0 R >> >> /Contents ${body} 0 R ${boxes.length ? `/Annots [${kids}]` : ''} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const text = words.map(([s, x, y, size = 10]) => `BT /Helv ${size} Tf ${x} ${y} Td (${esc(s)}) Tj ET`).join('\n') + '\n' + boxes.map((b) => `0.6 G ${b.x} ${b.y} ${b.w ?? 200} ${b.h ?? 18} re S`).join('\n');
  add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  for (const b of boxes) {
    const rect = `/Rect [${b.x} ${b.y} ${b.x + (b.w ?? 200)} ${b.y + (b.h ?? 18)}]`;
    const kind = b.type === 'tick' ? '/FT /Btn /V /Off /AS /Off /MK << /CA (4) >>' : b.type === 'sign' ? '/FT /Sig' : b.type === 'choice' ? `/FT /Ch /Ff 131072 /Opt [${b.opts.map((o) => `(${esc(o)})`).join(' ')}]` : `/FT /Tx ${b.long ? '/Ff 4096' : ''} ${b.most ? `/MaxLen ${b.most}` : ''}`;
    add(`<< /Type /Annot /Subtype /Widget /P ${page} 0 R /F 4 /T (${esc(b.name)}) ${b.says ? `/TU (${esc(b.says)})` : ''} ${rect} /DA (/Helv 10 Tf 0 g) ${kind} >>`);
  }
  let out = '%PDF-1.7\n';
  const at = objs.map((o, i) => { const here = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return here; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
export const HIRE = {
  words: [['Corella Hall hire form', 50, 780, 18], ['1. Who is hiring', 50, 740, 13], ['Full name', 50, 715], ['Email address', 50, 690], ['Mobile number', 330, 690], ['Postal address', 50, 665], ['Suburb', 50, 640], ['State', 330, 640], ['Postcode', 430, 640], ['Organisation', 50, 615], ['ABN', 330, 615],
    ['2. The booking', 50, 580, 13], ['Name of event', 50, 555], ['Expected numbers', 50, 530], ['Public liability policy number', 50, 505], ['Anything we should know', 50, 480],
    ['3. Emergency contact', 50, 420, 13], ['Name', 50, 395], ['Phone', 330, 395], ['4. Payment', 50, 360, 13], ['Name on card', 50, 335], ['Card number', 50, 310], ['I agree to the conditions of hire', 70, 275], ['Signature', 50, 240], ['Date', 330, 240]],
  boxes: [{ name: 'txtFullName', x: 140, y: 710 }, { name: 'email', x: 140, y: 685, w: 170 }, { name: 'mob', x: 410, y: 685, w: 130, most: 10 }, { name: 'addr', x: 140, y: 660, w: 400 }, { name: 'sub', x: 140, y: 635, w: 170 }, { name: 'state', x: 365, y: 635, w: 55, type: 'choice', opts: ['NSW', 'VIC', 'QLD'] }, { name: 'pc', x: 480, y: 635, w: 60 }, { name: 'org', x: 140, y: 610, w: 170 }, { name: 'abn', x: 365, y: 610, w: 175 },
    { name: 'event', x: 190, y: 550, w: 350 }, { name: 'num', x: 190, y: 525, w: 100 }, { name: 'policy', x: 190, y: 500, w: 350 }, { name: 'notes', x: 190, y: 440, w: 350, h: 48, long: true }, { name: 'ename', x: 140, y: 390, w: 170 }, { name: 'ephone', x: 370, y: 390, w: 170 }, { name: 'cardname', x: 140, y: 330 }, { name: 'cardno', x: 140, y: 305 }, { name: 'agree', x: 50, y: 272, w: 12, h: 12, type: 'tick' }, { name: 'sig', x: 140, y: 235, w: 170, type: 'sign' }, { name: 'sigdate', x: 370, y: 235, w: 120 }],
};

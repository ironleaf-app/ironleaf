// Office files made up for the tests: a printed letter, a deck, a workbook and a compressed folder, each with the things
// that used to go wrong when they were shown.
import { AlignmentType, Document, Footer, Header, LevelFormat, Packer, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import Pptx from 'pptxgenjs';

const LINE = 'The ovens go in on the second Tuesday, once the floor has dried and the gas has been signed off by the fitter. ';
export function letter(paras = 40) {
  const cell = (t) => new TableCell({ children: [new Paragraph(t)] });
  return Packer.toBuffer(new Document({
    numbering: { config: [{ reference: 'dots', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 360 } } } }] }] },
    sections: [{
      headers: { default: new Header({ children: [new Paragraph('Harbour Bakery')] }) },
      footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES] })] })] }) },
      children: [
        new Paragraph({ text: 'Opening the second shop', heading: 'Heading1' }),
        new Paragraph({ numbering: { reference: 'dots', level: 0 }, children: [new TextRun({ text: 'Ovens: ', bold: true }), new TextRun('two, both electric.')] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Not yet signed', color: 'B3261E', size: 28 })] }),
        new Table({ rows: [new TableRow({ tableHeader: true, children: [cell('What'), cell('When')] }), new TableRow({ children: [cell('Floor'), cell('Tuesday')] })] }),
        ...Array.from({ length: paras }, (_, i) => new Paragraph(`${i + 1}. ${LINE.repeat(3)}`)),
      ],
    }],
  }));
}
export async function deck(n = 5) {
  const p = new Pptx();
  p.defineLayout({ name: 'wide', width: 13.333, height: 7.5 });
  p.layout = 'wide';
  for (let i = 1; i <= n; i++) {
    const s = p.addSlide();
    s.background = { color: i === 1 ? '14213D' : 'FFFFFF' };
    s.addText(i === 1 ? 'A second shop' : `Part ${i}`, { x: 1, y: 1, w: 8, h: 1.2, fontSize: 40, bold: true, color: i === 1 ? 'FFFFFF' : '14213D' });
    s.addShape('rect', { x: 1, y: 3, w: 4, h: 2, fill: { color: 'E09F3E' } });
    s.addNotes(`Say this about part ${i}.`);
  }
  return Buffer.from(await p.write({ outputType: 'nodebuffer' }));
}
export async function book() {
  const b = new ExcelJS.Workbook();
  const s = b.addWorksheet('Costs', { views: [{ state: 'frozen', ySplit: 1 }] });
  s.columns = [{ header: 'What', width: 30 }, { header: 'Cost', width: 14 }, { header: 'Due', width: 14 }, { header: 'Share', width: 10 }];
  s.addRow(['Ovens', 18400.5, new Date(Date.UTC(2027, 1, 6)), 0.62]);
  s.addRow(['Floor', -2300, new Date(Date.UTC(2027, 1, 9)), 0.08]);
  s.getColumn(2).numFmt = '"$"#,##0.00;[Red]-"$"#,##0.00';
  s.getColumn(3).numFmt = 'd mmm yyyy';
  s.getColumn(4).numFmt = '0%';
  s.getRow(1).font = { bold: true };
  s.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCEAD6' } };
  s.mergeCells('A5:C5');
  s.getCell('A5').value = 'Paid from the shop account';
  b.addWorksheet('Later').getCell('B7').value = 'Second sheet';
  return Buffer.from(await b.xlsx.writeBuffer());
}
export async function folder() {
  const z = new JSZip();
  z.file('plans/floor.txt', 'x'.repeat(2048));
  z.file('readme.txt', 'hello');
  return z.generateAsync({ type: 'nodebuffer' });
}
export const table = (rows = 60) => ['id,what,who,cost,code,notes', ...Array.from({ length: rows }, (_, i) => `${i + 1},Flour,Harbour Mill,${(i * 7.5).toFixed(2)},${'Zx9'.repeat(40)},"Delivered on a Friday, never before nine, and signed for by whoever has the keys that week"`)].join('\n');

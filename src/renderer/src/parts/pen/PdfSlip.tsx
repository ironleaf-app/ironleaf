// Which pages of a PDF to put in the note. A short one is all chosen; from a long one a person picks.

import { useEffect, useMemo, useRef, useState } from 'react';
import { choosePages, pagesSaid } from '../../../../shared/pdf-pages';
import { Btn, None, Slip } from '../../desk/kit/parts';
import { linkTarget } from '../../lib/links';
import { toType } from '../../editor/onPage';
import { editorFor } from '../../state/layout';
import { toast } from '../../state/store';
import type { NotePlace } from '../types';
import { fillPage, pagesOf } from './pdfPicture';

const MANY = 12;

function Thumb({ file, page, on, onPress }: { file: string; page: number; on: boolean; onPress(e: React.MouseEvent): void }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => void (box.current && fillPage(box.current)), []);
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={`Page ${page}`} onClick={onPress}>
      <span ref={box} className="x-pen-pdf" data-file={file} data-page={page} />
      {page}
    </button>
  );
}

export function PdfSlip({ at, file, onClose }: { at: NotePlace; file: string; onClose(): void }) {
  const [pages, setPages] = useState<number | null>(null);
  const [bad, setBad] = useState(false);
  const [words, setWords] = useState('');
  const last = useRef(1);
  useEffect(() => {
    pagesOf(file).then((n) => (setPages(n), setWords(n <= MANY ? pagesSaid(Array.from({ length: n }, (_, i) => i + 1)) : '1')), () => setBad(true));
  }, [file]);
  const chosen = useMemo(() => choosePages(words, pages ?? 0), [words, pages]);
  const name = file.split('/').pop()!;
  const press = (page: number, through: boolean) => {
    const next = new Set(chosen);
    if (through) for (let n = Math.min(page, last.current); n <= Math.max(page, last.current); n++) next.add(n);
    else if (!next.delete(page)) next.add(page);
    last.current = page;
    setWords(pagesSaid([...next]));
  };
  const put = () => {
    const whole = editorFor(at.tabId)?.view();
    const view = whole && toType(whole);
    const links = chosen.map((n) => `![[${linkTarget(file, at.path)}#page=${n}]]`);
    if (view) {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      const insert = `${line.text.trim() ? '\n\n' : ''}${links.join('\n\n')}\n\n`;
      const from = line.text.trim() ? line.to : line.from;
      view.dispatch({ changes: { from, to: line.text.trim() ? from : line.to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input' });
      view.focus();
    } else at.change(`${at.text.trimEnd()}\n\n${links.join('\n\n')}\n`);
    toast(chosen.length === 1 ? 'The page is in the note. Take the pen out to write on it.' : `${chosen.length} pages are in the note. Take the pen out to write on them.`);
    onClose();
  };
  return (
    <Slip wide name={`Pages of ${name}`} onClose={onClose}>
      <div className="d-slip-in">
        <h2>Which pages of {name}?</h2>
        {bad ? (
          <None title="That PDF can’t be opened">It may be locked with a password, or not be a PDF at all.</None>
        ) : (
          <>
            <label className="x-pen-which">
              Pages
              <input type="text" className="d-box" value={words} placeholder={pages ? `1-${pages}` : ''} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && chosen.length && put()} />
              {pages && <Btn kind="quiet" onClick={() => setWords(chosen.length === pages ? '' : pagesSaid(Array.from({ length: pages }, (_, i) => i + 1)))}>{chosen.length === pages ? 'None' : `All ${pages}`}</Btn>}
            </label>
            <div className="x-pen-pages">{pages && Array.from({ length: pages }, (_, i) => <Thumb key={i} file={file} page={i + 1} on={chosen.includes(i + 1)} onPress={(e) => press(i + 1, e.shiftKey)} />)}</div>
          </>
        )}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" disabled={!chosen.length} onClick={put}>{chosen.length > 1 ? `Put ${chosen.length} pages in the note` : 'Put the page in the note'}</Btn>
        </div>
      </div>
    </Slip>
  );
}

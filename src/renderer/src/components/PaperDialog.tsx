// SPDX-License-Identifier: AGPL-3.0-or-later
// Page set-up (9.0): the paper a note is on, which way up, its margins, and what every page says along its top and bottom, with
// a small page beside it that changes as they do. Kept in the note in plain words (src/shared/paper.ts).

import { useState, type CSSProperties } from 'react';
import { displayTitle } from '../../../shared/markdown';
import { readProps } from '../../../shared/frontmatter';
import { fillPage, MARGINS, PAGE_WORDS, paperBox, PAPERS, PAPER_SIZES, plainPaper, type Paper, type PaperMargins, type PaperSize } from '../../../shared/paper';
import { Btn, Field, Pick, PickOne, Slip, Tick } from '../desk/kit/parts';
import { docs } from '../state/docs';
import { paperOf, setPaper, turnPages, usualPaper } from '../state/paper';

type Edge = 'top' | 'bottom';
const PLACES = ['Left', 'Middle', 'Right'];

export function PaperDialog({ path, onClose }: { path: string; onClose(): void }) {
  const [now] = useState(() => {
    const props = readProps(docs.text(path) ?? '') as Record<string, unknown>;
    return { title: displayTitle(path, props), paper: paperOf(props) };
  });
  const [p, setP] = useState<Paper>(() => now.paper ?? plainPaper(usualPaper()));
  const [last, setLast] = useState<[Edge, number]>(['bottom', 1]);
  const change = (next: Partial<Paper>) => setP((was) => ({ ...was, ...next }));
  const write = (edge: Edge, i: number, words: string) => setP((was) => ({ ...was, [edge]: was[edge].map((w, n) => (n === i ? words : w)) as Paper['top'] }));
  const box = paperBox(p);
  const facts = { page: p.plainFirst ? 2 : 1, pages: 4, title: now.title, date: new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) };
  const plain = !p.top.some(Boolean) && !p.bottom.some(Boolean);
  const row = (edge: Edge, name: string) => (
    <fieldset className="ppr-edge">
      <legend>{name}</legend>
      {PLACES.map((place, i) => (
        <input key={place} type="text" className="d-box" value={p[edge][i]} placeholder={place} aria-label={`${name}, ${place.toLowerCase()}`} maxLength={160} onFocus={() => setLast([edge, i])} onChange={(e) => write(edge, i, e.target.value)} />
      ))}
    </fieldset>
  );
  return (
    <Slip wide onClose={onClose} name="Page set-up" className="ppr-slip">
      <div className="ppr-in">
        <div className="ppr-form">
          <h2>Page set-up</h2>
          <Field name="Paper">
            <Pick name="Paper" menu={() => PAPER_SIZES.map((id: PaperSize) => ({ label: `${PAPERS[id].name}, ${PAPERS[id].say}`, checked: p.size === id, run: () => change({ size: id }) }))}>{`${PAPERS[p.size].name}, ${PAPERS[p.size].say}`}</Pick>
          </Field>
          <Field name="Which way up">
            <PickOne name="Which way up" value={p.sideways ? 'side' : 'up'} of={[{ id: 'up', label: 'Upright' }, { id: 'side', label: 'Sideways' }]} onChange={(v) => change({ sideways: v === 'side' })} />
          </Field>
          <Field name="Margins">
            <PickOne name="Margins" value={p.margins} of={(['narrow', 'normal', 'wide'] as PaperMargins[]).map((id) => ({ id, label: MARGINS[id].name, title: `${MARGINS[id].x} mm at the sides` }))} onChange={(margins) => change({ margins })} />
          </Field>
          {row('top', 'Top of every page')}
          {row('bottom', 'Bottom of every page')}
          <div className="ppr-puts">
            <Btn onClick={() => change({ bottom: [p.bottom[0], 'Page {page} of {pages}', p.bottom[2]] })}>Number the pages</Btn>
            <Pick name="Put in" menu={() => PAGE_WORDS.map((w) => ({ label: w.name, run: () => write(last[0], last[1], `${p[last[0]][last[1]]}${p[last[0]][last[1]] && !/\s$/.test(p[last[0]][last[1]]) ? ' ' : ''}{${w.id}}`) }))}>Put in…</Pick>
          </div>
          <label className="ppr-first" data-off={plain || undefined}>
            <Tick name="Leave them off the first page" on={p.plainFirst} disabled={plain} onChange={(plainFirst) => change({ plainFirst })} /> Leave them off the first page
          </label>
        </div>
        <div className="ppr-look" aria-hidden="true">
          <div className="ppr-page" data-side={p.sideways || undefined} style={{ '--w': box.w, '--h': box.h, '--x': box.x, '--y': box.y } as CSSProperties}>
            {(['top', 'bottom'] as Edge[]).map((edge) => <div key={edge} className="ppr-words" data-edge={edge}>{p[edge].map((w, i) => <span key={i}>{fillPage(w, facts)}</span>)}</div>)}
            <div className="ppr-lines">{[1, 0, 0, 0, 2, 1, 0, 0, 0, 0, 2].map((kind, i) => <i key={i} data-kind={kind} />)}</div>
          </div>
        </div>
      </div>
      <div className="d-slip-acts ppr-acts">
        {now.paper && <Btn kind="quiet" onClick={() => (turnPages(path), onClose())}>Put the pages away</Btn>}
        <span className="d-gap" />
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn kind="main" onClick={() => (setPaper(path, p), onClose())}>{now.paper ? 'Save' : 'Show as pages'}</Btn>
      </div>
    </Slip>
  );
}

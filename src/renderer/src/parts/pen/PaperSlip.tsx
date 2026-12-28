// The lines and the colour of a note's paper. Each choice shows on the note behind it at once.

import { useState } from 'react';
import { changeProps } from '../../../../shared/frontmatter';
import { lookDetails, PAPER_COLOURS, PAPER_LINES, paperLook, type PaperLines, type PaperLook } from '../../../../shared/paper-lines';
import { Btn, Slip, Tick } from '../../desk/kit/parts';
import { savePrefs, showError, usePrefs } from '../../state/store';
import type { NotePlace } from '../types';
import { walk } from './walk';

/** The note's words with its paper written in its details, or taken out of them. */
export function withLook(text: string, look: PaperLook): string {
  return changeProps(text, (doc) => {
    doc.delete('paper color');
    for (const [key, value] of Object.entries(lookDetails(look))) if (value === undefined) doc.delete(key);
    else doc.set(key, value);
  });
}

/** A corner of the paper, with two words written on it. */
function Sample({ lines }: { lines: PaperLines }) {
  const gap = { plain: 0, ruled: 14, narrow: 9, squared: 8, dotted: 8 }[lines];
  const rows = gap ? Array.from({ length: Math.floor(50 / gap) }, (_, i) => (i + 1) * gap + 0.5) : [];
  const across = lines === 'squared' ? Array.from({ length: 10 }, (_, i) => (i + 1) * gap + 0.5) : [];
  return (
    <svg className="x-pen-paper" viewBox="0 0 84 52" aria-hidden="true">
      <path d={rows.map((y) => `M0 ${y}H84`).join('') + across.map((x) => `M${x} 0V52`).join('')} strokeDasharray={lines === 'dotted' ? '0 8' : undefined} data-lines={lines} />
    </svg>
  );
}

export function PaperSlip({ at, onClose }: { at: NotePlace; onClose(): void }) {
  const [was] = useState(at.text);
  const { newPaper } = usePrefs();
  const look = paperLook(at.text);
  const own = newPaper.lines === look.lines && newPaper.colour === look.colour;
  const put = (next: Partial<PaperLook>) => {
    try {
      at.change(withLook(at.text, { ...look, ...next }));
    } catch (err) {
      showError(err);
    }
  };
  return (
    <Slip name="Paper" className="x-pen-paper-slip" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Paper</h2>
        <div className="x-pen-papers" role="radiogroup" aria-label="Lines" onKeyDown={walk}>
          {PAPER_LINES.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={look.lines === l.id} tabIndex={look.lines === l.id ? 0 : -1} onClick={() => put({ lines: l.id })} data-tint={look.colour}>
              <Sample lines={l.id} />
              {l.name}
            </button>
          ))}
        </div>
        <div className="x-pen-papers x-pen-tints" role="radiogroup" aria-label="Colour" onKeyDown={walk}>
          {PAPER_COLOURS.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={look.colour === c.id} tabIndex={look.colour === c.id ? 0 : -1} onClick={() => put({ colour: c.id })} data-tint={c.id}>
              <i />
              {c.name}
            </button>
          ))}
        </div>
        <label className="x-pen-usual">
          <Tick name="New notes start on this paper" on={own} disabled={own && look.lines === 'plain' && look.colour === 'white'} onChange={(on) => void savePrefs({ newPaper: on ? look : { lines: 'plain', colour: 'white' } })} />
          New notes start on this paper
        </label>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={() => (at.change(was), onClose())}>Cancel</Btn>
          <Btn kind="main" onClick={onClose}>Done</Btn>
        </div>
      </div>
    </Slip>
  );
}

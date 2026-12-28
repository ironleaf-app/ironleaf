// A choice as it is drawn everywhere: its words over its colour, as a highlighter would leave them. And a value that goes
// somewhere: a web address, an email address, a number to ring, a file.

import { useState, type ReactNode } from 'react';
import { CHOICE_COLOUR_WORDS, CHOICE_COLOURS, colourOf, mailOf, phoneOf, webOf, webWords, type ChoiceColour, type PropBook } from '../../../../../shared/prop-book';
import { valueText } from '../../../../../shared/views';
import type { MenuItem } from '../../../components/Menu';
import { fileUrl, resolveFile } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { lateWord } from './values';

const PICTURE = /\.(?:png|jpe?g|webp|gif|avif|svg|bmp)$/i;
const first = (w: string) => w.charAt(0).toLocaleUpperCase('en-AU') + w.slice(1);
/** The colour as CSS says it, for a dot in a menu. */
export const inkOf = (c: ChoiceColour): string => (c === 'yellow' ? 'var(--hi)' : `var(--hi-${c})`);
export const colourItems = (now: ChoiceColour, set: (c: ChoiceColour) => void): MenuItem[] => CHOICE_COLOURS.map((c) => ({ label: CHOICE_COLOUR_WORDS[c], swatch: inkOf(c), checked: c === now, run: () => set(c) }));

export const ChoiceChip = ({ words, colour }: { words: ReactNode; colour: ChoiceColour }) => <span className="ch-chip" data-c={colour}>{words}</span>;

/** One choice, or each of several. */
export function Choices({ value, prop, book }: { value: unknown; prop: string; book: PropBook }): ReactNode {
  const all = [value].flat(3).map(valueText).filter(Boolean);
  if (!all.length) return null;
  const one = (w: string) => <ChoiceChip key={w} words={first(lateWord(w))} colour={colourOf(book, prop, w)} />;
  return all.length === 1 ? one(all[0]) : <span className="ch-chips">{all.map(one)}</span>;
}

const Go = ({ to, title, go, far }: { to: ReactNode; title: string; go(): void; far?: boolean }) => (
  <button type="button" className={far ? 'rc-go rc-far' : 'rc-go'} tabIndex={-1} title={title} onClick={(e) => (e.stopPropagation(), go())}>{to}</button>
);
const away = (url: string) => window.open(url, '_blank');

/** An address or a number, pressed to go there. What isn't one stays plain words. */
export function Reach({ value, as }: { value: unknown; as: 'url' | 'email' | 'phone' }): ReactNode {
  const all = [value].flat(3).map(valueText).filter(Boolean);
  const one = (w: string): ReactNode => {
    const to = as === 'url' ? webOf(w) : as === 'email' ? mailOf(w) : phoneOf(w);
    if (!to) return w;
    if (as === 'url') return <Go far to={webWords(w)} title={to} go={() => away(to)} />;
    return as === 'email' ? <Go far to={to} title={`Write to ${to}`} go={() => away(`mailto:${to}`)} /> : <Go to={w.replace(/^tel:/i, '')} title={`Ring ${w.replace(/^tel:/i, '')}`} go={() => away(`tel:${to}`)} />;
  };
  return all.length < 2 ? one(all[0] ?? '') : <span className="rc-list">{all.map((w, i) => <span key={i}>{one(w)}</span>)}</span>;
}

function Small({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : <img className="ch-small" src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} />;
}
export const fileOfLink = (v: string): string => /^!?\[\[([^\]|#]+)/.exec(v.trim())?.[1].trim() ?? v.trim();
/** Files by their names, a picture with a small one of itself before it. */
export function Files({ value, from }: { value: unknown; from: string }): ReactNode {
  const all = [value].flat(3).map(valueText).filter(Boolean).map(fileOfLink);
  if (!all.length) return null;
  return (
    <span className="ch-files">
      {all.map((w) => {
        const path = resolveFile(w, from);
        const name = w.split('/').pop()!;
        return path ? (
          <button key={w} type="button" className="ch-file" tabIndex={-1} title={`Open ${name}`} onClick={(e) => (e.stopPropagation(), A.openPath(path, { where: A.whereOf(e) }))}>
            {PICTURE.test(path) && <Small src={fileUrl(path)} />}
            <span>{name}</span>
          </button>
        ) : <span key={w} className="rc-none" title="This file isn’t in the notes">{name}</span>;
      })}
    </span>
  );
}

/** Files from this PC, copied in where the note's files go; each as a link to it. */
export function filesFromPc(note: string): Promise<string[]> {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.addEventListener('cancel', () => done([]));
    input.addEventListener('change', () => {
      void (async () => {
        const out: string[] = [];
        for (const f of input.files ?? []) out.push(await window.nv.files.saveAttachment(f.name, new Uint8Array(await f.arrayBuffer()), note));
        return out;
      })().then(done, (err) => {
        done([]);
        void import('../../../state/store').then((m) => m.showError(err));
      });
    });
    input.click();
  });
}

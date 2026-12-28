// What is chosen for a note on a small sheet: the lines and colour of its paper, or the pages of a PDF to put in it.

import { createPortal } from 'react-dom';
import type { NotePlace } from '../types';
import { PaperSlip } from './PaperSlip';
import { PdfSlip } from './PdfSlip';
import type { PenState } from './pen';

export default function Asking({ at, for: asked, onClose }: { at: NotePlace; for: NonNullable<PenState['asking']>; onClose(): void }) {
  // Off the note's own sheet, whose colour it would take.
  return createPortal(asked.for === 'paper' ? <PaperSlip at={at} onClose={onClose} /> : <PdfSlip at={at} file={asked.file} onClose={onClose} />, document.body);
}

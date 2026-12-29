// The door to filling in a form: from its own page, or its menu.

import type { FormRead } from './read';
import { openSlip } from '../noticed/open';

export interface FormWith { path: string; read?: FormRead }
export function openForm(path: string, read?: FormRead): void {
  const words = 'Fill it in from your notes';
  openSlip({ key: `form\n${path}`, by: 'form', words, rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: words, slip: 'form', with: { path, read } satisfies FormWith }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
}

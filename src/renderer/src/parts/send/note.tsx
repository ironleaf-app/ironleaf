// A note sent as one file and taken back in pencil: what it adds to a note's sheet and to a note's menu.

import { lazy } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import type { NotePart, NotePlace } from '../types';
import { sendOut, sideBySideOf } from './open';
import { sendsOf, useSends } from './state';

const Strip = lazy(() => import('./Strip'));

/** Only a note that was sent has a strip; any other costs one look in a list. */
function Above(at: NotePlace) {
  const sends = useSends(at.path);
  return sends.length && !at.isPrivate ? <Strip at={at} sends={sends} /> : null;
}

export const sendNote: NotePart = {
  Above,
  menu({ path }) {
    if (isPrivatePath(path)) return {};
    const many = sendsOf(path).find((r) => r.back.length > 1);
    return {
      page: [{ label: 'Send it to be filled in…', icon: 'send', run: () => sendOut(path) }, ...(many ? [{ label: 'Answers side by side…', icon: 'table' as const, run: () => sideBySideOf(many.id) }] : [])],
    };
  },
};

// Where a line came from, and Rewind: what it adds to a note's sheet and to a note's menu.

import { createElement, lazy, useEffect } from 'react';
import type { NotePart, NotePlace } from '../types';
import { noteItems } from './commands';
import { closeLine, setPlace, useOpenLine, useShown } from './state';

const Slip = lazy(() => import('./Slip'));
const Who = lazy(() => import('./Who'));

/** Says which note is here, so the commands and the right-click menu can find it, and lays the slip over it. */
function Over(at: NotePlace) {
  const line = useOpenLine(at.tabId);
  useEffect(() => (at.isPrivate ? undefined : setPlace(at)));
  useEffect(() => closeLine, [at.path, at.mode]);
  return line === null || at.isPrivate ? null : createElement(Slip, { key: line, at, line });
}

function Above(at: NotePlace) {
  return useShown(at.path) && !at.isPrivate ? createElement(Who, { key: at.path, ...at }) : null;
}

export const storyNote: NotePart = { Above, Over, menu: ({ path, tabId }) => noteItems(path, tabId) };

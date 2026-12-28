// Ink and sound: what is drawn while a note is recorded remembers the moment, and a press on it afterwards offers to
// play what was being said.

import { soundOf, soundsIn } from '../../../../shared/ink-heard';
import type { Heard } from '../../../../shared/note-ink';
import { recElapsed } from '../../../../shared/recorder';
import { resolveFile } from '../../lib/resolve';
import { openPath } from '../../state/actions';
import { playAt } from '../../state/playback';
import { recorderView } from '../../state/recorder';
import { voiceNow, voiceSeconds } from '../../state/voiceNote';
import type { Board } from './board';
import { drawingAt } from './loose';

export function recordingNow(note: string): Heard | undefined {
  const voice = voiceNow();
  if (voice?.path === note && !voice.saving) return { began: voice.startedAt, second: voiceSeconds(voice) };
  const meeting = recorderView();
  if (meeting.note === note && meeting.startedAt !== null) return { began: meeting.startedAt, second: recElapsed(meeting, Date.now()) / 1000 };
  return undefined;
}

/** Listens for a press on ink while the pen is away. `note` is null while it is out. Gives back how to stop. */
export function offerHear(board: Board, note: () => { path: string; text(): string } | null): () => void {
  const { scroller } = board.page;
  let button: HTMLButtonElement | null = null;
  const away = () => {
    button?.remove();
    button = null;
  };
  const pressed = (e: MouseEvent) => {
    away();
    const of = note();
    if (!of || e.button !== 0 || !board.ink.groups.some((g) => g.heard) || (e.target as HTMLElement).closest('button, a, input')) return;
    const id = drawingAt(board, e.clientX, e.clientY, 6);
    const heard = board.ink.groups.find((g) => g.id === id)?.heard;
    const name = heard && soundOf(soundsIn(of.text()), heard.began);
    const file = name && resolveFile(name, of.path);
    if (!heard || !file) return;
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'x-pen-hear d-btn';
    button.textContent = 'Hear what was being said';
    const box = scroller.getBoundingClientRect();
    button.style.left = `${Math.max(8, Math.min(scroller.clientWidth - 230, e.clientX - box.left - 20))}px`;
    button.style.top = `${e.clientY - box.top + scroller.scrollTop + 14}px`;
    button.addEventListener('click', () => {
      away();
      // From a breath before the pen went down.
      if (!playAt(file, Math.max(0, heard.second - 3))) openPath(file);
    });
    scroller.append(button);
  };
  const key = (e: KeyboardEvent) => e.key === 'Escape' && away();
  scroller.addEventListener('click', pressed);
  scroller.addEventListener('keydown', key);
  return () => {
    away();
    scroller.removeEventListener('click', pressed);
    scroller.removeEventListener('keydown', key);
  };
}
